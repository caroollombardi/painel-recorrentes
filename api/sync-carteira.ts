import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  ultimoAvanco,
  clientePeloNome, ehInterno, linhaDaCarteira, normalizar, resumoDoDia,
  type CarProjeto, type CarTarefa, type LinhaCarteira,
} from "./_lib/carteira-core.js";

// =====================================================================
// Carteira de projetos · sincronização Asana → Supabase
// Projetos lidos: todos os que estão abertos dentro do portfólio CLIENTES (um portfólio por cliente),
// mais os que seguem o padrão "CLIENTE - Demanda - Contrato" e ficaram fora dele.
// Projetos "WSA - …" (internos e prospecção) e modelos ficam de fora.
// Grava em public.carteira_projetos (uma linha por projeto aberto) e
// public.carteira_historico (uma linha por dia, para a evolução).
//
// Se o tempo da Vercel acabar, devolve "pendentes" e "rodada"; chamar de novo com
// ?rodada=<valor> continua de onde parou.
// =====================================================================

export const config = { maxDuration: 60 };

const ASANA = "https://app.asana.com/api/1.0";
const PORTFOLIO_CLIENTES = "1211533229884728";
const PARALELO = 10;
const ORCAMENTO_MS = 42_000; // para antes do limite de 60 s da Vercel
const OPT_PROJETO = "name,resource_type,completed,archived,created_at,permalink_url,owner.name,team.name,current_status_update.status_type";

async function asana(path: string, params: Record<string, string>, pat: string, tentativa = 1): Promise<any> {
  const r = await fetch(`${ASANA}${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${pat}` } });
  if (r.status === 429 && tentativa < 4) {
    const espera = Math.min(Number(r.headers.get("retry-after")) || 2 ** tentativa, 15);
    await new Promise((ok) => setTimeout(ok, espera * 1000));
    return asana(path, params, pat, tentativa + 1);
  }
  if (r.status === 429) throw new Error("O Asana pediu uma pausa (limite de uso). Aguarde 1 minuto e atualize de novo.");
  if (!r.ok) throw new Error(`Asana ${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

async function paginado(path: string, params: Record<string, string>, pat: string): Promise<any[]> {
  const out: any[] = [];
  let offset: string | undefined;
  do {
    const j = await asana(path, { ...params, limit: "100", ...(offset ? { offset } : {}) }, pat);
    out.push(...j.data);
    offset = j.next_page?.offset;
  } while (offset);
  return out;
}

async function emParalelo<T>(itens: T[], fn: (item: T) => Promise<void>, parar = () => false) {
  const fila = [...itens];
  await Promise.all(Array.from({ length: PARALELO }, async () => {
    while (fila.length && !parar()) await fn(fila.shift()!);
  }));
  return fila.length;
}

const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

const COPIA_AVANCOS = "__carteira_avancos__";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const e = process.env;
  const PAT = e.ASANA_PAT;
  const WS = e.ASANA_WORKSPACE;
  const URL_ = e.SUPABASE_URL || e.VITE_SUPABASE_URL;
  const ANON = e.VITE_SUPABASE_PUBLISHABLE_KEY || e.SUPABASE_ANON_KEY;
  const SECRET = e.SUPABASE_SECRET_KEY || e.SUPABASE_SERVICE_ROLE_KEY;
  const faltando = Object.entries({ ASANA_PAT: PAT, ASANA_WORKSPACE: WS, VITE_SUPABASE_URL: URL_, SUPABASE_SECRET_KEY: SECRET })
    .filter(([, v]) => !v).map(([k]) => k);
  if (faltando.length) return res.status(500).json({ ok: false, erro: `Variáveis faltando na Vercel: ${faltando.join(", ")}` });

  const chaves = { apikey: SECRET!, ...(SECRET!.startsWith("sb_") ? {} : { Authorization: `Bearer ${SECRET}` }) };
  const supa = async (caminho: string, init: RequestInit = {}) => {
    const r = await fetch(`${URL_}/rest/v1/${caminho}`, {
      ...init, headers: { ...chaves, "Content-Type": "application/json", ...(init.headers as Record<string, string>) },
    });
    if (!r.ok) throw new Error(`Supabase ${caminho.split("?")[0]}: ${r.status} ${await r.text()}`);
    return r;
  };

  // Só a rotina diária da Vercel ou alguém logado, e que não seja do perfil "indicadores"
  const auth = (req.headers.authorization as string) || "";
  if (!(e.CRON_SECRET && auth === `Bearer ${e.CRON_SECRET}`)) {
    const u = auth.startsWith("Bearer ") && ANON
      ? await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: ANON, Authorization: auth } }) : null;
    if (!u?.ok) return res.status(401).json({ ok: false, erro: "Entre no painel de novo para atualizar." });
    const { id } = await u.json() as { id: string };
    const perfis = await (await supa(`user_roles?select=role&user_id=eq.${id}`)).json() as { role: string }[];
    if (!perfis.some((p) => p.role !== "indicadores")) return res.status(403).json({ ok: false, erro: "Seu perfil não atualiza a carteira." });
  }

  try {
    const inicio = Date.now();
    const q = typeof req.query.rodada === "string" ? req.query.rodada : "";
    const rodada = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(q) ? q : new Date(inicio).toISOString();
    const hoje = hojeSP();

    // 1. Clientes (portfólio CLIENTES), todos os projetos do workspace, pessoas e cadastro da equipe
    const abertos = new Map<string, { p: CarProjeto; cliente: string; fora: boolean }>();
    const conhecidos = new Set<string>();
    const [, todos, usuarios, equipe] = await Promise.all([
      (async () => {
        const clientes = await paginado(`/portfolios/${PORTFOLIO_CLIENTES}/items`, { opt_fields: "name,resource_type" }, PAT!);
        await emParalelo(clientes.filter((c) => c.resource_type === "portfolio"), async (c) => {
          for (const p of await paginado(`/portfolios/${c.gid}/items`, { opt_fields: OPT_PROJETO }, PAT!)) {
            if (p.resource_type !== "project") continue;
            conhecidos.add(p.gid);
            if (!p.completed && !p.archived && !ehInterno(p.name)) abertos.set(p.gid, { p, cliente: c.name, fora: false });
          }
        });
      })(),
      paginado(`/workspaces/${WS}/projects`, { archived: "false", opt_fields: OPT_PROJETO }, PAT!),
      paginado(`/workspaces/${WS}/users`, { opt_fields: "name" }, PAT!),
      supa("equipe?select=nome,apelidos,ativo").then((r) => r.json()).catch(() => []),
    ]);
    if (!abertos.size) throw new Error("O Asana não devolveu nenhum projeto do portfólio CLIENTES. Os dados anteriores foram mantidos.");
    for (const p of todos as CarProjeto[]) {
      if (p.completed || conhecidos.has(p.gid)) continue;
      const cliente = clientePeloNome(p.name);
      if (cliente) abertos.set(p.gid, { p, cliente, fora: true });
    }

    // Saiu do escritório: inativo em Configurações → Equipe, ou fora do Asana
    const noAsana = new Set(usuarios.map((u: any) => u.gid));
    const inativos = new Set<string>((equipe as any[]).filter((m) => m.ativo === false)
      .flatMap((m) => [m.nome, ...(m.apelidos ?? [])]).map(normalizar));
    const saiu = (x: { gid?: string; name: string }) => inativos.has(normalizar(x.name)) || (!!x.gid && !noAsana.has(x.gid));

    // 2. Tarefas pendentes de cada projeto, começando pelos lidos há mais tempo
    const gravados = await (await supa("carteira_projetos?select=projeto_gid,sincronizado_em&limit=5000")).json() as { projeto_gid: string; sincronizado_em: string }[];
    const lidoEm = new Map(gravados.map((g) => [g.projeto_gid, new Date(g.sincronizado_em).toISOString()]));
    const fila = [...abertos.values()]
      .filter(({ p }) => (lidoEm.get(p.gid) ?? "") < rodada)
      .sort((a, b) => (lidoEm.get(a.p.gid) ?? "").localeCompare(lidoEm.get(b.p.gid) ?? ""));
    const avancos: Record<string, string | null> = {};
    const [copia] = await (await supa(`dashboard_data?select=id,data&file_name=eq.${COPIA_AVANCOS}&limit=1`)).json() as { id: string; data: Record<string, string | null> }[];
    const semana = new Date(inicio - 7 * 864e5).toISOString().slice(0, 10);
    const umAno = new Date(inicio - 365 * 864e5).toISOString().slice(0, 10);
    const linhas: (LinhaCarteira & { sincronizado_em: string })[] = [];
    const pendentes = await emParalelo(fila, async ({ p, cliente, fora }) => {
      // Além das pendentes, as concluídas desde o último avanço conhecido (na primeira vez, um ano).
      // Ler o ano inteiro toda vez gasta o limite de uso do Asana.
      const conhecido = copia?.data?.[p.gid] ?? null;
      const desde = conhecido ?? (copia && p.gid in copia.data ? semana : umAno);
      const tarefas: (CarTarefa & { completed_at?: string | null })[] = await paginado(`/projects/${p.gid}/tasks`,
        { completed_since: `${desde}T00:00:00-03:00`, opt_fields: "name,completed,completed_at,due_on,assignee.name" }, PAT!);
      avancos[p.gid] = ultimoAvanco(tarefas) ?? conhecido;
      linhas.push({ ...linhaDaCarteira(p, tarefas, cliente, hoje, saiu, fora), sincronizado_em: new Date().toISOString() });
    }, () => Date.now() - inicio > ORCAMENTO_MS);

    // 3. Grava o que leu e tira os projetos que foram concluídos ou arquivados
    if (linhas.length) {
      await supa("carteira_projetos?on_conflict=projeto_gid", {
        method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(linhas),
      });
    }
    // Data do último avanço por projeto, numa cópia à parte da tabela
    if (linhas.length) {
      const juntos = Object.fromEntries(Object.entries({ ...copia?.data, ...avancos }).filter(([g]) => abertos.has(g)));
      await supa(copia ? `dashboard_data?id=eq.${copia.id}` : "dashboard_data", {
        method: copia ? "PATCH" : "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ file_name: COPIA_AVANCOS, data: juntos, updated_at: new Date().toISOString() }),
      });
    }
    const sairam = gravados.map((g) => g.projeto_gid).filter((g) => !abertos.has(g));
    for (let i = 0; i < sairam.length; i += 100) {
      await supa(`carteira_projetos?projeto_gid=in.(${sairam.slice(i, i + 100).join(",")})`,
        { method: "DELETE", headers: { Prefer: "return=minimal" } });
    }

    // 4. Leitura completa: registra o retrato do dia
    if (!pendentes) {
      const agora = await (await supa("carteira_projetos?select=*&limit=5000")).json() as LinhaCarteira[];
      await supa("carteira_historico?on_conflict=dia", {
        method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify([{ dia: hoje, ...resumoDoDia(agora), atualizado_em: new Date().toISOString() }]),
      });
    }
    return res.status(200).json({ ok: true, rodada, abertos: abertos.size, lidos: linhas.length, pendentes, removidos: sairam.length });
  } catch (err) {
    console.error("[sync-carteira]", err);
    return res.status(500).json({ ok: false, erro: (err as Error).message });
  }
}
