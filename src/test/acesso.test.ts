import { describe, expect, it } from "vitest";
import { emailValido, lerLinkDeSenha, linkDeSenha, textoDoErro } from "@/lib/acesso";
import { saudacao } from "@/lib/datas";

const PADRAO = "Não deu para entrar agora.";

describe("link de senha", () => {
  it("quem abre recebe a mesma chave e o mesmo e-mail", () => {
    const url = new URL(linkDeSenha("https://painel.exemplo", "a+b/c=", "ana.maria+teste@exemplo.com"));
    expect(url.pathname).toBe("/auth"); expect(url.search).toBe(""); // nada vai para o servidor
    expect(lerLinkDeSenha(url.hash)).toEqual({ chave: "a+b/c=", email: "ana.maria+teste@exemplo.com" });
  });
  it("não confunde um endereço comum com link de senha", () => {
    for (const e of ["", "#", "#mapa", "#email=a@b.co", "#senha=", "#access_token=a&type=recovery"]) expect(lerLinkDeSenha(e)).toBeNull();
  });
  it("só mostra na tela o que for mesmo um e-mail", () => {
    expect(lerLinkDeSenha("#senha=x&email=Clique em site.com")).toEqual({ chave: "x", email: "" });
  });
});

describe("avisos do login", () => {
  it("traduz os erros conhecidos", () => {
    expect(textoDoErro({ code: "invalid_credentials", message: "Invalid login credentials" }, PADRAO)).toMatch(/não conferem/);
    expect(textoDoErro({ code: "user_banned", message: "User is banned" }, PADRAO)).toMatch(/desativado/i);
    expect(textoDoErro({ status: 429, message: "x" }, PADRAO)).toMatch(/Muitas tentativas/);
    expect(textoDoErro({ name: "AuthRetryableFetchError", message: "Failed to fetch" }, PADRAO)).toMatch(/internet/);
  });
  it("nunca mostra o texto em inglês de um erro desconhecido", () => {
    expect(textoDoErro({ code: "unexpected_failure", message: "Database error querying schema" }, PADRAO)).toBe(PADRAO);
    expect(textoDoErro({}, PADRAO)).toBe(PADRAO);
  });
});

it("aceita e-mail com espaço sobrando e recusa o incompleto", () => {
  expect(emailValido(" pessoa@exemplo.com ")).toBe(true);
  for (const e of ["", "pessoa", "pessoa@", "pessoa@exemplo"]) expect(emailValido(e)).toBe(false);
});

it("saudação pela hora", () => {
  expect([0, 11, 12, 17, 18, 23].map((h) => saudacao(h))).toEqual(["Bom dia", "Bom dia", "Boa tarde", "Boa tarde", "Boa noite", "Boa noite"]);
});
