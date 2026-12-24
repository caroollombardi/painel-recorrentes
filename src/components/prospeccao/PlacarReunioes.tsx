import { useMemo, useState } from "react";
import { Abas, BarrasLista, CEL, Escolha, Externo, LINHA, Tabela, VERMELHO } from "@/components/minimal";
import { cn } from "@/lib/utils";
import type { PlacarReunioes as PlacarData } from "@/hooks/use-prospeccao-data";

// Tem filtro próprio na tela e aparece no ranking mesmo zerado. Qualquer outra pessoa que
// concluir a tarefa entra no ranking com os próprios pontos.
export const SEMPRE_NO_PLACAR = ["Pedro Wolff"];

type Periodo = "30dias" | "mes" | "semana";

const PERIODO_LABEL: Record<Periodo, string> = {
  "30dias": "Últimos 30 dias",
  mes: "Este mês",
  semana: "Esta semana",
};

function inicioDoPeriodo(periodo: Periodo): number {
  const agora = new Date();
  if (periodo === "semana") {
    const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // semana começa na segunda
    return d.getTime();
  }
  if (periodo === "mes") return new Date(agora.getFullYear(), agora.getMonth(), 1).getTime();
  return agora.getTime() - 30 * 86400000;
}

const primeiroNome = (nome: string) => nome.split(" ")[0];

function formatarPrazo(data: string) {
  return new Date(`${data}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

// Prazo da "Reunião Comercial": pode vir só com dia (2026-10-02) ou com dia e hora
export function formatarReuniao(valor: string) {
  if (valor.length <= 10) return formatarPrazo(valor);
  return new Date(valor).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

type Lista = "periodo" | "proximas" | "aguardando";

const REGRA_PLACAR =
  'Conta uma por projeto: "Agendar reunião comercial" concluída e data preenchida na "Reunião Comercial". ' +
  'Nos projetos que só têm "Reunião Comercial", vale quem colocou a data. Sem data, não conta. ' +
  "Entram todos os projetos, menos os concluídos há mais de 30 dias.";

export function PlacarReunioes({ placar }: { placar: PlacarData }) {
  const [periodo, setPeriodo] = useState<Periodo>("30dias");
  const [lista, setLista] = useState<Lista | null>(null);
  const futuras = placar.reunioesFuturas ?? [];

  const noPeriodo = useMemo(() => {
    const desde = inicioDoPeriodo(periodo);
    return placar.reunioesAgendadas.filter((r) => new Date(r.agendadaEm).getTime() >= desde);
  }, [placar, periodo]);

  const ranking = useMemo(() => {
    const pontos: Record<string, number> = {};
    for (const nome of SEMPRE_NO_PLACAR) pontos[nome] = 0;
    for (const r of noPeriodo) if (r.agendadaPor !== "—") pontos[r.agendadaPor] = (pontos[r.agendadaPor] ?? 0) + 1;
    const l = Object.entries(pontos)
      .map(([nome, total]) => ({ nome, curto: primeiroNome(nome), total }))
      .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
    return l;
  }, [noPeriodo]);

  const hoje = hojeISO();
  const atrasadas = placar.reunioesPendentes.filter((p) => p.prazo && p.prazo < hoje).length;

  const asana = (p: string, t: string) => `https://app.asana.com/0/${p}/${t}`;
  const linhas = lista === "periodo" ? noPeriodo : lista === "proximas" ? futuras : [];

  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h2 title={REGRA_PLACAR} className="text-sm font-display font-semibold text-foreground">Reuniões</h2>
        <Escolha rotulo="Período" semVazio valor={periodo} onChange={(v) => setPeriodo(v as Periodo)}
          opcoes={(Object.keys(PERIODO_LABEL) as Periodo[]).map((p) => [p, PERIODO_LABEL[p]])} />
      </div>
      {ranking.length > 1 && (
        <div className="mt-2 max-w-xl"><BarrasLista itens={ranking.map((r) => ({ id: r.nome, rotulo: r.nome, valor: r.total }))} /></div>
      )}
      <div className="mt-4">
        <Abas<Lista> rotulo="Lista de reuniões" valor={lista ?? ""} onChange={(k) => setLista(lista === k ? null : k)} opcoes={[
          ["periodo", "Agendadas no período", noPeriodo.length], ["proximas", "Próximas", futuras.length], ["aguardando", "Aguardando agendamento", placar.reunioesPendentes.length],
        ]} />
        {atrasadas > 0 && <p className={cn("text-xs mt-2", VERMELHO)}>{atrasadas} {atrasadas > 1 ? "agendamentos vencidos" : "agendamento vencido"}</p>}
      </div>

      {(lista === "periodo" || lista === "proximas") && (!linhas.length ? <Vazio>Nenhuma reunião.</Vazio> : (
        <Tabela rolar colunas={["Projeto", "Agendou", ">Reunião"]}>
          {linhas.map((r) => (
            <tr key={r.taskGid} className={LINHA}>
              <td className={CEL}><Externo href={asana(r.projetoGid, r.taskGid)}>{r.projeto}</Externo></td>
              <td className={cn(CEL, "text-muted-foreground")}>{primeiroNome(r.agendadaPor)}</td>
              <td className={cn(CEL, "text-right tabular-nums whitespace-nowrap text-muted-foreground")}>{formatarReuniao(r.reuniaoData)}</td>
            </tr>
          ))}
        </Tabela>
      ))}
      {lista === "aguardando" && (!placar.reunioesPendentes.length ? <Vazio>Nenhuma reunião esperando para ser agendada.</Vazio> : (
        <Tabela rolar colunas={["Projeto", "Responsável", ">Prazo"]}>
          {placar.reunioesPendentes.map((p) => (
            <tr key={p.taskGid} className={LINHA}>
              <td className={CEL}><Externo href={asana(p.projetoGid, p.taskGid)}>{p.projeto}</Externo></td>
              <td className={cn(CEL, "text-muted-foreground")}>{p.responsavel ? primeiroNome(p.responsavel) : "Sem responsável"}</td>
              <td className={cn(CEL, "text-right tabular-nums", p.prazo && p.prazo < hoje ? VERMELHO : "text-muted-foreground")}>{p.prazo ? formatarPrazo(p.prazo) : "sem prazo"}</td>
            </tr>
          ))}
        </Tabela>
      ))}
    </section>
  );
}

function Vazio({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground py-3">{children}</p>;
}
