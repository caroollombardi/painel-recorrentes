import { useMemo, useState } from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Abas, DICA, EIXO, Escolha, Titulo } from "@/components/minimal";
import type { MonthlySnapshot } from "@/hooks/use-monthly-snapshots";
import { linhaDoTempo } from "@/lib/linha-do-tempo";

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
type Serie = "valor" | "horas" | "clientes";

/** Como os clientes recorrentes vêm mês a mês. */
export function Historico({ snapshots }: { snapshots: MonthlySnapshot[] }) {
  const [serie, setSerie] = useState<Serie>("valor");
  const [periodo, setPeriodo] = useState<3 | 6 | 0>(6); // 0 = todo o histórico
  const { dados, nota } = useMemo(() => {
    const todos = linhaDoTempo(snapshots), dados = periodo ? todos.slice(-periodo) : todos;
    // O mês corrente ainda não fechou: comparar metade de um mês com um mês inteiro sempre mostraria queda
    const hoje = new Date(), aberto = todos.at(-1)?.ano === hoje.getFullYear() && todos.at(-1)?.m === hoje.getMonth() + 1;
    const [antes, ultimo] = (aberto ? todos.slice(0, -1) : todos).slice(-2), x = ultimo?.[serie], y = antes?.[serie];
    const pct = x && y ? Math.round(((x - y) / y) * 1000) / 10 : null, vazios = (aberto ? dados.slice(0, -1) : dados).filter((d) => d.horas === null).map((d) => d.mes);
    return { dados, nota: [
      pct !== null && `${pct >= 0 ? "+" : ""}${pct.toLocaleString("pt-BR")}% em ${ultimo.mes} contra o mês anterior`, aberto && "O mês atual ainda não fechou",
      vazios.length > 0 && `Sem dados de ${vazios.join(" e ")}`,
    ].filter(Boolean).join(". ") };
  }, [snapshots, periodo, serie]);
  if (dados.length < 2) return null;
  const formatar = (v: number) => (serie === "valor" ? reais(v) : serie === "horas" ? `${v}h` : `${v} clientes`);
  return (
    <section>
      <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2">
        <Titulo>Mês a mês</Titulo>
        <Abas<Serie> rotulo="Série do gráfico" valor={serie} onChange={setSerie} opcoes={[["valor", "Valor consumido"], ["horas", "Horas"], ["clientes", "Clientes"]]} />
        <div className="sm:ml-auto">
          <Escolha rotulo="Período" valor={periodo === 6 ? "" : String(periodo)} vazio="6 meses" padrao="6 meses"
            onChange={(x) => setPeriodo(x === "" ? 6 : (Number(x) as 3 | 0))} opcoes={[["3", "3 meses"], ["0", "Todo o histórico"]]} />
        </div>
      </div>
      <div className="h-[140px] mt-3">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={dados} margin={{ top: 12, right: 24, left: 0, bottom: 0 }}>
            <XAxis dataKey="mes" {...EIXO} />
            <YAxis tickCount={3} width={56} {...EIXO} tickFormatter={(v: number) => (serie === "valor" ? `${Math.round(v / 1000)}\u00a0mil` : serie === "horas" ? `${v}h` : `${v}`)} />
            <Tooltip formatter={(v: number) => [formatar(v), ""]} separator="" contentStyle={DICA} />
            <Line type="linear" dataKey={serie} stroke="hsl(var(--foreground))" strokeWidth={1.5} dot={{ r: 2.5, fill: "hsl(var(--foreground))", strokeWidth: 0 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {nota && <p className="text-[13px] text-muted-foreground mt-2">{nota}</p>}
    </section>
  );
}
