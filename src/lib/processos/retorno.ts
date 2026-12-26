import { nomeLegivel } from "@/lib/nomes";
import type { Leitor } from "./tipos";

export const emLista = (n: string[]) => (n.length < 2 ? n.join("") : `${n.slice(0, -1).join(", ")} e ${n[n.length - 1]}`);
/** Quem leu, na ordem em que leu; quem falta, em ordem alfabética. */
export function separarLeitores(gente: Leitor[]) {
  const lista = gente.map((g) => ({ ...g, nome: nomeLegivel(g.nome) })), por = (a: Leitor, b: Leitor) => a.nome.localeCompare(b.nome, "pt-BR");
  return { leram: lista.filter((g) => g.lido_em).sort((a, b) => a.lido_em!.localeCompare(b.lido_em!) || por(a, b)), faltam: lista.filter((g) => !g.lido_em).sort(por) };
}
