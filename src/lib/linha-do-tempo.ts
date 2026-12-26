import type { MonthlySnapshot } from "@/hooks/use-monthly-snapshots";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** Mês sem nenhuma hora é mês que não foi lido: a linha se interrompe em vez de cair a zero. */
export function linhaDoTempo(snapshots: Pick<MonthlySnapshot, "month" | "year" | "total_horas" | "total_valor" | "client_data">[]) {
  return [...snapshots].sort((a, b) => a.year - b.year || a.month - b.month).map((s) => {
    const lido = s.total_horas > 0;
    return {
      mes: `${MESES[s.month - 1]}/${String(s.year).slice(2)}`, ano: s.year, m: s.month,
      horas: lido ? Math.round(s.total_horas) : null, valor: lido ? Math.round(s.total_valor) : null, clientes: lido ? (s.client_data ?? []).length : null,
    };
  });
}
