import { describe, expect, it } from "vitest";
import { validarMensagens } from "../../api/assistente";
import { dadosParaIA } from "@/lib/assistente-dados";
import type { ProjetoCarteira } from "@/hooks/use-carteira-data";
import type { DashboardData } from "@/lib/data-parser";

describe("assistente com IA", () => {
  it("começa a conversa pela pergunta e recusa conversa vazia", () => {
    expect(validarMensagens([{ role: "assistant", content: "Oi" }, { role: "user", content: "Quantos?" }])).toEqual([{ role: "user", content: "Quantos?" }]);
    expect(validarMensagens([{ role: "assistant", content: "Oi" }])).toBeNull();
    expect(validarMensagens([{ role: "system", content: "x" }])).toBeNull();
    expect(validarMensagens("x")).toBeNull();
  });
  it("resume clientes e projetos em uma linha cada", () => {
    const t = dadosParaIA({
      recorrentes: { clients: [{ project: "ACME", horasMensal: 10, valorMensal: 5000, creditUsage: { valorPago: 2000, valorCredito: 4000, percentualUsado: 125 }, lawyers: [{ name: "Ana", hours: 10 }] }] } as unknown as DashboardData,
      recorrentesEm: null, prospeccao: null, registrosParados: 25,
      projetos: [{ cliente: "ACME", demanda: "Contrato | X", situacao: "atrasado", dono: "Bia", dono_saiu: true, pendentes: 2, sincronizado_em: "2026-12-23T12:00:00Z" } as ProjetoCarteira],
    });
    expect(t).toContain("ACME|2000|4000|5000|125|10|-|-|Ana: 10h");
    expect(t).toContain("ACME|Contrato   X|-|-|não|atrasado|Bia (saiu)");
    expect(t).toContain("mais de 30 dias: 25");
  });
});
