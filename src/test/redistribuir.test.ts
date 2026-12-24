import { describe, expect, it } from "vitest";
import { paraRedistribuir, pessoasDaCarteira } from "@/lib/redistribuir";
import { ultimoAvanco } from "../../api/_lib/carteira-core";
import type { ProjetoCarteira } from "@/hooks/use-carteira-data";

const p = (projeto_gid: string, cliente: string, dono: string | null, com_quem: string | null, saiu: { d?: boolean; q?: boolean } = {}) =>
  ({ projeto_gid, cliente, demanda: projeto_gid, dono, com_quem, dono_saiu: !!saiu.d, com_quem_saiu: !!saiu.q }) as ProjetoCarteira;

const carteira = [
  p("1", "ACME", "Saiu", "Ana", { d: true }), p("2", "ACME", "Bia", "Bia"), p("3", "ACME", "Bia", "Saiu", { q: true }),
  p("4", "ZETA", "Saiu", "Saiu", { d: true, q: true }), p("5", "ZETA", null, null),
];

describe("redistribuição", () => {
  it("lista o que está com quem saiu e sugere quem já cuida do cliente", () => {
    const r = paraRedistribuir(carteira);
    expect(r.map((x) => [x.projeto.projeto_gid, x.papeis, x.sugestao])).toEqual([
      ["1", ["dono"], { nome: "Bia", projetos: 2 }], ["3", ["próximo passo"], { nome: "Bia", projetos: 2 }], ["4", ["dono", "próximo passo"], null],
    ]);
  });
  it("com uma pessoa escolhida, nunca sugere ela mesma", () => {
    const r = paraRedistribuir(carteira, "Bia");
    expect(r.map((x) => x.projeto.projeto_gid)).toEqual(["2", "3"]);
    expect(r.every((x) => x.sugestao?.nome === "Ana")).toBe(true);
  });
  it("conta o projeto uma vez quando a pessoa é dona e tem o próximo passo", () => {
    expect(pessoasDaCarteira(carteira)[0]).toEqual(["Saiu", 3]);
    expect(pessoasDaCarteira(carteira)).toContainEqual(["Bia", 2]);
  });
});

describe("último avanço", () => {
  it("pega a conclusão mais recente, no dia de Brasília", () => {
    expect(ultimoAvanco([{ completed: true, completed_at: "2026-11-01T12:00:00Z" }, { completed: true, completed_at: "2026-12-10T01:00:00Z" }, { completed: false }])).toBe("2026-12-09");
    expect(ultimoAvanco([{ completed: false }])).toBeNull();
  });
});
