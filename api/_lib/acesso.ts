import type { VercelRequest } from "@vercel/node";

// Conexão com o Supabase e quem pode chamar uma rotina: a Vercel (CRON_SECRET) ou um usuário logado com o perfil certo.

export class Recusado extends Error { constructor(public status: number, mensagem: string) { super(mensagem); } }

/** Endereço e cabeçalhos de quem fala com o Supabase pelo servidor. */
export function conexao() {
  const e = process.env;
  const url = e.SUPABASE_URL || e.VITE_SUPABASE_URL;
  const chave = e.SUPABASE_SECRET_KEY || e.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new Error("Falta a chave do Supabase na Vercel.");
  // A chave nova (sb_secret_) vai só no apikey
  return { url, cabecalhos: { apikey: chave, "Content-Type": "application/json", ...(chave.startsWith("sb_") ? {} : { Authorization: `Bearer ${chave}` }) } };
}

export function supabaseServidor() {
  const { url, cabecalhos } = conexao();
  return async (caminho: string, init: { method?: string; prefer?: string; body?: unknown } = {}): Promise<any> => {
    const r = await fetch(`${url}/rest/v1/${caminho}`, {
      method: init.method ?? "GET",
      headers: { ...cabecalhos, ...(init.prefer ? { Prefer: init.prefer } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const t = await r.text();
    if (!r.ok) throw new Error(`Supabase ${caminho.split("?")[0]}: ${r.status} ${t}`);
    return t ? JSON.parse(t) : null;
  };
}

/** Quem está chamando: a rotina diária, que pode tudo, ou uma pessoa logada e ativa, com os papéis dela. Fora isso, lança Recusado. */
async function quemChama(req: VercelRequest, supa: ReturnType<typeof supabaseServidor>): Promise<{ id: string; papeis: string[] }> {
  const e = process.env;
  const auth = String(req.headers.authorization || "");
  if (e.CRON_SECRET && auth === `Bearer ${e.CRON_SECRET}`) return { id: "cron", papeis: ["admin"] };
  const url = e.SUPABASE_URL || e.VITE_SUPABASE_URL;
  const anon = e.VITE_SUPABASE_PUBLISHABLE_KEY || e.SUPABASE_ANON_KEY;
  const u = auth.startsWith("Bearer ") && anon ? await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: auth } }) : null;
  const id = u?.ok ? ((await u.json()) as { id?: string }).id : null;
  if (!id) throw new Recusado(401, "Sua sessão expirou. Entre de novo no painel.");
  const [papeis, perfil] = await Promise.all([
    supa(`user_roles?select=role&user_id=eq.${id}`) as Promise<{ role: string }[]>,
    supa(`profiles?select=is_active&user_id=eq.${id}`),
  ]);
  return { id, papeis: perfil?.[0]?.is_active === false ? [] : (papeis ?? []).map((p) => p.role) };
}

/** Rotinas de leitura: qualquer perfil que veja o painel todo. */
export async function exigirEquipe(req: VercelRequest, supa: ReturnType<typeof supabaseServidor>): Promise<string> {
  const { id, papeis } = await quemChama(req, supa);
  if (!papeis.some((p) => p !== "indicadores")) throw new Recusado(403, "Seu acesso não permite isso.");
  return id;
}

export async function exigirAdmin(req: VercelRequest, supa: ReturnType<typeof supabaseServidor>): Promise<string> {
  const { id, papeis } = await quemChama(req, supa);
  if (!papeis.includes("admin")) throw new Recusado(403, "Só administradores podem fazer isso.");
  return id;
}

/** Troca (ou cria) a cópia que as telas leem na tabela dashboard_data. */
export async function gravarCopia(supa: ReturnType<typeof supabaseServidor>, nome: string, data: unknown): Promise<void> {
  const corpo = { file_name: nome, data, updated_at: new Date().toISOString() };
  const [linha] = await supa(`dashboard_data?select=id&file_name=eq.${nome}&order=updated_at.desc&limit=1`);
  await (linha ? supa(`dashboard_data?id=eq.${linha.id}`, { method: "PATCH", prefer: "return=minimal", body: corpo })
    : supa("dashboard_data", { method: "POST", prefer: "return=minimal", body: corpo }));
}
