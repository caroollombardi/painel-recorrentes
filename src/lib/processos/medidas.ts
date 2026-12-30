import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { lerSnapshot } from "@/hooks/use-prospeccao-data";
import { aoAtualizar } from "@/lib/atualizar-tudo";
import { resumirCarteira } from "@/lib/carteira-resumo";
import type { DashboardData } from "@/lib/data-parser";
import { recortarProspeccao } from "@/lib/prospeccao-recorte";
import { calcularFluxo } from "@/lib/saude-pipeline";
import { db } from "./dados";

// Números que o painel já lê do Asana, ligados ao processo que cuida de cada um.
// As contas são as mesmas das telas de origem: aqui nada é calculado de outro jeito.

export const PROCESSO = {
  contratos: "1b6a1912-21ca-5305-bbe9-0657dbe95687", cap: "178a0197-191e-56ac-8eea-3dd1c2b149a6",
  prospeccao: "d8125937-4516-5ac7-8259-8a1192d03196", recursos: "c75aa12b-0e03-5730-bb05-150a27ada194",
};
export interface Medida { processo: string; /** Nulo: não deu para ler agora. */ valor: string | null; texto: string; destino: string; urgente?: boolean; /** Como estava antes, para dar régua ao número. */ antes?: string; /** De que mês é o número, AAAA-MM. */ mes?: string }

const NOMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const POUCAS = 10; // no começo do mês, uma ou duas entregas dariam um percentual enganoso
/** Em que mês os indicadores abrem: o atual, ou o último que fechou, enquanto o atual tem poucas entregas. */
export const mesParaMedir = (meses: { mes: string; entregas?: number | null }[], atual: string) =>
  meses.filter((m) => (m.entregas ?? 0) >= POUCAS && m.mes <= atual).map((m) => m.mes).sort().at(-1) ?? atual;
/** O mês mais recente que já tem entregas para medir. */
export function prazoContratos(meses: { mes: string; c1_pct_no_prazo: number | null; entregas: number | null }[]): Medida {
  const nome = (x: { mes: string }) => NOMES[+x.mes.slice(5, 7) - 1], pct = (x: { c1_pct_no_prazo: number | null }) => `${Math.round(Number(x.c1_pct_no_prazo))}%`;
  const [m, anterior] = [...meses].sort((a, b) => b.mes.localeCompare(a.mes)).filter((x) => (x.entregas ?? 0) >= POUCAS && x.c1_pct_no_prazo != null);
  const quando = m ? `, em ${nome(m)}/${m.mes.slice(2, 4)}` : "";
  return { processo: PROCESSO.contratos, mes: m?.mes.slice(0, 7), valor: m ? pct(m) : null, antes: anterior && `${nome(anterior)}: ${pct(anterior)}`, texto: `das entregas de Contratos em até 5 dias úteis${quando}`, destino: "/indicadores?ver=eficiencia" };
}

/**
 * Com o que comparar o número de hoje: o dia guardado mais recente com pelo menos uma semana.
 * Enquanto o histórico é curto, vale o mais antigo com dois dias ou mais. Muito velho não serve.
 */
export function semanaPassada<T extends { dia: string }>(dias: T[], hoje = new Date()): (T & { dias: number }) | null {
  const idade = (d: T) => Math.floor((hoje.getTime() - Date.parse(`${d.dia}T12:00:00-03:00`)) / 864e5 + 0.5);
  const recentes = [...dias].sort((x, y) => y.dia.localeCompare(x.dia)).filter((x) => idade(x) >= 2 && idade(x) <= 14);
  const d = recentes.find((x) => idade(x) >= 7) ?? recentes.at(-1);
  return d ? { ...d, dias: idade(d) } : null;
}

async function lerPrazoContratos() {
  const { data, error } = await db.from("vw_indicadores_contratos_mensal").select("mes,c1_pct_no_prazo,entregas").order("mes", { ascending: false }).limit(4);
  if (error) throw error;
  return prazoContratos(data ?? []);
}
/** O mesmo número de Indicadores, para o início do painel. */
export const usePrazoContratos = () => useQuery({ queryKey: ["prazo-contratos"], queryFn: lerPrazoContratos, staleTime: 5 * 60_000 });

const semLeitura = (processo: string, texto: string, destino: string): Medida => ({ processo, valor: null, texto, destino });

async function ler(): Promise<Medida[]> {
  const prospeccao = async (): Promise<Medida> => {
    const s = await lerSnapshot();
    if (!s) return semLeitura(PROCESSO.prospeccao, "leads novos em 30 dias", "/prospeccao");
    const { entradas30: n, mediaEntradasAnterior: media } = calcularFluxo(recortarProspeccao(s.data).items);
    return { processo: PROCESSO.prospeccao, valor: String(n), texto: `${n === 1 ? "lead novo" : "leads novos"} em 30 dias. Antes, a média era ${Math.round(media)} por mês`, destino: "/prospeccao" };
  };
  const carteira = async (): Promise<Medida[]> => {
    const linhas: any[] = [];
    for (let de = 0; ; de += 1000) {
      const { data, error } = await db.from("carteira_projetos").select("projeto_gid,cliente,continuo,situacao,dono,dono_saiu").order("projeto_gid").range(de, de + 999);
      if (error) throw error;
      linhas.push(...(data ?? []));
      if ((data ?? []).length < 1000) break;
    }
    const h = await db.from("carteira_historico").select("dia,atrasados,sem_dono").order("dia", { ascending: false }).limit(15);
    const a = semanaPassada<{ dia: string; atrasados: number; sem_dono: number }>(h.data ?? []), antes = (q: number | undefined) => (a && q !== undefined ? `há ${a.dias} dias: ${q}` : undefined);
    const r = resumirCarteira(linhas), n = (q: number) => (linhas.length ? String(q) : null);
    return [
      { processo: PROCESSO.recursos, valor: n(r.atrasados), texto: "projetos atrasados", antes: antes(a?.atrasados), destino: "/carteira?situacao=atrasado", urgente: r.atrasados > 0 },
      { processo: PROCESSO.recursos, valor: n(r.semDono), texto: "projetos sem dono", antes: antes(a?.sem_dono), destino: "/carteira?situacao=sem_dono" },
    ];
  };
  // Se uma leitura falha, a linha dela fica sem número e as outras continuam aparecendo
  const [c, p, k] = await Promise.all([lerPrazoContratos().catch(() => prazoContratos([])), prospeccao().catch(() => semLeitura(PROCESSO.prospeccao, "leads novos em 30 dias", "/prospeccao")),
    carteira().catch(() => [semLeitura(PROCESSO.recursos, "projetos atrasados", "/carteira"), semLeitura(PROCESSO.recursos, "projetos sem dono", "/carteira")])]);
  return [c, ...k, p];
}

/** `ligado` evita ler os números para quem não os vê. */
export function useMedidas(mensais: DashboardData | null, ligado: boolean): { medidas: Medida[]; lendo: boolean } {
  const q = useQuery({ queryKey: ["ph-medidas"], queryFn: ler, enabled: ligado, staleTime: 5 * 60_000 });
  const { refetch } = q;
  useEffect(() => (ligado ? aoAtualizar(() => { refetch(); }) : undefined), [ligado, refetch]);
  const alerta = mensais?.clients.filter((c) => c.creditUsage?.isCritical).length;
  const cap: Medida = { processo: PROCESSO.cap, valor: alerta === undefined ? null : String(alerta), texto: "clientes recorrentes com crédito em alerta", destino: "/recorrentes", urgente: !!alerta };
  const l = q.data;
  return { medidas: l ? [...l.slice(0, 1), cap, ...l.slice(1)] : [], lendo: ligado && q.isLoading };
}
