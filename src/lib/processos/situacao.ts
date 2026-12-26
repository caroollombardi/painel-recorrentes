import type { ProcessoLista } from "./dados";
import type { Decisao, Macro, QuemFaz } from "./tipos";

// O que quem decide quer saber dos processos: o que espera por alguém e onde pode falhar. Só contas, sem tela.

/** Os processos que contam: nem arquivados, nem o de exemplo. */
export const reais = (ps: ProcessoLista[]) => ps.filter((p) => !p.arquivado_em && !p.demonstrativo);
export const emAberto = (p: Pick<ProcessoLista, "decisoes">) => p.decisoes.filter((d) => d.status === "aberta").length;
/** Escrito, com responsável e sem pergunta em aberto: só falta aprovar. */
export const pronto = (p: ProcessoLista) => !p.vigente && !!p.aberta && p.aberta.status !== "aprovacao" && !!p.responsavel_id && !emAberto(p);

/** As perguntas ainda sem resposta, só dos processos que contam. */
export const semResposta = (ds: Decisao[], ps: ProcessoLista[]) => { const ids = new Set(reais(ps).map((p) => p.id)); return ds.filter((d) => d.status === "aberta" && ids.has(d.processo_id)); };

export interface PorQuem { quem: string; n: number; /** O prazo mais próximo, quando há. */ ate: string | null }
/** Decisões em aberto por quem decide, de quem tem mais para quem tem menos. */
export function porQuem(ds: Decisao[]): PorQuem[] {
  const m = new Map<string, PorQuem>();
  for (const d of ds) {
    if (d.status !== "aberta") continue;
    const x = m.get(d.quem) ?? { quem: d.quem, n: 0, ate: null };
    m.set(d.quem, { ...x, n: x.n + 1, ate: d.prazo && (!x.ate || d.prazo < x.ate) ? d.prazo : x.ate });
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.quem.localeCompare(b.quem, "pt-BR"));
}

/** "de um sócio", "de Pessoas e Cultura". */
export const deQuem = (quem: string) => (/^s[oó]cios?$/i.test(quem.trim()) ? "de um sócio" : `de ${quem}`);

const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;
/** Uma frase que responde "em que pé está?". Sem as decisões no banco, não dá para dizer o que está pronto. */
export function emQuePe(ps: ProcessoLista[], temDecisoes = true): string {
  const todos = reais(ps), publicados = todos.filter((p) => p.vigente).length, prontos = temDecisoes ? todos.filter(pronto).length : 0;
  if (!todos.length) return "Ainda não há processos escritos.";
  const inicio = `${n(todos.length, "processo escrito", "processos escritos")}, ${publicados === 0 ? "nenhum publicado" : publicados === todos.length ? (todos.length === 1 ? "e já publicado" : "todos publicados") : n(publicados, "publicado", "publicados")}.`;
  return prontos ? `${inicio} ${prontos === 1 ? "1 está pronto" : `${prontos} estão prontos`} para aprovar.` : inicio;
}

/** Quem concentra mais passos, se passar de um em cada cinco. */
export function concentracao(qs: QuemFaz[]) {
  const total = qs.reduce((s, q) => s + q.passos, 0), maior = [...qs].sort((a, b) => b.passos - a.passos)[0];
  return maior && maior.passos / total > 0.2 ? { ...maior, total, pct: Math.round((maior.passos / total) * 100) } : null;
}

/** Etapas do cliente (da prospecção ao relacionamento) que ainda não têm processo. */
export const etapasSemProcesso = (macros: Macro[], ps: ProcessoLista[]) =>
  macros.filter((m) => m.ativo && m.tipo === "finalistico" && !reais(ps).some((p) => p.macroprocesso_id === m.id));

export interface GrupoDecisoes { p: ProcessoLista; itens: Decisao[] }
/** Agrupa por processo, mantendo a ordem em que chegam: primeiro o que tem prazo. */
export function porProcesso(ds: Decisao[], ps: ProcessoLista[]): GrupoDecisoes[] {
  const m = new Map<string, Decisao[]>();
  for (const d of ds) m.set(d.processo_id, [...(m.get(d.processo_id) ?? []), d]);
  return [...m].flatMap(([id, itens]) => { const p = ps.find((x) => x.id === id); return p ? [{ p, itens }] : []; });
}
/** Para colar no Teams ou num e-mail. */
export const emTexto = (gs: GrupoDecisoes[], data: (d: string) => string) => {
  let i = 0;
  return gs.map(({ p, itens }) => [p.nome, ...itens.map((d) => {
    const linhas = [`${++i}. ${d.pergunta}${d.prazo ? ` (até ${data(d.prazo)})` : ""}`];
    if (d.contexto) linhas.push(d.contexto);
    if (d.opcoes.length) linhas.push(`Opções: ${d.opcoes.join(" / ")}`);
    return linhas.join("\n");
  })].join("\n\n")).join("\n\n\n");
};
