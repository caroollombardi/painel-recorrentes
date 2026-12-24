import type { VercelRequest } from "@vercel/node";

// Conexão com o Supabase e quem pode chamar uma rotina: a Vercel (CRON_SECRET) ou um usuário logado com o perfil certo.

export class Recusado extends Error { constructor(public status: number, mensagem: string) { super(mensagem); } }

export function supabaseServidor() {
  const e = process.env;
  const url = e.SUPABASE_URL || e.VITE_SUPABASE_URL;
  const chave = e.SUPABASE_SECRET_KEY || e.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new Error("Falta a chave do Supabase na Vercel.");
  // A chave nova (sb_secret_) vai só no apikey
  const base = { apikey: chave, "Content-Type": "application/json", ...(chave.startsWith("sb_") ? {} : { Authorization: `Bearer ${chave}` }) };
  return async (caminho: string, init: { method?: string; prefer?: string; body?: unknown } = {}): Promise<any> => {
    const r = await fetch(`${url}/rest/v1/${caminho}`, {
      method: init.method ?? "GET",
      headers: { ...base, ...(init.prefer ? { Prefer: init.prefer } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const t = await r.text();
    if (!r.ok) throw new Error(`Supabase ${caminho.split("?")[0]}: ${r.status} ${t}`);
    return t ? JSON.parse(t) : null;
  };
}

/** Quem não é da rotina diária precisa estar logado, ativo e com um perfil que veja o painel todo. Sem permissão, lança Recusado. */
export async function exigirEquipe(req: VercelRequest, supa: ReturnType<typeof supabaseServidor>): Promise<string> {
  const e = process.env;
  const auth = String(req.headers.authorization || "");
  if (e.CRON_SECRET && auth === `Bearer ${e.CRON_SECRET}`) return "cron";
  const url = e.SUPABASE_URL || e.VITE_SUPABASE_URL;
  const anon = e.VITE_SUPABASE_PUBLISHABLE_KEY || e.SUPABASE_ANON_KEY;
  const u = auth.startsWith("Bearer ") && anon ? await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: auth } }) : null;
  const id = u?.ok ? ((await u.json()) as { id?: string }).id : null;
  if (!id) throw new Recusado(401, "Sua sessão expirou. Entre de novo no painel.");
  const [papeis, perfil] = await Promise.all([
    supa(`user_roles?select=role&user_id=eq.${id}`) as Promise<{ role: string }[]>,
    supa(`profiles?select=is_active&user_id=eq.${id}`),
  ]);
  if (!papeis?.some((p) => p.role !== "indicadores") || perfil?.[0]?.is_active === false) throw new Recusado(403, "Seu acesso não permite isso.");
  return id;
}

/** Troca (ou cria) a cópia que as telas leem na tabela dashboard_data. */
export async function gravarCopia(supa: ReturnType<typeof supabaseServidor>, nome: string, data: unknown): Promise<void> {
  const corpo = { file_name: nome, data, updated_at: new Date().toISOString() };
  const [linha] = await supa(`dashboard_data?select=id&file_name=eq.${nome}&order=updated_at.desc&limit=1`);
  await (linha ? supa(`dashboard_data?id=eq.${linha.id}`, { method: "PATCH", prefer: "return=minimal", body: corpo })
    : supa("dashboard_data", { method: "POST", prefer: "return=minimal", body: corpo }));
}
