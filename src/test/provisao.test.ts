import { describe, expect, it } from "vitest";
import {
  calcularRecorrentes, clientesDoProjeto, contratoNoMes, mesAnterior, norm, ultimoDia,
  type ClienteCadastro, type Pessoa,
} from "../../api/_lib/recorrentes-core";
import { mesDosDados } from "@/lib/month-progress";

const ana: Pessoa = { nome: "Ana Lima", apelidos: ["Aninha"], equipe_taxas: [
  { valor_hora: "400", vigencia_inicio: "2025-01-01", vigencia_fim: "2026-12-14" }, { valor_hora: "500", vigencia_inicio: "2026-12-15", vigencia_fim: null }] };
const cliente = (nome: string, ativo = true): ClienteCadastro => ({ nome, ativo, apelidos: [], cliente_contratos: [
  { valor_mensal: "1000", valor_credito: "2000", vigencia_inicio: "2025-01-01", vigencia_fim: null }] });
const feita = (taskId: string, pessoa: string, minutos: number, dia: string, c = "ACME") =>
  ({ taskId, taskName: taskId, cliente: c, pessoa, minutos, concluidaEm: `${dia}T15:00:00Z` });
const calc = (x: Partial<Parameters<typeof calcularRecorrentes>[0]>) =>
  calcularRecorrentes({ mes: "2026-12", hoje: "2026-12-23", clientes: [cliente("ACME"), cliente("BETA")], equipe: [ana], feitas: [], previstas: [], ...x });

describe("cálculo dos recorrentes", () => {
  it("usa o valor-hora do cadastro que valia na data da tarefa", () => {
    const d = calc({ feitas: [feita("1", "Ana Lima", 60, "2026-12-10"), feita("2", "ANINHA", 60, "2026-12-20")] });
    expect(d.clients[0]).toMatchObject({ project: "ACME", horasMensal: 2, valorMensal: 900 });
    expect(d.clients[0].creditUsage).toMatchObject({ valorPago: 1000, valorCredito: 2000, percentualUsado: 45 });
    expect(d.semValor).toEqual([]);
  });
  it("avisa quem não tem valor-hora em vez de adivinhar pelo primeiro nome", () => {
    const d = calc({ feitas: [feita("1", "Ana Paula", 90, "2026-12-10")] });
    expect(d.totalValor).toBe(0);
    expect(d.semValor).toEqual([{ nome: "Ana Paula", horas: 1.5 }]);
  });
  it("não conta duas vezes a tarefa que está em dois projetos do cliente", () => {
    expect(calc({ feitas: [feita("1", "Ana Lima", 60, "2026-12-20"), feita("1", "Ana Lima", 60, "2026-12-20")] }).totalHoras).toBe(1);
  });
  it("previsto: sem responsável vale a média do cliente, e sem estimativa só é contado", () => {
    const p = (taskId: string, pessoa: string, minutos: number | null) => ({ taskId, taskName: taskId, cliente: "ACME", pessoa, minutos, prazo: "2026-12-28" });
    const d = calc({ feitas: [feita("1", "Ana Lima", 60, "2026-12-10")], previstas: [p("2", "Ana Lima", 120), p("3", "", 60), p("4", "Ana Lima", null)] });
    expect(d.clients[0]).toMatchObject({ horasProvisionadas: 3, valorProvisionado: 1400, tarefasSemEstimativa: 1 });
  });
  it("cliente sem movimento continua na lista", () => expect(calc({}).clients).toHaveLength(2));
  it("mês encerrado aparece inteiro", () =>
    expect(calc({ mes: "2026-11" }).monthProgress).toEqual({ currentDay: 30, totalDays: 30, percentElapsed: 100, daysRemaining: 0 }));
});

describe("regras de mês, contrato e nome", () => {
  it("contrato vale pela data; quem saiu no meio do mês ainda conta nele", () => {
    const c = cliente("X"); c.cliente_contratos = [{ valor_mensal: 1, valor_credito: 2, vigencia_inicio: "2026-01-01", vigencia_fim: "2026-11-15" }, { valor_mensal: 9, valor_credito: 18, vigencia_inicio: "2027-02-01", vigencia_fim: null }];
    expect(contratoNoMes(c, "2026-11", "2026-11-30")?.valor_mensal).toBe(1);
    expect(contratoNoMes(c, "2026-12", "2026-12-23")).toBeNull();
    expect(mesAnterior("2027-01")).toBe("2026-12"); expect(ultimoDia("2028-02")).toBe("2028-02-29");
  });
  it("liga o projeto ao cliente por palavra inteira, com preferência pelo nome igual", () => {
    const l = ["ME2", "MEETROX", "SUPLOS", "TASK TI"].map((nome) => ({ nome, chaves: [norm(nome)] }));
    expect(clientesDoProjeto("ME2 - Contrato", l)).toEqual(["ME2"]);
    expect(clientesDoProjeto("Suplos (ALMOX) - NDA", l)).toEqual(["SUPLOS"]);
    expect(clientesDoProjeto("TASK - 12x36", l)).toEqual(["TASK TI"]);
    expect(clientesDoProjeto("ME - Outro", l)).toEqual([]);
  });
  it("na virada, a tela segue o mês dos dados", () => {
    const v = mesDosDados("2026-12", null, new Date("2027-01-01T12:00:00Z"));
    expect(v).toMatchObject({ indice: 11, ano: 2026, corrente: false }); expect(v.progresso.percentElapsed).toBe(100);
    expect(mesDosDados(undefined, new Date("2026-12-31T23:00:00Z"), new Date("2027-01-01T12:00:00Z")).chave).toBe("2026-12");
  });
});
