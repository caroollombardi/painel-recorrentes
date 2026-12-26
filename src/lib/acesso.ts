import { z } from "zod";

/** Senhas antigas, mais curtas, continuam entrando: a regra vale para as novas. */
export const SENHA_MINIMA = 8;

export const emailValido = (email: string) => z.string().trim().email().safeParse(email).success;

/**
 * Link de uso único para a pessoa criar a própria senha. A chave vai depois do "#": essa parte do endereço
 * não é enviada a nenhum servidor nem fica em registro de acesso. O e-mail vai junto só para a tela dizer de quem é.
 */
export const linkDeSenha = (origem: string, chave: string, email: string) => `${origem}/auth#senha=${encodeURIComponent(chave)}&email=${encodeURIComponent(email)}`;
export function lerLinkDeSenha(endereco: string): { chave: string; email: string } | null {
  const p = new URLSearchParams(endereco.replace(/^#/, ""));
  const chave = p.get("senha"), email = p.get("email") ?? "";
  return chave ? { chave, email: emailValido(email) ? email : "" } : null;
}

type ErroDeAcesso = { message?: string; code?: string; status?: number; name?: string };
// Uma linha cada: o botão não sai do lugar quando o aviso aparece
const TEXTOS: Record<string, string> = {
  invalid_credentials: "E-mail ou senha não conferem. Confira e tente de novo.",
  email_not_confirmed: "E-mail ainda não confirmado. Fale com a gestora de projetos.",
  user_banned: "Acesso desativado. Fale com a gestora de projetos.",
  over_request_rate_limit: "Muitas tentativas. Espere uns minutos e tente de novo.",
  otp_expired: "Este link venceu ou já foi usado. Peça outro.",
  same_password: "Esta já é a sua senha. Escolha outra.",
  weak_password: "Senha fraca. Use uma mais longa, com letras e números.",
};
/** Erros do Supabase em português. Sem isto, a tela mostrava o texto em inglês. */
export function textoDoErro(e: ErroDeAcesso, padrao: string): string {
  if (e.code && TEXTOS[e.code]) return TEXTOS[e.code];
  if (e.name === "AuthRetryableFetchError" || /fetch|network/i.test(e.message ?? "")) return "Sem conexão. Confira a internet e tente de novo.";
  return e.status === 429 ? TEXTOS.over_request_rate_limit : padrao;
}
