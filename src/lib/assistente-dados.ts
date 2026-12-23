import type { DashboardData } from "@/lib/data-parser";
import type { ProjetoCarteira } from "@/hooks/use-carteira-data";
import type { ProspeccaoData } from "@/hooks/use-prospeccao-data";

interface Fontes {
  recorrentes: DashboardData | null;
  recorrentesEm: Date | null;
  projetos: ProjetoCarteira[];
  prospeccao: ProspeccaoData | null;
  registrosParados: number | null;
}

const SITUACAO: Record<ProjetoCarteira["situacao"], string> = {
  atrasado: "atrasado", sem_data: "parado (tarefas sem data)", sem_tarefa: "parado (sem tarefa pendente)",
  aguardando: "aguardando retorno", em_dia: "em dia", em_espera: "em espera",
};
const n1 = (v: number) => Math.round(v * 10) / 10;
const linha = (...x: (string | number | null | undefined)[]) => x.map((v) => String(v ?? "-").replace(/[|\n]+/g, " ")).join("|");

/** Resumo em texto do que o painel mostra, para a IA consultar. Uma linha por cliente, projeto ou lead. */
export function dadosParaIA({ recorrentes, recorrentesEm, projetos, prospeccao, registrosParados }: Fontes, hoje = new Date()): string {
  const partes = [`Hoje: ${hoje.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "full" })}`];
  if (recorrentes) {
    partes.push(
      `## Clientes mensais recorrentes, mês corrente (atualizado em ${recorrentesEm?.toLocaleString("pt-BR") ?? "data desconhecida"})`,
      "Crédito é o valor em horas que a mensalidade dá direito. Previsto vem das tarefas abertas com prazo no mês.",
      "cliente|mensalidade R$|crédito R$|consumido R$|uso do crédito %|horas|horas previstas|previsto R$|horas por pessoa",
      ...recorrentes.clients.map((c) => linha(c.project, c.creditUsage?.valorPago, c.creditUsage?.valorCredito, Math.round(c.valorMensal),
        c.creditUsage ? Math.round(c.creditUsage.percentualUsado) : "avulso", n1(c.horasMensal), c.horasProvisionadas && n1(c.horasProvisionadas),
        c.valorProvisionado && Math.round(c.valorProvisionado), c.lawyers.map((l) => `${l.name}: ${n1(l.hours)}h`).join("; "))),
    );
  }
  if (projetos.length) {
    partes.push(
      `## Projetos em aberto de todos os clientes, do Asana (${projetos.length}; atualizado em ${new Date(projetos[0].sincronizado_em).toLocaleString("pt-BR")})`,
      "Contínuos são gestão de demandas, cronograma e consultivo: não encerram e ficam fora das contagens da tela Carteira. Dono \"saiu\" é quem não está mais no escritório.",
      "cliente|projeto|contrato|área|contínuo|situação|dono|próxima tarefa|data|com quem|tarefas pendentes|criado em",
      ...projetos.map((p) => linha(p.cliente, p.demanda, p.contrato, p.area, p.continuo ? "sim" : "não", SITUACAO[p.situacao],
        p.dono ? `${p.dono}${p.dono_saiu ? " (saiu)" : ""}` : "sem dono", p.proxima, p.proxima_data,
        p.com_quem ? `${p.com_quem}${p.com_quem_saiu ? " (saiu)" : ""}` : null, p.pendentes, p.criado_em)),
    );
  }
  if (prospeccao) {
    const r = prospeccao.resumo;
    partes.push(
      `## Prospecção: ${r.total} oportunidades, ${r.emDia} em andamento, ${r.emEspera} em espera, ${r.ganho} ganhas, ${r.perdido} perdidas, ${r.semMotivo} encerradas sem motivo`,
      "oportunidade em aberto|responsável|status|etapa|criada em",
      ...prospeccao.items.filter((i) => i.statusGeral !== "concluido")
        .map((i) => linha(i.name, i.owner, i.statusGeral === "em_espera" ? "em espera" : "em andamento", i.etapaAtual, i.createdAt.slice(0, 10))),
    );
  }
  if (registrosParados !== null) partes.push(`## Registros na junta abertos há mais de 30 dias: ${registrosParados}`);
  return partes.join("\n");
}
