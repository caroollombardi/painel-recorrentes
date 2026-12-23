import { expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { passoCurto } from "@/pages/CarteiraDashboard";
import { resumirMudancas, type ProjetoCarteira } from "@/hooks/use-carteira-data";

const p = (gid: string, x = {}) => ({ projeto_gid: gid, situacao: "em_dia", proxima: "Minuta", pendentes: 1, ...x }) as ProjetoCarteira;

it("diz o que a atualização mudou", () => {
  expect(resumirMudancas([], [p("1")])).toBe("Atualizado: 1 projeto em aberto, contando os contínuos.");
  expect(resumirMudancas([p("1")], [p("1")])).toContain("Nada mudou");
  expect(resumirMudancas([p("1"), p("2")], [p("1", { situacao: "atrasado" }), p("3")])).toContain("1 projeto novo, 1 encerrado, 1 projeto com mudança");
});

it("não repete cliente e projeto no próximo passo", () => {
  expect(passoCurto("FUP - ACME - Contrato X", "ACME", "Contrato X")).toBe("FUP");
  expect(passoCurto("ACME - Contrato X - Revisão", "ACME (GRUPO)", "Contrato X")).toBe("Revisão");
  expect(passoCurto("FUP com Ana", "ACME", "Contrato X")).toBe("FUP com Ana");
  expect(passoCurto("Contrato X", "ACME", "Contrato X")).toBe("Contrato X");
});
