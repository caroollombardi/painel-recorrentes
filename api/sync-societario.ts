import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  marcosDoProjeto, RE_FORA_DO_FLUXO, type SocProjeto, type SocTask,
} from "./_lib/societario-core.js";

// =====================================================================
// Indicadores da área de Societário · sincronização Asana → Supabase
// Projetos lidos:
//   · projetos do time "WSA - SOCIETÁRIO" no Asana;
//   · projetos com alguma tarefa com a tag "WSA - Societário";
//   · gids extras em ASANA_SOCIETARIO_PROJETOS (separados por vírgula).
// Ficam de fora: projetos comerciais ("WSA - …"), backlog, mensais e ASANA_EXCLUIR_PROJETOS.
// Os marcos de cada projeto saem de api/_lib/societario-core.ts.
// Grava em public.societario_projetos e public.societario_documentos.
//
// GET /api/sync-societario               → projetos mexidos nos últimos 400 dias
// GET /api/sync-societario?desde=AAAA-MM-DD → carga histórica
// =====================================================================

export const config = { maxDuration: 60 };

const ASANA = "https://app.asana.com/api/1.0";
const DIAS_PADRAO = 400;
const PARALELO = 6;
const TIME_SOCIETARIO = "1211438987886766";   // WSA - SOCIETÁRIO
const TAG_SOCIETARIO = "1209784987429990";    // WSA - Societário

const OPT_PROJETO = "name,created_at,modified_at,completed,completed_at,archived,permalink_url,current_status_update.status_type,current_status_update.created_at";
const OPT_TAREFA = [
  "name", "created_at", "completed", "completed_at", "due_on", "permalink_url",
  "tags.name", "memberships.section.name", "memberships.section.gid", "memberships.project.gid",
].join(",");

async function asana(path: string, params: Record<string, string>, pat: string): Promise<any> {
  for (;;) {
    const r = await fetch(`${ASANA}${path}?${new URLSearchParams(params)}`, {
      headers: { Authorization: `Bearer ${pat}` },
    });
    if (r.status === 429) {
      await new Promise((ok) => setTimeout(ok, Number(r.headers.get("retry-after") || 30) * 1000));
      continue;
    }
    if (!r.ok) throw new Error(`Asana ${path}: ${r.status} ${await r.text()}`);
    return r.json();
  }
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

// A busca do Asana devolve até 100 por chamada e não pagina: avança pela data de criação.
async function projetosPelaTag(ws: string, pat: string, desde: string): Promise<Set<string>> {
  const gids = new Set<string>();
  let depois = `${desde}T00:00:00.000Z`;
  for (let i = 0; i < 50; i++) {
    const j = await asana(`/workspaces/${ws}/tasks/search`, {
      "tags.any": TAG_SOCIETARIO,
      "created_at.after": depois,
      sort_by: "created_at",
      sort_ascending: "true",
      opt_fields: "created_at,memberships.project.gid",
      limit: "100",
    }, pat);
    for (const t of j.data) for (const m of t.memberships || []) if (m.project?.gid) gids.add(m.project.gid);
    if (j.data.length < 100) break;
    depois = j.data[j.data.length - 1].created_at;
  }
  return gids;
}

async function autorizado(req: VercelRequest, supaUrl: string, anonKey?: string): Promise<boolean> {
  const auth = (req.headers.authorization as string) || "";
  if (process.env.CRON_SECRET && auth === `Bearer ${process.env.CRON_SECRET}`) return true;
  if (!auth.startsWith("Bearer ") || !anonKey) return false;
  const r = await fetch(`${supaUrl}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: auth } });
  return r.ok;
}

async function gravar(supaUrl: string, secret: string, tabela: string, linhas: object[], conflito: string) {
  for (let i = 0; i < linhas.length; i += 500) {
    const r = await fetch(`${supaUrl}/rest/v1/${tabela}?on_conflict=${conflito}`, {
      method: "POST",
      headers: {
        apikey: secret,
        ...(secret.startsWith("sb_") ? {} : { Authorization: `Bearer ${secret}` }),
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(linhas.slice(i, i + 500)),
    });
    if (!r.ok) throw new Error(`Supabase ${tabela}: ${r.status} ${await r.text()}`);
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const e = process.env;
  const PAT = e.ASANA_PAT;
  const WS = e.ASANA_WORKSPACE;
  const SUPA_URL = e.SUPABASE_URL || e.VITE_SUPABASE_URL;
  const SUPA_ANON = e.VITE_SUPABASE_PUBLISHABLE_KEY || e.SUPABASE_ANON_KEY;
  const SUPA_SECRET = e.SUPABASE_SECRET_KEY || e.SUPABASE_SERVICE_ROLE_KEY;

  const faltando = Object.entries({ ASANA_PAT: PAT, ASANA_WORKSPACE: WS, VITE_SUPABASE_URL: SUPA_URL, SUPABASE_SECRET_KEY: SUPA_SECRET })
    .filter(([, v]) => !v).map(([k]) => k);
  if (faltando.length) return res.status(500).json({ ok: false, erro: `Variáveis faltando na Vercel: ${faltando.join(", ")}` });

  if (!(await autorizado(req, SUPA_URL!, SUPA_ANON))) return res.status(401).json({ ok: false, erro: "Não autorizado" });

  try {
    const q = typeof req.query.desde === "string" ? req.query.desde : "";
    const desde = /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : new Date(Date.now() - DIAS_PADRAO * 864e5).toISOString().slice(0, 10);
    const excluir = e.ASANA_EXCLUIR_PROJETOS ? new RegExp(e.ASANA_EXCLUIR_PROJETOS, "i") : null;

    // 1. Projetos candidatos
    const doTime: SocProjeto[] = await paginado(`/teams/${TIME_SOCIETARIO}/projects`,
      { archived: "false", opt_fields: OPT_PROJETO }, PAT!);
    const projetos = new Map<string, SocProjeto & { modified_at?: string }>();
    for (const p of doTime) projetos.set(p.gid, p);

    const extras = new Set<string>([
      ...(await projetosPelaTag(WS!, PAT!, desde)),
      ...(e.ASANA_SOCIETARIO_PROJETOS || "").split(",").map((s) => s.trim()).filter(Boolean),
    ]);
    for (const gid of extras) {
      if (projetos.has(gid)) continue;
      const j = await asana(`/projects/${gid}`, { opt_fields: OPT_PROJETO }, PAT!);
      projetos.set(gid, j.data);
    }

    const fila = [...projetos.values()].filter((p: any) =>
      !p.archived
      && !RE_FORA_DO_FLUXO.test(p.name || "")
      && !excluir?.test(p.name || "")
      && (p.modified_at ?? p.created_at) >= desde);

    // 2. Tarefas de cada projeto → marcos
    const linhasProjeto: object[] = [];
    const linhasDocumento: object[] = [];
    const agora = new Date().toISOString();
    await Promise.all(Array.from({ length: PARALELO }, async () => {
      while (fila.length) {
        const p = fila.shift()!;
        const tarefas: SocTask[] = await paginado(`/projects/${p.gid}/tasks`, { opt_fields: OPT_TAREFA }, PAT!);
        const m = marcosDoProjeto(p, tarefas);
        // Só entra no indicador quem segue o fluxo: tem kickoff ou esqueleto registrado.
        if (!m.kickoff_em && m.documentos.length === 0) continue;
        const { documentos, ...marcos } = m;
        linhasProjeto.push({
          projeto_gid: p.gid,
          projeto_nome: p.name,
          url: p.permalink_url ?? null,
          ...marcos,
          sincronizado_em: agora,
        });
        for (const d of documentos) {
          linhasDocumento.push({
            id: `${p.gid}:${d.documento}`,
            projeto_gid: p.gid,
            projeto_nome: p.name,
            ...d,
            sincronizado_em: agora,
          });
        }
      }
    }));

    // 3. Grava no Supabase
    await gravar(SUPA_URL!, SUPA_SECRET!, "societario_projetos", linhasProjeto, "projeto_gid");
    await gravar(SUPA_URL!, SUPA_SECRET!, "societario_documentos", linhasDocumento, "id");

    // 4. Apaga o que não veio nesta leitura (projeto arquivado, mensal, excluído ou documento que sumiu)
    for (const tabela of ["societario_documentos", "societario_projetos"]) {
      const r = await fetch(`${SUPA_URL}/rest/v1/${tabela}?sincronizado_em=lt.${encodeURIComponent(agora)}`, {
        method: "DELETE",
        headers: {
          apikey: SUPA_SECRET!,
          ...(SUPA_SECRET!.startsWith("sb_") ? {} : { Authorization: `Bearer ${SUPA_SECRET}` }),
          Prefer: "return=minimal",
        },
      });
      if (!r.ok) throw new Error(`Supabase limpeza ${tabela}: ${r.status} ${await r.text()}`);
    }

    return res.status(200).json({ ok: true, desde, projetos: linhasProjeto.length, documentos: linhasDocumento.length });
  } catch (err) {
    console.error("[sync-societario]", err);
    return res.status(500).json({ ok: false, erro: (err as Error).message });
  }
}
