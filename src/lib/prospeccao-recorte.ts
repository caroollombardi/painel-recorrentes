import type { ProspeccaoData, ProspeccaoItem, Etapa } from "@/hooks/use-prospeccao-data";

// O recorte vale só para a leitura: a cópia salva continua completa. Se o projeto
// mudar de responsável no Asana, ele aparece de novo na próxima atualização.
const FORA_DO_RECORTE = ["Lorenzo Bachiega Scripes"];
// O projeto-modelo do Asana fica no portfólio, mas não é uma oportunidade
const MODELO_RE = /\[lead\]|modelo oficial/i;

const fora = (nome: string | null | undefined) => !!nome && FORA_DO_RECORTE.includes(nome);
const semMotivo = (i: ProspeccaoItem) => i.desfecho === "vazio" || i.desfecho === "generico";
const contar = <T,>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length;

function porChave(itens: ProspeccaoItem[], chave: (i: ProspeccaoItem) => string | null) {
  const r: Record<string, number> = {};
  for (const i of itens) { const k = chave(i); if (k) r[k] = (r[k] ?? 0) + 1; }
  return r;
}

export function recortarProspeccao(d: ProspeccaoData, agora = Date.now()): ProspeccaoData {
  const items = d.items.filter((i) => !fora(i.owner) && !MODELO_RE.test(i.name));
  const gids = new Set(items.map((i) => i.gid));
  const concluidos = items.filter((i) => i.statusGeral === "concluido");
  const emEspera = items.filter((i) => i.statusGeral === "em_espera");
  const ganho = contar(concluidos, (i) => i.desfecho === "ganho");
  const perdido = contar(concluidos, (i) => i.desfecho === "perdido");
  const pend = contar(concluidos, semMotivo);
  const semFunil = contar(items, (i) => i.etapaAtual === "Sem estrutura de funil");
  const diasDesde = (data: string) => (agora - new Date(data).getTime()) / 864e5;

  const porResponsavel: ProspeccaoData["porResponsavel"] = {};
  for (const i of concluidos) {
    const r = (porResponsavel[i.owner ?? "Sem responsável"] ??= { concluidos: 0, semMotivo: 0, pct: 0 });
    r.concluidos++;
    if (semMotivo(i)) r.semMotivo++;
    r.pct = Math.round((r.semMotivo / r.concluidos) * 100);
  }

  const funilEtapas = Object.fromEntries(Object.keys(d.funilEtapas).map((k) => [k, 0])) as Record<Etapa, number>;
  for (const i of items) funilEtapas[i.etapaAtual]++;

  // Em projeto que fica, some só o nome de quem está fora do recorte
  const nome = <T extends string | null>(n: T) => (fora(n) ? "—" : n);
  const fica = (r: { projetoGid: string }) => gids.has(r.projetoGid);
  const reuniao = <R extends NonNullable<ProspeccaoData["placar"]>["reunioesAgendadas"][number]>(r: R) =>
    ({ ...r, agendadaPor: nome(r.agendadaPor), responsavel: nome(r.responsavel), reuniaoDataPor: nome(r.reuniaoDataPor) });

  return {
    ...d,
    items,
    resumo: {
      total: items.length,
      emDia: contar(items, (i) => i.statusGeral === "em_dia"),
      emEspera: emEspera.length,
      semStatus: contar(items, (i) => i.statusGeral === "sem_status"),
      concluidos: concluidos.length,
      ganho,
      perdido,
      generico: contar(concluidos, (i) => i.desfecho === "generico"),
      vazio: contar(concluidos, (i) => i.desfecho === "vazio"),
      emEsperaAntigos: contar(emEspera, (i) => diasDesde(i.modifiedAt) > 7),
      novosUltimos30Dias: contar(items, (i) => diasDesde(i.createdAt) <= 30),
      semMotivo: pend,
      taxaSemMotivo: concluidos.length ? Math.round((pend / concluidos.length) * 100) : 0,
      taxaConversaoClassificados: ganho + perdido ? Math.round((ganho / (ganho + perdido)) * 100) : null,
      comEstruturaFunil: items.length - semFunil,
      semEstruturaFunil: semFunil,
    },
    funilEtapas,
    origemLeadCounts: porChave(items, (i) => i.origemLead),
    areaJuridicaCounts: porChave(items, (i) => i.areaJuridica),
    porResponsavel,
    pendentes: d.pendentes.filter((p) => gids.has(p.gid)),
    placar: d.placar && {
      ...d.placar,
      projetosNoPlacar: contar(items, (i) => !!i.noPlacar),
      reunioesAgendadas: d.placar.reunioesAgendadas.filter(fica).map(reuniao),
      reunioesFuturas: d.placar.reunioesFuturas?.filter(fica).map(reuniao),
      reunioesPendentes: d.placar.reunioesPendentes.filter(fica).map((r) => ({ ...r, responsavel: nome(r.responsavel) })),
      agendadasSemData: d.placar.agendadasSemData?.filter(fica).map((r) => ({ ...r, agendadaPor: nome(r.agendadaPor) })),
      semTarefaAgendamento: d.placar.semTarefaAgendamento.filter(fica),
    },
  };
}
