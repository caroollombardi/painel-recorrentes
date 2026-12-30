import { describe, expect, it } from "vitest";
import type { ProjetoCarteira } from "@/hooks/use-carteira-data";
import { proximosPrazos, RECORTE, resumirCarteira } from "@/lib/carteira-resumo";
import { diaDaSemana } from "@/lib/datas";
import { emLista, ha, ultimaLeitura } from "@/lib/inicio";
import { linhaDoTempo } from "@/lib/linha-do-tempo";
import { nomeCurto } from "@/lib/nomes";
import { mesParaMedir, prazoContratos, semanaPassada } from "@/lib/processos/medidas";

const p = (x: Partial<ProjetoCarteira>) => ({ cliente: "A", continuo: false, situacao: "em_dia", dono: "Ana", dono_saiu: false, pendentes: 1, com_quem: "Ana", com_quem_saiu: false, proxima_data: null, ...x }) as ProjetoCarteira;
const agora = Date.parse("2026-12-26T20:00:00Z");

describe("de quando são os números", () => {
  it("fala o tempo como se fala", () => {
    expect(ha("2026-12-26T19:48:00Z", agora)).toBe("há 12 min");
    expect(ha("2026-12-26T06:00:00Z", agora)).toBe("há 14h");
    expect(ha("2026-12-25T19:00:00Z", agora)).toBe("há 1 dia");
    expect(ha("2026-12-22T19:00:00Z", agora)).toBe("há 4 dias");
    expect(ha("2026-12-26T20:01:00Z", agora)).toBe("há 0 min"); // relógio do aparelho atrasado
  });
  it("vale a leitura mais antiga da manhã", () => {
    expect(ultimaLeitura([["Clientes recorrentes", "2026-12-26T10:00:00Z"], ["Projetos", "2026-12-26T09:20:00Z"], ["Registros na junta", "2026-12-26T11:00:00Z"]], agora)).toBe("Atualizado há 10h");
  });
  it("diz pelo nome a parte que ficou para trás", () => {
    expect(ultimaLeitura([["Clientes recorrentes", "2026-12-26T10:00:00Z"], ["Prospecção", "2026-12-22T10:00:00Z"]], agora)).toBe("Atualizado há 10h. Prospecção, há 4 dias");
  });
  it("ignora o que não foi lido, e avisa quando nada foi", () => {
    expect(ultimaLeitura([["Clientes recorrentes", "2026-12-26T18:00:00Z"], ["Projetos", null]], agora)).toBe("Atualizado há 2h");
    expect(ultimaLeitura([["Clientes recorrentes", null], ["Projetos", undefined]], agora)).toBe("Sem dados do Asana para mostrar agora");
  });
});

describe("o que pede atenção", () => {
  it("separa o atraso em que ninguém do time está com a tarefa", () => {
    expect(RECORTE.atrasadoSemNinguem(p({ situacao: "atrasado", com_quem_saiu: true }))).toBe(true);
    expect(RECORTE.atrasadoSemNinguem(p({ situacao: "atrasado", com_quem: null }))).toBe(true);
    expect(RECORTE.atrasadoSemNinguem(p({ situacao: "atrasado", dono: null }))).toBe(false); // sem dono, mas a Ana está com a tarefa
    expect(RECORTE.atrasadoSemNinguem(p({ com_quem: null }))).toBe(false); // não está atrasado
  });
  it("sem dono só preocupa mais quando também não há ninguém na tarefa", () => {
    expect(RECORTE.semDonoNemNinguem(p({ dono: null }))).toBe(false);
    expect(RECORTE.semDonoNemNinguem(p({ dono: null, pendentes: 0, com_quem: null }))).toBe(true);
    expect(RECORTE.semDonoNemNinguem(p({ dono_saiu: true, com_quem_saiu: true }))).toBe(true);
    expect(RECORTE.semDonoNemNinguem(p({ pendentes: 0, com_quem: null }))).toBe(false); // tem dono
  });
  it("o resumo não conta os contínuos", () => {
    const r = resumirCarteira([p({ situacao: "atrasado" }), p({ situacao: "sem_data", dono: null }), p({ situacao: "atrasado", continuo: true })]);
    expect(r).toEqual({ total: 2, clientes: 1, atrasados: 1, semDono: 1, parados: 1 });
  });
  it("lista os primeiros e diz quantos faltam", () => {
    expect(emLista(["A", "B", "C", "D", "E"])).toBe("A, B, C e mais 2");
    expect(emLista(["A", "B", "C"])).toBe("A, B e C");
    expect(emLista(["A"])).toBe("A");
    expect(emLista([])).toBe("");
  });
});

describe("próximos prazos", () => {
  const d = (proxima_data: string | null, com_quem: string | null = "Ana", com_quem_saiu = false) => p({ proxima_data, com_quem, com_quem_saiu });
  it("conta por dia, de hoje em diante, sem os vencidos nem os distantes", () => {
    const r = proximosPrazos([d("2026-12-28"), d("2026-12-26"), d("2026-12-28"), d("2026-12-23"), d("2027-02-11"), d(null)], "2026-12-26");
    expect(r.map((x) => [x.dia, x.n])).toEqual([["2026-12-26", 1], ["2026-12-28", 2]]);
  });
  it("diz quem está com mais, sem apontar quem já saiu", () => {
    const [r] = proximosPrazos([d("2027-01-08", "Bia"), d("2027-01-08", "Bia"), d("2027-01-08", "Ana"), ...[1, 2, 3].map(() => d("2027-01-08", "Ex", true))], "2026-12-26");
    expect(r).toEqual({ dia: "2027-01-08", n: 6, quem: "Bia", dele: 2 });
    expect(proximosPrazos([d("2027-01-08", null)], "2026-12-26")[0]).toMatchObject({ n: 1, quem: null, dele: 0 });
  });
  it("mostra o dia da semana", () => {
    expect(diaDaSemana("2026-12-28", "2026-12-26")).toBe("seg 28/12");
    expect(diaDaSemana("2027-01-08", "2026-12-26")).toBe("sex 08/01");
    expect(diaDaSemana("2026-12-26", "2026-12-26")).toBe("hoje");
  });
  it("encurta o nome sem cortar a preposição", () => {
    expect(nomeCurto("Ana Beatriz Moraes Lima")).toBe("Ana Beatriz");
    expect(nomeCurto("Ana da Silva Prado")).toBe("Ana da Silva");
    expect(nomeCurto("Bia")).toBe("Bia");
  });
});

describe("comparações", () => {
  const dia = (x: string) => ({ dia: x }), hoje = new Date("2026-12-26T09:00:00-03:00");
  it("com histórico curto, compara com o dia mais antigo que houver", () => {
    expect(semanaPassada([dia("2026-12-23"), dia("2026-12-24"), dia("2026-12-25"), dia("2026-12-26")], hoje)).toEqual({ dia: "2026-12-23", dias: 3 });
    expect(semanaPassada([dia("2026-12-25"), dia("2026-12-26")], hoje)).toBeNull(); // um dia só não diz nada
  });
  it("o prazo de Contratos diz de que mês é", () => {
    const m = (mes: string, pct: number, entregas: number) => ({ mes, c1_pct_no_prazo: pct, entregas });
    expect(prazoContratos([m("2027-01-01", 100, 2), m("2026-12-01", 83, 120), m("2026-11-01", 75, 109)])).toMatchObject({ mes: "2026-12", valor: "83%", antes: "nov: 75%" });
  });
  it("mês sem leitura vira falha na linha, e não zero", () => {
    const s = (month: number, total_horas: number) => ({ month, year: 2026, total_horas, total_valor: total_horas * 500, client_data: total_horas ? [{}, {}] : [] }) as never;
    expect(linhaDoTempo([s(11, 534.4), s(10, 0), s(9, 441)])).toEqual([
      { mes: "set/26", ano: 2026, m: 9, horas: 441, valor: 220500, clientes: 2 },
      { mes: "out/26", ano: 2026, m: 10, horas: null, valor: null, clientes: null },
      { mes: "nov/26", ano: 2026, m: 11, horas: 534, valor: 267200, clientes: 2 },
    ]);
  });
});

it("virada do mês: os indicadores abrem no último mês com entregas para medir", () => {
  const dez = { mes: "2026-12-01", entregas: 59 }, nov = { mes: "2026-11-01", entregas: 70 };
  expect(mesParaMedir([nov, dez], "2026-12-01")).toBe("2026-12-01");
  expect(mesParaMedir([dez, nov], "2027-01-01")).toBe("2026-12-01"); // janeiro sem nenhuma
  expect(mesParaMedir([nov, dez, { mes: "2027-01-01", entregas: 9 }], "2027-01-01")).toBe("2026-12-01");
  expect(mesParaMedir([nov, dez, { mes: "2027-01-01", entregas: 10 }], "2027-01-01")).toBe("2027-01-01");
  expect(mesParaMedir([], "2027-01-01")).toBe("2027-01-01"); // ainda lendo
});
