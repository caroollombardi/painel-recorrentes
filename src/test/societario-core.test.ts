import { describe, it, expect } from "vitest";
import {
  marcosDoProjeto, tipoDocumento, isKickoff, RE_FORA_DO_FLUXO, classificarRadar, type SocTask,
} from "../../api/_lib/societario-core";

// Casos montados a partir de projetos reais do Asana (nov/2026).
let n = 0;
function t(name: string, opts: { feito?: string; prazo?: string; secao?: string; tags?: string[]; inicio?: string } = {}): SocTask {
  n += 1;
  return {
    gid: String(n),
    name,
    created_at: "2026-01-01T12:00:00Z",
    completed: !!opts.feito,
    completed_at: opts.feito ? `${opts.feito}T15:00:00Z` : null,
    due_on: opts.prazo ?? null,
    start_on: opts.inicio ?? null,
    tags: (opts.tags ?? []).map((name) => ({ name })),
    memberships: opts.secao ? [{ section: { gid: opts.secao, name: opts.secao } }] : [],
  };
}

const projeto = (created: string) => ({ gid: "p", name: "Projeto", created_at: `${created}T15:00:00Z` });
const HOJE = "2026-11-16";

describe("classificação", () => {
  it("reconhece o documento pelo nome ou pela seção", () => {
    expect(tipoDocumento("Elaboração do contrato de compra e venda de quotas")).toBe("CCVQ");
    expect(tipoDocumento("Aditivo ao contrato de compra e venda de quotas")).toBe("CCVQ");
    expect(tipoDocumento("Elaboração da ACS")).toBe("Alteração contratual");
    expect(tipoDocumento("Elaboração da Alteração do Contrato Social")).toBe("Alteração contratual");
    expect(tipoDocumento("Validação do Esqueleto AS")).toBe("Acordo de sócios");
    expect(tipoDocumento("Revisar as minutas")).toBeNull();
    expect(tipoDocumento("Constituição da Holding")).toBe("Contrato social");
    expect(tipoDocumento("Elaborar Opção de Compra")).toBe("Opção de compra / vesting");
    expect(tipoDocumento("Contrato de Compartilhamento de Serviços")).toBeNull();
  });

  it("kickoff não confunde agendamento nem e-mail", () => {
    expect(isKickoff(t("Agendar Kickoff"))).toBe(false);
    expect(isKickoff(t("E-mail Kickoff"))).toBe(false);
    expect(isKickoff(t("Kickoff + resumo do kickoff/solicitação de documentos"))).toBe(true);
  });

  it("projetos comerciais, backlog e mensais ficam fora", () => {
    expect(RE_FORA_DO_FLUXO.test("WSA - Movarte - Reorganização Societária")).toBe(true);
    expect(RE_FORA_DO_FLUXO.test("BACKLOG TAREFAS ÊXITO")).toBe(true);
    expect(RE_FORA_DO_FLUXO.test("MOVARTE - Holding - Ato")).toBe(false);
  });
});

describe("Movarte · Holding", () => {
  const tarefas = [
    t("Agendar Kickoff", { feito: "2026-10-28", prazo: "2026-10-28" }),
    t("Kickoff", { feito: "2026-10-29", prazo: "2026-10-28" }),
    t("Kickoff + resumo do kickoff/solicitação de documentos", { feito: "2026-10-30", prazo: "2026-10-28" }),
    t("Elaboração Esqueleto ", { feito: "2026-10-29", secao: "Constituição da Holding" }),
    t("Validação Esqueleto ", { feito: "2026-10-29", secao: "Constituição da Holding" }),
    t("Revisão Contrato Social da Holding", { feito: "2026-11-03", secao: "Constituição da Holding" }),
    t("Reunião de alinhamento com cliente e entrega do documento", { feito: "2026-11-05", secao: "Constituição da Holding" }),
    t("Ajuste no documento + envio ao cliente", { prazo: "2026-11-16", secao: "Constituição da Holding" }),
    t("Elaboração do Esqueleto ", { feito: "2026-11-03", secao: "Alteração do Contrato Social" }),
    t("Elaboração da ACS", { feito: "2026-11-06", secao: "Alteração do Contrato Social" }),
    t("Revisão ACS", { feito: "2026-11-04", secao: "Alteração do Contrato Social" }),
    t("Entrega ACS", { feito: "2026-11-09", secao: "Alteração do Contrato Social" }),
    t("Elaboração de Esqueleto ", { feito: "2026-11-03", secao: "Aditivo ao contrato de compra e venda de quotas" }),
    t("Validação de Esqueleto", { feito: "2026-11-04", secao: "Aditivo ao contrato de compra e venda de quotas" }),
    t("Elaboração do contrato de compra e venda de quotas", { feito: "2026-11-04", secao: "Aditivo ao contrato de compra e venda de quotas" }),
  ];
  const m = marcosDoProjeto(projeto("2026-10-27"), tarefas, HOJE);

  it("marcos", () => {
    expect(m.aberto_em).toBe("2026-10-27");
    expect(m.kickoff_em).toBe("2026-10-28");
    expect(m.cronograma_em).toBeNull(); // cronograma foi por e-mail, sem tarefa
    expect(m.primeira_entrega_em).toBe("2026-11-05");
    expect(m.encerrado).toBe(false);
    expect(m.ultima_movimentacao_em).toBe("2026-11-09");
  });

  it("esqueleto: holding e aditivo validados, alteração contratual não", () => {
    const porDoc = Object.fromEntries(m.documentos.map((d) => [d.documento, d.esqueleto_validado]));
    expect(porDoc).toEqual({ "Contrato social": true, "Alteração contratual": false, CCVQ: true });
  });
});

describe("IW · Reestruturação Societária", () => {
  const tarefas = [
    t("Agendar Kickoff", { feito: "2026-06-12" }),
    t("KickOff", { feito: "2026-06-18", prazo: "2026-06-17", secao: "Início" }),
    t("Analise dos documentos - cronograma", { feito: "2026-07-08", secao: "Início" }),
    t("Alinhamento e elaboração de esqueleto", { feito: "2026-07-16", secao: "Seção sem título" }),
    t("Validar Esqueleto", { feito: "2026-07-17", secao: "Documentos" }),
    t("Elaboração do Contrato Social ", { feito: "2026-07-20", secao: "Constituição" }),
    t("Revisão + Entrega do Contrato Social ", { feito: "2026-07-28", secao: "Constituição" }),
    t("Elaboração do CCVQ 1 ", { feito: "2026-07-31", secao: "CCVQ" }),
    t("Entrega do CCVQ", { feito: "2026-08-05", secao: "CCVQ" }),
    t("Elaboração Esqueleto AS", { feito: "2026-08-07", secao: "Acordo de Sócios" }),
    t("Validação do Esqueleto AS", { feito: "2026-08-07", secao: "Acordo de Sócios" }),
    t("Elaboração do AS", { feito: "2026-08-11", secao: "Acordo de Sócios" }),
    t("Revisão AS + Entrega", { feito: "2026-08-14", secao: "Acordo de Sócios" }),
    t("FUP Cliente", { feito: "2026-09-30", secao: "Acordo de Sócios" }),
    t("FUP Projeto", { feito: "2026-10-28", secao: "Acordo de Sócios" }),
    t("Fechamento do Projeto", { prazo: "2026-11-16", secao: "CCVQ" }),
  ];
  const m = marcosDoProjeto(projeto("2026-06-01"), tarefas, HOJE);

  it("marcos", () => {
    expect(m.kickoff_em).toBe("2026-06-17");
    expect(m.cronograma_em).toBe("2026-07-08");
    expect(m.primeira_entrega_em).toBe("2026-07-28");
    expect(m.fups).toBe(2);
    expect(m.ultimo_fup_em).toBe("2026-10-28");
    expect(m.encerrado).toBe(false);
  });

  it("validação sem documento no nome vai para o documento seguinte", () => {
    const porDoc = Object.fromEntries(m.documentos.map((d) => [d.documento, d.esqueleto_validado]));
    expect(porDoc).toEqual({ "Contrato social": true, CCVQ: false, "Acordo de sócios": true });
  });
});

describe("Êxito · documentos antes da regra do esqueleto", () => {
  const m = marcosDoProjeto(projeto("2026-05-26"), [
    t("Kickoff", { feito: "2026-06-03", prazo: "2026-05-26" }),
    t("Elaborar Acordo de Sócios", { feito: "2026-07-09", secao: "Acordo de Sócios" }),
    t("Elaborar Opção de Compra", { feito: "2026-08-19", secao: "Opção de Compra" }),
  ], HOJE);

  it("acordo de julho não é exigido; opção de agosto é", () => {
    const as = m.documentos.find((d) => d.documento === "Acordo de sócios")!;
    const op = m.documentos.find((d) => d.documento === "Opção de compra / vesting")!;
    expect(as.exigido).toBe(false);
    expect(op.exigido).toBe(true);
    expect(op.esqueleto_validado).toBe(false);
    expect(m.kickoff_em).toBe("2026-05-26");
  });
});

describe("tarefa cancelada não conta", () => {
  it("ignora [CANCELADO]", () => {
    const m = marcosDoProjeto(projeto("2026-10-01"), [t("[CANCELADO] Kickoff", { feito: "2026-10-02" })], HOJE);
    expect(m.kickoff_em).toBeNull();
  });
});

describe("status Concluído no Asana", () => {
  it("projeto com status complete conta como encerrado", () => {
    const p = { ...projeto("2026-01-10"), current_status_update: { status_type: "complete", created_at: "2026-03-20T15:00:00Z" } };
    const m = marcosDoProjeto(p, [t("Kickoff", { feito: "2026-01-12", prazo: "2026-01-12" })], HOJE);
    expect(m.encerrado).toBe(true);
    expect(m.encerrado_em).toBe("2026-03-20");
  });
});

describe("com quem está a bola", () => {
  const base = [
    t("Kickoff", { feito: "2026-05-26", prazo: "2026-05-26" }),
    t("Revisar ACS + Entrega", { feito: "2026-08-25" }),
    t("FUP projeto", { feito: "2026-08-31" }),
    t("FUP projeto", { feito: "2026-10-08" }),
  ];
  it("pela regra: última foi FUP → cliente, desde a entrega", () => {
    const m = marcosDoProjeto(projeto("2026-05-26"), base, HOJE);
    expect(m.com_quem).toBe("cliente");
    expect(m.origem_com_quem).toBe("regra");
    expect(m.aguardando_desde).toBe("2026-08-25");
    expect(m.fups_na_espera).toBe(2);
  });
  it("marcador aberto manda, e conta os dias de espera", () => {
    const m = marcosDoProjeto(projeto("2026-05-26"),
      [...base, t("Aguardando cliente · validação dos acordos", { inicio: "2026-08-25", prazo: "2026-11-17" })], HOJE);
    expect(m.com_quem).toBe("cliente");
    expect(m.origem_com_quem).toBe("marcador");
    expect(m.dias_espera_cliente).toBe(83);
  });
  it("tarefa do time vencida → WSA", () => {
    const m = marcosDoProjeto(projeto("2026-10-27"), [
      t("Kickoff", { feito: "2026-10-28", prazo: "2026-10-28" }),
      t("Reunião de alinhamento com cliente e entrega do documento", { feito: "2026-11-05" }),
      t("Ajuste no documento + envio ao cliente", { prazo: "2026-11-16" }),
    ], "2026-11-17");
    expect(m.com_quem).toBe("wsa");
  });
  it("última tarefa interna → WSA", () => {
    const m = marcosDoProjeto(projeto("2026-10-27"), [
      t("Kickoff", { feito: "2026-10-28", prazo: "2026-10-28" }),
      t("Elaboração da ACS", { feito: "2026-11-06" }),
    ], HOJE);
    expect(m.com_quem).toBe("wsa");
    expect(m.aguardando_desde).toBeNull();
  });
});

describe("esperas do cliente (S7)", () => {
  it("uma espera por tarefa Aguardando cliente: respondida tem fim, aberta não", () => {
    const m = marcosDoProjeto(projeto("2026-05-26"), [
      t("Kickoff", { feito: "2026-05-26", prazo: "2026-05-26" }),
      t("Aguardando cliente · retorno sobre a minuta", { inicio: "2026-06-01", feito: "2026-06-12" }),
      t("Aguardando cliente · assinatura", { inicio: "2026-09-03", prazo: "2026-11-24" }),
      t("FUP projeto", { feito: "2026-11-17" }),
    ], HOJE);
    expect(m.esperas).toHaveLength(2);
    expect(m.esperas[0]).toMatchObject({ inicio: "2026-06-01", fim: "2026-06-12" });
    expect(m.esperas[1]).toMatchObject({ inicio: "2026-09-03", fim: null });
    expect(m.com_quem).toBe("cliente");
    expect(m.aguardando_desde).toBe("2026-09-03");
  });
  it("Atividades Administrativas fica fora do painel", () => {
    expect(RE_FORA_DO_FLUXO.test("WSA - SOCIETÁRIO - Atividades Administrativas")).toBe(true);
    expect(RE_FORA_DO_FLUXO.test("Atividades Administrativas Societário")).toBe(true);
  });
});

describe("radar de projetos fora do time", () => {
  const ADV = new Set(["marianna", "sergio", "luiza-g"]);
  const tf = (name: string, quem?: string) => ({ name, assignee: quem ? { gid: quem } : null });
  it("J8 Imóveis: tarefas com Societário e documentos societários → fora do radar", () => {
    const r = classificarRadar([
      tf("E-mail Kickoff", "carol"), tf("Kickoff", "sergio"), tf("FUP documentos", "marianna"),
      tf("Elaboração do Contrato Social", "marianna"), tf("Revisão do Contrato Social", "sergio"),
      tf("Elaboração de Acordo de Sócios", "marianna"), tf("Revisão do Acordo de Sócios", "luiza-g"),
      tf("Elaboração do Contrato de Compra e Venda de Quotas", "sergio"),
    ], ADV);
    expect(r.fora).toBe(true);
    expect(r.tarefas_societario).toBe(7);
    expect(r.tarefas_documento).toBe(5);
  });
  it("projeto de Contratos com aditivo não acusa", () => {
    const r = classificarRadar([
      tf("REUNIÃO - J8 - Contrato PJ", "rafael"), tf("J8 - Contrato PJ - Elaboração", "rafael"),
      tf("Aditivo ao contrato de locação", "sabrina"), tf("FUP - J8 - Contrato PJ", "rafael"),
    ], ADV);
    expect(r.fora).toBe(false);
  });
});

describe("fluxo completo × sem kickoff", () => {
  it("projeto com tarefa de kickoff ainda aberta é fluxo completo, com prazo da reunião", () => {
    const m = marcosDoProjeto(projeto("2026-10-28"), [
      t("E-mail Kickoff", { feito: "2026-10-29" }),
      t("Kickoff + envio do resumo", { prazo: "2026-11-20" }),
    ], HOJE);
    expect(m.tipo_fluxo).toBe("completo");
    expect(m.kickoff_em).toBeNull();
    expect(m.kickoff_prazo).toBe("2026-11-20");
  });
  it("projeto sem nenhuma tarefa de kickoff é demanda sem kickoff", () => {
    const m = marcosDoProjeto(projeto("2026-09-01"), [
      t("Elaboração do distrato", { feito: "2026-09-02" }),
      t("Envio para assinatura", { feito: "2026-09-03" }),
    ], HOJE);
    expect(m.tipo_fluxo).toBe("sem_kickoff");
    expect(m.kickoff_previsto).toBe(false);
  });
});
