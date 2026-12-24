import type { ProjetoCarteira } from "@/hooks/use-carteira-data";

export interface ItemRedistribuir {
  projeto: ProjetoCarteira;
  /** O que essa pessoa ainda segura no projeto. */
  papeis: ("dono" | "próximo passo")[];
  /** Quem já cuida de mais projetos do mesmo cliente. Nulo quando ninguém mais atua nele. */
  sugestao: { nome: string; projetos: number } | null;
}

/** Pessoas com projeto na mão, da que tem mais para a que tem menos. */
export function pessoasDaCarteira(projetos: ProjetoCarteira[]): [string, number][] {
  const m = new Map<string, number>();
  for (const p of projetos) for (const n of new Set([p.dono, p.com_quem])) if (n) m.set(n, (m.get(n) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"));
}

/** Projetos que precisam trocar de mãos: de quem já saiu ou, com `de`, de uma pessoa escolhida. */
export function paraRedistribuir(projetos: ProjetoCarteira[], de = ""): ItemRedistribuir[] {
  const fica = (nome: string | null, saiu: boolean) => !!nome && !saiu && nome !== de;
  // Dono do projeto pesa mais do que estar com a próxima tarefa
  const porCliente = new Map<string, Map<string, { peso: number; projetos: number }>>();
  for (const p of projetos) {
    if (!porCliente.has(p.cliente)) porCliente.set(p.cliente, new Map());
    const m = porCliente.get(p.cliente)!;
    const somar = (nome: string, peso: number, novo: boolean) => {
      const x = m.get(nome) ?? { peso: 0, projetos: 0 };
      m.set(nome, { peso: x.peso + peso, projetos: x.projetos + (novo ? 1 : 0) });
    };
    if (fica(p.dono, p.dono_saiu)) somar(p.dono!, 2, true);
    if (fica(p.com_quem, p.com_quem_saiu)) somar(p.com_quem!, 1, p.com_quem !== p.dono);
  }
  const sai = (nome: string | null, saiu: boolean) => (de ? nome === de : !!nome && saiu);
  return projetos.flatMap((p) => {
    const papeis: ItemRedistribuir["papeis"] = [];
    if (sai(p.dono, p.dono_saiu)) papeis.push("dono");
    if (sai(p.com_quem, p.com_quem_saiu)) papeis.push("próximo passo");
    if (!papeis.length) return [];
    const [melhor] = [...porCliente.get(p.cliente)!.entries()].sort((a, b) => b[1].peso - a[1].peso || a[0].localeCompare(b[0], "pt-BR"));
    return [{ projeto: p, papeis, sugestao: melhor ? { nome: melhor[0], projetos: melhor[1].projetos } : null }];
  }).sort((a, b) => a.projeto.cliente.localeCompare(b.projeto.cliente, "pt-BR") || a.projeto.demanda.localeCompare(b.projeto.demanda, "pt-BR"));
}
