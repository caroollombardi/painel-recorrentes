import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  marcosDoProjeto, RE_FORA_DO_FLUXO, FLUXO_DESDE, classificarRadar, type SocProjeto, type SocTask,
} from "./_lib/societario-core.js";

// =====================================================================
// Indicadores da área de Societário · sincronização Asana → Supabase
// Projetos lidos:
//   · projetos do time "WSA - SOCIETÁRIO" no Asana;
//   · projetos com alguma tarefa com a tag "WSA - Societário";
//   · gids extras em ASANA_SOCIETARIO_PROJETOS (separados por vírgula).
// Ficam de fora: projetos comerciais ("WSA - …"), backlog, mensais e ASANA_EXCLUIR_PROJETOS.
// Os marcos de cada projeto saem de api/_lib/societario-core.ts.
// Grava em public.societario_projetos (inclusive quem não segue o fluxo, com no_fluxo = false) , public.societario_documentos e public.societario_esperas (tarefas "Aguardando cliente").
//
// Leitura incremental: só relê no Asana o projeto que mudou depois da última leitura.
// Se o tempo acabar, devolve "pendentes" e a próxima chamada continua de onde parou.
// GET /api/sync-societario               → projetos mexidos nos últimos 400 dias
// GET /api/sync-societario?desde=AAAA-MM-DD → carga histórica
// =====================================================================

export const config = { maxDuration: 60 };

const ASANA = "https://app.asana.com/api/1.0";
const DIAS_PADRAO = 400;
const PARALELO = 8;
const ORCAMENTO_MS = 40_000;            // para antes do limite de 60 s da Vercel
// Sobe quando o cálculo muda: projetos gravados com versão menor são relidos (aos poucos, dentro do orçamento).
const VERSAO_CALCULO = 3;
const TIME_SOCIETARIO = "1211438987886766";   // WSA - SOCIETÁRIO
const TAG_SOCIETARIO = "1209784987429990";    // WSA - Societário
// Times das outras áreas: quem está neles não conta como "advogado só de Societário" no radar
const TIMES_OUTRAS_AREAS = ["1211438987886775", "1211521951459491"]; // WSA - CONTRATOS, WSA - CONTENCIOSO
const RADAR_DIAS = 60;                        // radar olha projetos mexidos nos últimos 60 dias

const OPT_PROJETO = "name,created_at,modified_at,completed,completed_at,archived,permalink_url,current_status_update.status_type,current_status_update.created_at";
const OPT_TAREFA = [
  "name", "created_at", "completed", "completed_at", "due_on", "start_on", "permalink_url",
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

// Radar: projetos ativos fora do time de Societário que parecem ser de Societário.
// Devolve null se o tempo acabar antes de terminar (aí a lista anterior fica como está).
async function radarForaDoTime(ws: string, pat: string, gidsSocietario: Set<string>, excluir: RegExp | null,
  tempoAcabando: () => boolean): Promise<object[] | null> {
  const [doTime, ...outros] = await Promise.all([TIME_SOCIETARIO, ...TIMES_OUTRAS_AREAS]
    .map((t) => paginado(`/teams/${t}/users`, { opt_fields: "name" }, pat)));
  const deOutraArea = new Set(outros.flat().map((u: any) => u.gid));
  const advogados = new Set<string>(doTime.map((u: any) => u.gid).filter((g: string) => !deOutraArea.has(g)));

  const desde = new Date(Date.now() - RADAR_DIAS * 864e5).toISOString();
  const todos: any[] = await paginado(`/workspaces/${ws}/projects`, {
    archived: "false",
    opt_fields: "name,team.gid,team.name,completed,modified_at,permalink_url,owner.name,current_status_update.status_type",
  }, pat);
  const fila = todos.filter((p) =>
    !p.completed && p.current_status_update?.status_type !== "complete"
    && p.team?.gid !== TIME_SOCIETARIO && !gidsSocietario.has(p.gid)
    && (p.modified_at ?? "") >= desde
    && !RE_FORA_DO_FLUXO.test(p.name || "") && !excluir?.test(p.name || ""));

  const achados: object[] = [];
  let incompleto = false;
  await Promise.all(Array.from({ length: PARALELO }, async () => {
    while (fila.length) {
      if (tempoAcabando()) { incompleto = true; return; }
      const p = fila.shift()!;
      const tarefas = await paginado(`/projects/${p.gid}/tasks`, { opt_fields: "name,assignee.gid" }, pat);
      const r = classificarRadar(tarefas, advogados);
      if (!r.fora) continue;
      achados.push({
        projeto_gid: p.gid,
        projeto_nome: p.name,
        url: p.permalink_url ?? null,
        time_nome: p.team?.name ?? null,
        responsavel: p.owner?.name ?? null,
        ...r,
        detectado_em: new Date().toISOString(),
      });
    }
  }));
  return incompleto ? null : achados;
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

    const inicio = Date.now();
    const tempoAcabando = () => Date.now() - inicio > ORCAMENTO_MS;
    const supaHeaders = {
      apikey: SUPA_SECRET!,
      ...(SUPA_SECRET!.startsWith("sb_") ? {} : { Authorization: `Bearer ${SUPA_SECRET}` }),
    };

    // 1. Projetos candidatos (listas leves: sem tarefas)
    const doTime: (SocProjeto & { modified_at?: string; archived?: boolean })[] =
      await paginado(`/teams/${TIME_SOCIETARIO}/projects`, { archived: "false", opt_fields: OPT_PROJETO }, PAT!);
    const projetos = new Map(doTime.map((p) => [p.gid, p]));

    const extras = [...new Set<string>([
      ...(await projetosPelaTag(WS!, PAT!, desde)),
      ...(e.ASANA_SOCIETARIO_PROJETOS || "").split(",").map((x) => x.trim()).filter(Boolean),
    ])].filter((gid) => !projetos.has(gid));
    const filaExtras = [...extras];
    await Promise.all(Array.from({ length: PARALELO }, async () => {
      while (filaExtras.length) {
        const gid = filaExtras.shift()!;
        const j = await asana(`/projects/${gid}`, { opt_fields: OPT_PROJETO }, PAT!);
        projetos.set(gid, j.data);
      }
    }));

    const candidatos = [...projetos.values()].filter((p) =>
      !p.archived
      && !RE_FORA_DO_FLUXO.test(p.name || "")
      && !excluir?.test(p.name || "")
      && (p.modified_at ?? p.created_at) >= desde);
    const gidsCandidatos = new Set(candidatos.map((p) => p.gid));

    // 2. O que já está gravado: só relê projeto que mudou no Asana depois da última leitura
    const r0 = await fetch(`${SUPA_URL}/rest/v1/societario_projetos?select=projeto_gid,sincronizado_em,com_quem,versao_calculo`, { headers: supaHeaders });
    if (!r0.ok) throw new Error(`Supabase leitura: ${r0.status} ${await r0.text()}`);
    const gravados: any[] = await r0.json();
    // Linha sem "com_quem" foi gravada antes desse cálculo existir: relê para preencher.
    // Linha de uma versão anterior do cálculo também é relida.
    const lidoEm = new Map<string, string>(gravados.map((x) => [
      x.projeto_gid, x.com_quem && (x.versao_calculo ?? 0) >= VERSAO_CALCULO ? x.sincronizado_em : "",
    ]));
    const fila = candidatos
      .filter((p) => !lidoEm.has(p.gid) || (p.modified_at ?? p.created_at) > lidoEm.get(p.gid)!)
      // os nunca lidos primeiro, depois os mexidos há mais tempo
      .sort((x, y) => (lidoEm.get(x.gid) ?? "").localeCompare(lidoEm.get(y.gid) ?? ""));
    const totalFila = fila.length;

    // 3. Tarefas de cada projeto → marcos, até acabar o tempo
    const linhasProjeto: object[] = [];
    const linhasDocumento: object[] = [];
    const linhasEspera: object[] = [];
    const lidos: string[] = [];
    await Promise.all(Array.from({ length: PARALELO }, async () => {
      while (fila.length && !tempoAcabando()) {
        const p = fila.shift()!;
        const tarefas: SocTask[] = await paginado(`/projects/${p.gid}/tasks`, { opt_fields: OPT_TAREFA }, PAT!);
        const m = marcosDoProjeto(p, tarefas);
        const { documentos, esperas, ...marcos } = m;
        // Entra no painel: tem kickoff (previsto ou feito) ou esqueleto registrado, ou foi aberto depois
        // que o fluxo passou a valer (aí entra mesmo sem kickoff, como "sem kickoff").
        const noFluxo = !!m.kickoff_em || m.kickoff_previsto || documentos.length > 0 || m.aberto_em >= FLUXO_DESDE;
        lidos.push(p.gid);
        linhasProjeto.push({
          projeto_gid: p.gid,
          projeto_nome: p.name,
          url: p.permalink_url ?? null,
          ...marcos,
          no_fluxo: noFluxo,
          versao_calculo: VERSAO_CALCULO,
          sincronizado_em: new Date().toISOString(),
        });
        if (!noFluxo) continue;
        for (const w of esperas) {
          linhasEspera.push({
            id: w.tarefa_gid,
            projeto_gid: p.gid,
            projeto_nome: p.name,
            ...w,
            sincronizado_em: new Date().toISOString(),
          });
        }
        for (const d of documentos) {
          linhasDocumento.push({
            id: `${p.gid}:${d.documento}`,
            projeto_gid: p.gid,
            projeto_nome: p.name,
            ...d,
            sincronizado_em: new Date().toISOString(),
          });
        }
      }
    }));

    // 4. Grava: documentos e esperas dos projetos relidos são substituídos
    for (let i = 0; i < lidos.length; i += 100) {
      const lote = lidos.slice(i, i + 100).join(",");
      for (const tabela of ["societario_documentos", "societario_esperas"]) {
        const rd = await fetch(`${SUPA_URL}/rest/v1/${tabela}?projeto_gid=in.(${lote})`,
          { method: "DELETE", headers: { ...supaHeaders, Prefer: "return=minimal" } });
        if (!rd.ok) throw new Error(`Supabase ${tabela}: ${rd.status} ${await rd.text()}`);
      }
    }
    await gravar(SUPA_URL!, SUPA_SECRET!, "societario_projetos", linhasProjeto, "projeto_gid");
    await gravar(SUPA_URL!, SUPA_SECRET!, "societario_documentos", linhasDocumento, "id");
    await gravar(SUPA_URL!, SUPA_SECRET!, "societario_esperas", linhasEspera, "id");

    // 5. Apaga projetos que saíram da lista (arquivados, mensais, excluídos ou parados há mais de 400 dias)
    const sairam = [...lidoEm.keys()].filter((gid) => !gidsCandidatos.has(gid));
    for (let i = 0; i < sairam.length; i += 100) {
      const lote = sairam.slice(i, i + 100).join(",");
      for (const tabela of ["societario_documentos", "societario_esperas", "societario_projetos"]) {
        const r = await fetch(`${SUPA_URL}/rest/v1/${tabela}?projeto_gid=in.(${lote})`,
          { method: "DELETE", headers: { ...supaHeaders, Prefer: "return=minimal" } });
        if (!r.ok) throw new Error(`Supabase limpeza ${tabela}: ${r.status} ${await r.text()}`);
      }
    }

    const pendentes = fila.length;

    // 6. Radar de projetos fora do time (só quando a releitura terminou e ainda sobra tempo)
    let radar: number | null = null;
    if (!pendentes && !tempoAcabando()) {
      const achados = await radarForaDoTime(WS!, PAT!, new Set(projetos.keys()), excluir, tempoAcabando);
      if (achados) {
        const rr = await fetch(`${SUPA_URL}/rest/v1/societario_fora_radar?projeto_gid=not.is.null`,
          { method: "DELETE", headers: { ...supaHeaders, Prefer: "return=minimal" } });
        if (!rr.ok) throw new Error(`Supabase radar: ${rr.status} ${await rr.text()}`);
        await gravar(SUPA_URL!, SUPA_SECRET!, "societario_fora_radar", achados, "projeto_gid");
        radar = achados.length;
      }
    }

    // 7. Registra a hora desta atualização (aparece no painel)
    await gravar(SUPA_URL!, SUPA_SECRET!, "indicadores_sincronizacao",
      [{ area: "societario", atualizado_em: new Date().toISOString(), pendentes }], "area");
    return res.status(200).json({
      ok: true, desde, candidatos: candidatos.length, atualizados: lidos.length,
      pendentes, semMudanca: candidatos.length - totalFila, radar,
      projetos: linhasProjeto.length, documentos: linhasDocumento.length, esperas: linhasEspera.length,
    });
  } catch (err) {
    console.error("[sync-societario]", err);
    return res.status(500).json({ ok: false, erro: (err as Error).message });
  }
}
