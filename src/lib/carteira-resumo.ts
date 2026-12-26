import type { ProjetoCarteira } from "@/hooks/use-carteira-data";

type Projeto = Pick<ProjetoCarteira, "continuo" | "cliente" | "situacao" | "dono" | "dono_saiu">;
/** Sem responsável no Asana, ou com quem já saiu do escritório. */
export const semDono = (p: Pick<ProjetoCarteira, "dono" | "dono_saiu">) => !p.dono || p.dono_saiu;
/** Ninguém do time está com o próximo passo: não há tarefa, ela não tem responsável ou está com quem saiu. */
export const semNinguem = (p: Pick<ProjetoCarteira, "pendentes" | "com_quem" | "com_quem_saiu">) => !p.pendentes || !p.com_quem || p.com_quem_saiu;

/** Os mesmos números no início do painel, na Carteira e em Processos: só projetos pontuais. */
export function resumirCarteira(projetos: Projeto[]) {
  const p = projetos.filter((x) => !x.continuo), n = (f: (x: Projeto) => boolean) => p.filter(f).length;
  return {
    total: p.length,
    clientes: new Set(p.map((x) => x.cliente)).size,
    atrasados: n((x) => x.situacao === "atrasado"),
    semDono: n(semDono),
    parados: n((x) => x.situacao === "sem_tarefa" || x.situacao === "sem_data"),
  };
}

/** Os dois recortes que não andam sozinhos: alguém precisa passar a tarefa para outra pessoa. */
export const RECORTE = {
  atrasadoSemNinguem: (p: ProjetoCarteira) => p.situacao === "atrasado" && semNinguem(p),
  semDonoNemNinguem: (p: ProjetoCarteira) => semDono(p) && semNinguem(p),
};

export interface DiaDePrazo { dia: string; n: number; /** Quem está com mais próximos passos nesse dia, e quantos. */ quem: string | null; dele: number }
/** Quantos projetos têm o próximo passo marcado para cada dia, a partir de hoje (AAAA-MM-DD). Dia vazio não entra. */
export function proximosPrazos(projetos: Pick<ProjetoCarteira, "proxima_data" | "com_quem" | "com_quem_saiu">[], hoje: string, dias = 14): DiaDePrazo[] {
  const fim = new Date(Date.parse(hoje) + dias * 864e5).toISOString().slice(0, 10), m = new Map<string, Map<string | null, number>>();
  for (const { proxima_data: d, com_quem, com_quem_saiu } of projetos) {
    if (!d || d < hoje || d > fim) continue;
    const pessoas = m.get(d) ?? new Map<string | null, number>(), quem = com_quem_saiu ? null : com_quem;
    m.set(d, pessoas.set(quem, (pessoas.get(quem) ?? 0) + 1));
  }
  return [...m].map(([dia, pessoas]) => {
    const [quem, dele] = [...pessoas].filter(([p]) => p).sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    return { dia, n: [...pessoas.values()].reduce((t, x) => t + x, 0), quem, dele };
  }).sort((a, b) => a.dia.localeCompare(b.dia));
}
