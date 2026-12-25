// Indicadores de eficiência do processo de Contratos (CTR-001), sem acesso a rede.
// Tudo sai das tarefas que /api/sync-contratos já grava todo dia em contratos_tarefas.
// A linha de base é fixa (out a dez/2026, antes da IA nos passos); as metas são percentuais sobre ela.

export interface TarefaEf {
  task_gid: string;
  projeto_gid: string;
  nome: string;
  tipo: "entrega" | "fup" | "outra";
  cancelada: boolean;
  responsavel: string | null;
  concluida: boolean;
  concluida_em: string | null; // AAAA-MM-DD
  horas_lancadas: number | null;
}
export interface DemandaEf { task_gid: string; entregue_em: string | null; concluida: boolean; dias_uteis_ate_entrega: number | null }

export type Etapa = "elaborar" | "revisar" | "ajustar" | "fup" | "reuniao" | "outras";

export const BASE_MESES = ["2026-10", "2026-11", "2026-12"];
export const JANELA_LEITURA_DIAS = 30;
export const RAPIDA_ATE_DIAS = 2;

/** Onde o tempo vai, o que a IA faz ali e quanto se espera reduzir das horas por entrega. */
export const ETAPAS: { id: Etapa; nome: string; ia: string; reducao: number }[] = [
  { id: "elaborar", nome: "Elaborar e analisar", ia: "Rascunho pelo modelo do cliente; na minuta da contraparte, o que mudou e o risco", reducao: 0.30 },
  { id: "revisar", nome: "Revisar e entregar", ia: "Conferência de partes, valores e prazos; e-mail de entrega com o que o cliente decide", reducao: 0.20 },
  { id: "ajustar", nome: "Ajustes", ia: "A conferência antes do envio reduz o que volta", reducao: 0.30 },
  { id: "outras", nome: "Respostas e acompanhamentos", ia: "Rascunho da resposta e aviso de assinatura ou protocolo parado", reducao: 0.15 },
  { id: "reuniao", nome: "Reuniões e alinhamentos", ia: "Resumo do combinado a partir da gravação", reducao: 0.10 },
  { id: "fup", nome: "Follow-up", ia: "Uma mensagem por cliente, uma vez por semana", reducao: 0.50 },
];

/** Metas dos indicadores que não são horas. Positivo sobe, negativo desce; em fração da base ou em pontos. */
export const META = { minutosElaboracao: -0.30, diasAteEntrega: -0.30, rapidasPontos: 15 };

const norm = (s: string) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function etapaDe(t: Pick<TarefaEf, "nome" | "tipo">): Etapa {
  const n = norm(t.nome);
  if (t.tipo === "fup" || /^\s*fup\b/.test(n)) return "fup";
  if (/reuni|kickoff|alinhamento|ligacao/.test(n)) return "reuniao";
  if (/ajuste/.test(n)) return "ajustar";
  if (/elabora|analise|pesquisa|minuta/.test(n)) return "elaborar";
  if (/revis|validac|conferencia/.test(n) || t.tipo === "entrega") return "revisar";
  return "outras";
}

const mediana = (v: number[]) => {
  if (!v.length) return null;
  const o = [...v].sort((a, b) => a - b), m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export interface Medida {
  entregas: number;
  horas: number;
  horasPorEtapa: Record<Etapa, number>;
  /** Horas lançadas nos projetos da área para cada entrega feita. */
  horasPorEntrega: number | null;
  /** Mediana, em minutos, de uma tarefa de elaboração ou análise. */
  minutosElaboracao: number | null;
  elaboracoes: number;
  /** Mediana de dias úteis da abertura da demanda até a entrega. */
  diasAteEntrega: number | null;
  /** % das entregas em até 2 dias úteis. */
  rapidas: number | null;
  /** % das entregas em que só uma pessoa trabalhou no projeto nos 30 dias antes. */
  umaPessoa: number | null;
  entregasUmaPessoa: number;
}

/** Mede um ou mais meses juntos (meses no formato AAAA-MM). */
export function medir(tarefas: TarefaEf[], demandas: DemandaEf[], meses: string[]): Medida {
  const noPeriodo = (d: string | null) => !!d && meses.includes(d.slice(0, 7));
  const feitas = tarefas.filter((t) => t.concluida && !t.cancelada && t.concluida_em);
  const doPeriodo = feitas.filter((t) => noPeriodo(t.concluida_em));
  const entregas = doPeriodo.filter((t) => t.tipo === "entrega");

  const horasPorEtapa = { elaborar: 0, revisar: 0, ajustar: 0, fup: 0, reuniao: 0, outras: 0 } as Record<Etapa, number>;
  for (const t of doPeriodo) horasPorEtapa[etapaDe(t)] += t.horas_lancadas ?? 0;
  const horas = Object.values(horasPorEtapa).reduce((a, b) => a + b, 0);

  const elaboracoes = doPeriodo.filter((t) => etapaDe(t) === "elaborar" && (t.horas_lancadas ?? 0) > 0);

  // Quem trabalhou no projeto até a entrega (follow-up não é leitura do documento)
  const porProjeto = new Map<string, TarefaEf[]>();
  for (const t of feitas) if (t.tipo !== "fup") porProjeto.set(t.projeto_gid, [...(porProjeto.get(t.projeto_gid) ?? []), t]);
  const entregasUmaPessoa = entregas.filter((e) => {
    const pessoas = new Set((porProjeto.get(e.projeto_gid) ?? [])
      .filter((t) => t.concluida_em! <= e.concluida_em! && diasEntre(t.concluida_em!, e.concluida_em!) <= JANELA_LEITURA_DIAS)
      .map((t) => t.responsavel ?? "sem responsável"));
    return pessoas.size < 2;
  }).length;

  const prazos = demandas.filter((d) => d.concluida && noPeriodo(d.entregue_em) && d.dias_uteis_ate_entrega != null).map((d) => Number(d.dias_uteis_ate_entrega));

  return {
    entregas: entregas.length,
    horas,
    horasPorEtapa,
    horasPorEntrega: entregas.length ? horas / entregas.length : null,
    minutosElaboracao: (() => { const m = mediana(elaboracoes.map((t) => t.horas_lancadas! * 60)); return m == null ? null : Math.round(m); })(),
    elaboracoes: elaboracoes.length,
    diasAteEntrega: mediana(prazos),
    rapidas: prazos.length ? (prazos.filter((p) => p <= RAPIDA_ATE_DIAS).length / prazos.length) * 100 : null,
    umaPessoa: entregas.length ? (entregasUmaPessoa / entregas.length) * 100 : null,
    entregasUmaPessoa,
  };
}

export interface LinhaMapa { id: Etapa; nome: string; ia: string; reducao: number; base: number | null; meta: number | null; atual: number | null }

/** Horas por entrega em cada etapa: base, meta e mês escolhido. */
export function mapa(base: Medida, atual: Medida): LinhaMapa[] {
  const por = (m: Medida, e: Etapa) => (m.entregas ? m.horasPorEtapa[e] / m.entregas : null);
  return ETAPAS.map((e) => {
    const b = por(base, e.id);
    return { ...e, base: b, meta: b == null ? null : b * (1 - e.reducao), atual: por(atual, e.id) };
  });
}

/** Meta de horas por entrega: a soma das metas das etapas. */
export const metaHorasPorEntrega = (linhas: LinhaMapa[]) => (linhas.some((l) => l.meta == null) ? null : linhas.reduce((a, l) => a + l.meta!, 0));

/** Quanto do caminho entre a base e a meta já foi andado (0 a 100). Nulo sem base, meta ou valor. */
export function caminho(base: number | null, meta: number | null, atual: number | null): number | null {
  if (base == null || meta == null || atual == null || base === meta) return null;
  return Math.max(0, Math.min(100, ((atual - base) / (meta - base)) * 100));
}
