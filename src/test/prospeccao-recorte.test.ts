import { describe, expect, it } from "vitest";
import { recortarProspeccao } from "@/lib/prospeccao-recorte";
import type { ProspeccaoData } from "@/hooks/use-prospeccao-data";

const FORA = "Lorenzo Bachiega Scripes";
const item = (gid: string, owner: string | null, extra = {}) => ({
  gid, name: `WSA - ${gid}`, owner, statusGeral: "concluido", desfecho: "ganho", motivo: "", motivoFonte: "status_projeto",
  etapaAtual: "Ganho", areaJuridica: null, origemLead: "Indicação", createdAt: "2026-12-20", modifiedAt: "2026-12-20", noPlacar: true, ...extra,
});
const reuniao = (projetoGid: string, agendadaPor: string) => ({
  projetoGid, projeto: projetoGid, dono: null, taskGid: projetoGid, agendadaEm: "2026-12-20", agendadaPor,
  responsavel: agendadaPor, concluidaNoCadastro: false, reuniaoData: "2026-12-28", reuniaoDataPor: agendadaPor,
});
const dados = {
  generatedAt: "", resumo: { total: 99 }, funilEtapas: { Ganho: 9, Perdido: 9, "Lead recebido": 9 }, origemLeadCounts: {}, areaJuridicaCounts: {},
  porResponsavel: { [FORA]: { concluidos: 1, semMotivo: 0, pct: 0 } },
  pendentes: [{ gid: "b", name: "b", owner: FORA, desfecho: "vazio", motivoFonte: "nao_encontrado" }],
  items: [
    item("a", "Pedro Wolff"), item("b", FORA, { desfecho: "vazio" }), item("c", null, { desfecho: "vazio" }),
    item("m", "Pedro Wolff", { name: "WSA - [Lead] - [Demanda] | MODELO OFICIAL DE PROSPECÇÃO v2", statusGeral: "em_dia" }),
  ],
  placar: {
    inicio: "", projetosNoPlacar: 4, reunioesAgendadas: [reuniao("a", FORA), reuniao("b", FORA)], reunioesFuturas: [reuniao("a", "Pedro Wolff")],
    reunioesPendentes: [], agendadasSemData: [], semTarefaAgendamento: [{ projetoGid: "b", projeto: "b", dono: FORA }],
  },
} as unknown as ProspeccaoData;

describe("recorte da prospecção", () => {
  const r = recortarProspeccao(dados, Date.parse("2026-12-23"));
  it("tira os projetos e refaz os totais", () => {
    expect(r.items.map((i) => i.gid)).toEqual(["a", "c"]);
    expect(r.resumo).toMatchObject({ total: 2, ganho: 1, semMotivo: 1, emDia: 0 });
    expect(r.funilEtapas).toEqual({ Ganho: 2, Perdido: 0, "Lead recebido": 0 });
    expect(r.pendentes).toEqual([]);
  });
  it("não deixa o nome em nenhum lugar", () => expect(JSON.stringify(r)).not.toContain("Lorenzo"));
  it("mantém a reunião do projeto que fica", () => expect(r.placar!.reunioesAgendadas).toHaveLength(1));
  it("não altera a cópia original", () => expect(dados.items).toHaveLength(4));
});
