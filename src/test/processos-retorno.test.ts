import { describe, expect, it } from "vitest";
import { nomeDoEmail, nomeLegivel } from "@/lib/nomes";
import { dataBR, diaLocal } from "@/lib/datas";
import { emLista, separarLeitores } from "@/lib/processos/retorno";

describe("leitura e sugestões", () => {
  it("mostra o nome de um jeito legível, mesmo quando o cadastro só tem o começo do e-mail", () => {
    expect(nomeDoEmail("carolina.l@exemplo.com")).toBe("Carolina L.");
    expect(nomeLegivel("carolina.l")).toBe("Carolina L.");
    expect(nomeLegivel(" Ana da Silva ")).toBe("Ana da Silva");
  });
  it("usa a data de Curitiba: depois das 21h, em Londres já é o dia seguinte", () => {
    expect(diaLocal("2026-12-26T01:30:00+00:00")).toBe("25/12/2026");
    expect(diaLocal("2026-12-26T03:00:00+00:00")).toBe("26/12/2026");
    expect(dataBR("2026-12-26T00:07:00+00:00")).toBe("25/12/2026");
    expect([dataBR("2026-12-26"), dataBR(null)]).toEqual(["26/12/2026", ""]);
  });
  it("separa quem leu, na ordem da leitura, de quem falta, em ordem alfabética", () => {
    const g = (nome: string, lido_em: string | null) => ({ nome, eu: false, lido_em });
    const { leram, faltam } = separarLeitores([g("Zeca Lima", null), g("bia.r", "2026-12-25T15:00:00Z"), g("Ana Sá", "2026-12-25T10:00:00Z"), g("Érica Dias", null)]);
    expect(leram.map((x) => x.nome)).toEqual(["Ana Sá", "Bia R."]);
    expect(faltam.map((x) => x.nome)).toEqual(["Érica Dias", "Zeca Lima"]);
  });
  it("escreve listas em português", () => {
    expect([emLista([]), emLista(["Ana"]), emLista(["Ana", "Bia"]), emLista(["Ana", "Bia", "Caio"])]).toEqual(["", "Ana", "Ana e Bia", "Ana, Bia e Caio"]);
  });
});
