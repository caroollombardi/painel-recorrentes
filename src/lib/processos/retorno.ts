import { nomeLegivel } from "@/lib/nomes";
import type { Leitor } from "./tipos";

export const emLista = (n: string[]) => (n.length < 2 ? n.join("") : `${n.slice(0, -1).join(", ")} e ${n[n.length - 1]}`);
/** O banco guarda a hora de Londres: a data tem de ser a de Curitiba. */
export const diaLocal = (quando: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(quando));
/** Quem leu, na ordem em que leu; quem falta, em ordem alfabética. */
export function separarLeitores(gente: Leitor[]) {
  const lista = gente.map((g) => ({ ...g, nome: nomeLegivel(g.nome) })), por = (a: Leitor, b: Leitor) => a.nome.localeCompare(b.nome, "pt-BR");
  return { leram: lista.filter((g) => g.lido_em).sort((a, b) => a.lido_em!.localeCompare(b.lido_em!) || por(a, b)), faltam: lista.filter((g) => !g.lido_em).sort(por) };
}
