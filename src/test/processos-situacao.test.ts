import { describe, expect, it } from "vitest";
import type { ProcessoLista } from "@/lib/processos/dados";
import { prazoContratos, semanaPassada } from "@/lib/processos/medidas";
import { nomeDeArquivo, semSinais } from "@/lib/processos/pdf";
import { concentracao, deQuem, emAberto, emQuePe, emTexto, etapasSemProcesso, porProcesso, porQuem, pronto } from "@/lib/processos/situacao";
import type { Decisao, Macro } from "@/lib/processos/tipos";

const d = (x: Partial<Decisao>): Decisao => ({ id: Math.random().toString(), processo_id: "a", pergunta: "Pode?", contexto: null, opcoes: [], quem: "Sócio", prazo: null, status: "aberta", resposta: null, decidido_por: null, respondido_em: null, ...x });
const p = (x: Partial<ProcessoLista>) => ({ id: "a", codigo: "A-1", nome: "Processo A", arquivado_em: null, demonstrativo: false, responsavel_id: "r", decisoes: [], macroprocesso_id: null, aberta: { id: "v", processo_id: "a", numero: 1, status: "rascunho", atualizado_em: "" }, ...x }) as ProcessoLista;
const publicado = { id: "v", processo_id: "a", numero: 1, status: "publicado" as const, atualizado_em: "" };

describe("o que quem decide quer saber dos processos", () => {
  it("só está pronto para aprovar o que tem responsável e nenhuma pergunta em aberto", () => {
    expect(pronto(p({}))).toBe(true);
    expect(pronto(p({ responsavel_id: null }))).toBe(false);
    expect(pronto(p({ decisoes: [d({})] }))).toBe(false);
    expect(pronto(p({ decisoes: [d({ status: "decidida" })] }))).toBe(true);
    expect(pronto(p({ vigente: publicado }))).toBe(false);
    expect(emAberto(p({ decisoes: [d({}), d({ status: "aplicada" })] }))).toBe(1);
  });
  it("diz em uma frase em que pé está, sem contar o exemplo nem o arquivado", () => {
    expect(emQuePe([])).toBe("Ainda não há processos escritos.");
    expect(emQuePe([p({}), p({ responsavel_id: null }), p({ demonstrativo: true }), p({ arquivado_em: "2026-01-01" })])).toBe("2 processos escritos, nenhum publicado. 1 está pronto para aprovar.");
    expect(emQuePe([p({}), p({}), p({ vigente: publicado, aberta: undefined })])).toBe("3 processos escritos, 1 publicado. 2 estão prontos para aprovar.");
    expect(emQuePe([p({ vigente: publicado, aberta: undefined }), p({ vigente: publicado, aberta: undefined })])).toBe("2 processos escritos, todos publicados.");
  });
  it("junta as decisões por quem decide, com o prazo mais próximo", () => {
    expect(porQuem([d({ quem: "Pessoas" }), d({}), d({ prazo: "2027-01-19" }), d({ prazo: "2027-01-11" }), d({ status: "decidida" })])).toEqual([{ quem: "Sócio", n: 3, ate: "2027-01-11" }, { quem: "Pessoas", n: 1, ate: null }]);
    expect([deQuem("Sócio"), deQuem("Pessoas e Cultura")]).toEqual(["de um sócio", "de Pessoas e Cultura"]);
  });
  it("mostra de quem o escritório mais depende, só quando a parte é grande", () => {
    expect(concentracao([{ quem: "Outros", passos: 5, processos: 1 }, { quem: "Projetos", passos: 15, processos: 4 }])).toMatchObject({ quem: "Projetos", pct: 75, total: 20 });
    expect(concentracao(Array.from({ length: 6 }, (_, i) => ({ quem: `${i}`, passos: 2, processos: 1 })))).toBeNull();
    expect(concentracao([])).toBeNull();
  });
  it("aponta as etapas do cliente sem processo, e só elas", () => {
    const m = (id: string, tipo: Macro["tipo"], ativo = true) => ({ id, nome: id, tipo, descricao: null, ordem: 1, ativo }) as Macro;
    expect(etapasSemProcesso([m("entrega", "finalistico"), m("execucao", "finalistico"), m("riscos", "estrategico"), m("velha", "finalistico", false)], [p({ macroprocesso_id: "execucao" }), p({ macroprocesso_id: "entrega", demonstrativo: true })]).map((x) => x.id)).toEqual(["entrega"]);
  });
  it("copia as perguntas em texto, numeradas de ponta a ponta", () => {
    const gs = porProcesso([d({ prazo: "2027-01-11", contexto: "Hoje não.", opcoes: ["Sim", "Não"] }), d({ processo_id: "b", pergunta: "Quando?" }), d({ processo_id: "sumiu" })], [p({}), p({ id: "b", nome: "Processo B" })]);
    expect(emTexto(gs, (x) => x)).toBe("Processo A\n\n1. Pode? (até 2027-01-11)\nHoje não.\nOpções: Sim / Não\n\n\nProcesso B\n\n2. Quando?");
  });
});

describe("números do Asana ligados aos processos", () => {
  const mes = (m: string, entregas: number, pct: number | null) => ({ mes: m, entregas, c1_pct_no_prazo: pct });
  it("mede Contratos pelo mês mais recente que já tem entregas suficientes", () => {
    expect(prazoContratos([mes("2026-11-01", 109, 82.4), mes("2026-12-01", 120, 83.3)])).toMatchObject({ valor: "83%", antes: "nov: 82%", texto: "das entregas de Contratos em até 5 dias úteis, em dez/26" });
    expect(prazoContratos([mes("2027-01-01", 2, 100), mes("2026-12-01", 120, 83.3)])).toMatchObject({ valor: "83%", antes: undefined });
    expect(prazoContratos([])).toMatchObject({ valor: null, texto: "das entregas de Contratos em até 5 dias úteis" });
  });
  it("compara com uma semana atrás, e não com um dia velho demais", () => {
    const hoje = new Date("2026-12-26T09:00:00-03:00"), dia = (x: string) => ({ dia: x });
    expect(semanaPassada([dia("2026-12-25"), dia("2026-12-19"), dia("2026-12-12")], hoje)).toEqual({ dia: "2026-12-19", dias: 7 });
    expect(semanaPassada([dia("2026-12-25"), dia("2026-12-16")], hoje)).toEqual({ dia: "2026-12-16", dias: 10 });
    expect(semanaPassada([dia("2026-12-25"), dia("2026-11-01")], hoje)).toBeNull();
  });
});

describe("PDF", () => {
  it("troca os sinais que a letra não tem e mantém a acentuação", () => {
    expect(semSinais("Ação → “não” ⇔ [●] ≥ 3 ✅")).toBe("Ação > “não” - [•] a partir de 3 ");
    expect(nomeDeArquivo("GPP-005 CAP: o que fazer / quando?")).toBe("GPP-005 CAP o que fazer quando");
    expect(nomeDeArquivo("PES-003 1:1, feedback")).toBe("PES-003 1-1, feedback");
  });
});
