import { describe, expect, it } from "vitest";
import { caminho, etapaDe, mapa, medir, metaHorasPorEntrega, type DemandaEf, type TarefaEf } from "@/lib/eficiencia";

let n = 0;
const t = (nome: string, extra: Partial<TarefaEf> = {}): TarefaEf => ({
  task_gid: String(++n), projeto_gid: "p1", nome, tipo: /entrega externa/i.test(nome) ? "entrega" : /^fup/i.test(nome) ? "fup" : "outra",
  cancelada: false, responsavel: "Ana", concluida: true, concluida_em: "2026-12-10", horas_lancadas: 1, ...extra,
});
const d = (dias: number, em = "2026-12-10"): DemandaEf => ({ task_gid: String(++n), entregue_em: em, concluida: true, dias_uteis_ate_entrega: dias });

describe("etapa da tarefa", () => {
  it("lê a etapa pelo nome", () => {
    expect(etapaDe(t("ACME - NDA - Análise/Elaboração"))).toBe("elaborar");
    expect(etapaDe(t("ACME - NDA - Elaboração e Entrega Externa"))).toBe("elaborar");
    expect(etapaDe(t("ACME - NDA - Revisão e Entrega Externa"))).toBe("revisar");
    expect(etapaDe(t("ACME - NDA - Entrega Externa"))).toBe("revisar");
    expect(etapaDe(t("ACME - NDA - Ajustes e Entrega Externa"))).toBe("ajustar");
    expect(etapaDe(t("FUP - ACME - NDA"))).toBe("fup");
    expect(etapaDe(t("REUNIÃO - ACME - NDA"))).toBe("reuniao");
    expect(etapaDe(t("ACME - NDA - Acompanhar assinatura"))).toBe("outras");
  });
});

describe("medida do mês", () => {
  it("divide as horas dos projetos pelas entregas", () => {
    const m = medir([t("X - Elaboração", { horas_lancadas: 2 }), t("X - Revisão e Entrega Externa", { horas_lancadas: 1, responsavel: "Bia" }), t("FUP - X", { horas_lancadas: 0.1 })], [], ["2026-12"]);
    expect(m.entregas).toBe(1);
    expect(m.horasPorEntrega).toBeCloseTo(3.1);
    expect(m.horasPorEtapa.elaborar).toBe(2);
    expect(m.minutosElaboracao).toBe(120);
  });

  it("deixa de fora cancelada, aberta e outro mês", () => {
    const m = medir([
      t("X - Entrega Externa"),
      t("[CANCELADO] X - Entrega Externa", { cancelada: true }),
      t("X - Entrega Externa", { concluida: false, concluida_em: null }),
      t("X - Entrega Externa", { concluida_em: "2026-11-30" }),
    ], [], ["2026-12"]);
    expect(m.entregas).toBe(1);
    expect(m.horas).toBe(1);
  });

  it("conta a entrega feita por uma pessoa só", () => {
    const sozinha = [t("A - Elaboração e Entrega Externa", { projeto_gid: "a" }), t("FUP - A", { projeto_gid: "a", responsavel: "Bia" })];
    const emDupla = [t("B - Elaboração", { projeto_gid: "b", concluida_em: "2026-12-08" }), t("B - Revisão e Entrega Externa", { projeto_gid: "b", responsavel: "Bia" })];
    const antiga = [t("C - Elaboração", { projeto_gid: "c", concluida_em: "2026-10-01", responsavel: "Bia" }), t("C - Entrega Externa", { projeto_gid: "c" })];
    const depois = [t("D - Entrega Externa", { projeto_gid: "d" }), t("D - Ajustes", { projeto_gid: "d", responsavel: "Bia", concluida_em: "2026-12-15" })];
    const m = medir([...sozinha, ...emDupla, ...antiga, ...depois], [], ["2026-12"]);
    expect(m.entregas).toBe(4);
    expect(m.entregasUmaPessoa).toBe(3); // só B teve duas pessoas até a entrega, dentro de 30 dias
    expect(m.umaPessoa).toBe(75);
  });

  it("tarefa sem responsável conta como outra pessoa", () => {
    const m = medir([t("B - Elaboração", { responsavel: null }), t("B - Revisão e Entrega Externa")], [], ["2026-12"]);
    expect(m.entregasUmaPessoa).toBe(0);
  });

  it("mede o prazo pela mediana e a fatia rápida", () => {
    const m = medir([], [d(0), d(2), d(4), d(9), d(3, "2026-11-10")], ["2026-12"]);
    expect(m.diasAteEntrega).toBe(3);
    expect(m.rapidas).toBe(50);
  });

  it("junta os meses da base e devolve nulo sem dados", () => {
    const m = medir([t("X - Entrega Externa", { concluida_em: "2026-10-05" }), t("X - Entrega Externa", { concluida_em: "2026-11-05" })], [], ["2026-10", "2026-11", "2026-12"]);
    expect(m.entregas).toBe(2);
    const vazio = medir([], [], ["2027-01"]);
    expect([vazio.horasPorEntrega, vazio.minutosElaboracao, vazio.diasAteEntrega, vazio.rapidas, vazio.umaPessoa]).toEqual([null, null, null, null, null]);
  });
});

describe("mapa e metas", () => {
  it("a meta de horas por entrega é a soma das metas das etapas", () => {
    const base = medir([t("X - Elaboração", { horas_lancadas: 2 }), t("X - Revisão e Entrega Externa", { horas_lancadas: 1 })], [], ["2026-12"]);
    const linhas = mapa(base, base);
    expect(linhas.find((l) => l.id === "elaborar")!.meta).toBeCloseTo(1.4);
    expect(linhas.find((l) => l.id === "revisar")!.meta).toBeCloseTo(0.8);
    expect(metaHorasPorEntrega(linhas)).toBeCloseTo(2.2);
  });

  it("sem entregas na base não inventa meta", () => {
    const vazio = medir([], [], ["2026-12"]);
    expect(metaHorasPorEntrega(mapa(vazio, vazio))).toBeNull();
  });

  it("mostra quanto do caminho foi andado, para cima ou para baixo", () => {
    expect(caminho(4, 3, 3.5)).toBe(50);
    expect(caminho(4, 3, 4.5)).toBe(0);
    expect(caminho(4, 3, 2)).toBe(100);
    expect(caminho(40, 55, 46)).toBeCloseTo(40);
    expect(caminho(null, 3, 2)).toBeNull();
  });
});
