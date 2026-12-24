import type { VercelRequest, VercelResponse } from "@vercel/node";

// Gestão de usuários do painel. Só administradores ativos podem chamar.
// GET  → último acesso e bloqueio de login de cada usuário
// POST { acao: "criar", nome, email, senha, perfil }  → cria já confirmado e com o perfil escolhido
// POST { acao: "ativar" | "desativar", id }           → além de marcar, libera ou bloqueia o login

export const config = { maxDuration: 30 };

export const PERFIS = ["admin", "gestao", "socio", "operacional", "viewer", "indicadores"];
const BLOQUEIO = "876000h"; // 100 anos: o Supabase não tem bloqueio sem prazo
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validarNovo(b: any): { nome: string; email: string; senha: string; perfil: string } | string {
  const nome = String(b?.nome ?? "").trim();
  const email = String(b?.email ?? "").trim().toLowerCase();
  const senha = String(b?.senha ?? "");
  if (nome.length < 2) return "Preencha o nome.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "E-mail inválido.";
  if (senha.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (!PERFIS.includes(b?.perfil)) return "Escolha o acesso.";
  return { nome, email, senha, perfil: b.perfil };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const e = process.env;
  const url = e.SUPABASE_URL || e.VITE_SUPABASE_URL;
  const anon = e.VITE_SUPABASE_PUBLISHABLE_KEY || e.SUPABASE_ANON_KEY;
  const chave = e.SUPABASE_SECRET_KEY || e.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !chave) return res.status(500).json({ ok: false, erro: "Falta a chave do Supabase na Vercel." });

  const interno = { apikey: chave, "Content-Type": "application/json", ...(chave.startsWith("sb_") ? {} : { Authorization: `Bearer ${chave}` }) };
  const chamar = async (caminho: string, init: RequestInit = {}) => {
    const r = await fetch(`${url}${caminho}`, { ...init, headers: { ...interno, ...(init.headers ?? {}) } });
    const t = await r.text();
    let j: any = null;
    try { j = t ? JSON.parse(t) : null; } catch { /* resposta sem JSON */ }
    if (!r.ok) throw Object.assign(new Error(j?.msg || j?.message || j?.error_description || `Supabase ${r.status}`), { codigo: j?.error_code ?? j?.code });
    return j;
  };

  try {
    // Quem está chamando precisa ser administrador e estar ativo
    const auth = String(req.headers.authorization || "");
    const u = auth.startsWith("Bearer ") ? await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: auth } }) : null;
    if (!u?.ok) return res.status(401).json({ ok: false, erro: "Sua sessão expirou. Entre de novo no painel." });
    const eu = (await u.json())?.id as string;
    if (!UUID.test(eu ?? "")) return res.status(401).json({ ok: false, erro: "Não autorizado" });
    const [papeis, perfil] = await Promise.all([
      chamar(`/rest/v1/user_roles?select=role&user_id=eq.${eu}&role=eq.admin`),
      chamar(`/rest/v1/profiles?select=is_active&user_id=eq.${eu}`),
    ]);
    if (!papeis?.length || perfil?.[0]?.is_active === false) return res.status(403).json({ ok: false, erro: "Só administradores podem gerenciar usuários." });

    if (req.method === "GET") {
      const j = await chamar("/auth/v1/admin/users?per_page=200");
      return res.status(200).json({
        ok: true,
        usuarios: Object.fromEntries((j?.users ?? []).map((x: any) => [x.id, {
          ultimoAcesso: x.last_sign_in_at ?? null,
          bloqueado: !!x.banned_until && Date.parse(x.banned_until) > Date.now(),
        }])),
      });
    }
    if (req.method !== "POST") return res.status(405).json({ ok: false, erro: "Método não permitido" });

    const { acao, id } = req.body ?? {};
    if (acao === "criar") {
      const novo = validarNovo(req.body);
      if (typeof novo === "string") return res.status(400).json({ ok: false, erro: novo });
      let criado: any;
      try {
        criado = await chamar("/auth/v1/admin/users", {
          method: "POST",
          body: JSON.stringify({ email: novo.email, password: novo.senha, email_confirm: true, user_metadata: { name: novo.nome } }),
        });
      } catch (err: any) {
        if (err.codigo === "email_exists" || /already/i.test(err.message)) return res.status(409).json({ ok: false, erro: "Este e-mail já está cadastrado." });
        if (err.codigo === "weak_password") return res.status(400).json({ ok: false, erro: "Senha fraca. Use uma mais longa, com letras e números." });
        throw err;
      }
      try {
        await chamar("/rest/v1/user_roles", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ user_id: criado.id, role: novo.perfil, assigned_by: eu }) });
      } catch (err) {
        console.error("[usuarios] perfil", err);
        return res.status(200).json({ ok: true, aviso: "Usuário criado, mas sem o acesso definido. Escolha o acesso na lista." });
      }
      return res.status(200).json({ ok: true });
    }

    if (acao === "ativar" || acao === "desativar") {
      if (!UUID.test(id ?? "")) return res.status(400).json({ ok: false, erro: "Usuário inválido" });
      if (id === eu) return res.status(400).json({ ok: false, erro: "Você não pode desativar o próprio acesso." });
      const ativar = acao === "ativar";
      await chamar(`/rest/v1/profiles?user_id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ is_active: ativar }) });
      await chamar(`/auth/v1/admin/users/${id}`, { method: "PUT", body: JSON.stringify({ ban_duration: ativar ? "none" : BLOQUEIO }) });
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ ok: false, erro: "Ação desconhecida" });
  } catch (err) {
    console.error("[usuarios]", err);
    return res.status(500).json({ ok: false, erro: "Não foi possível concluir. Tente de novo." });
  }
}
