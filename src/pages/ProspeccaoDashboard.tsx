import { useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { AppShell } from "@/components/layout/AppShell";
import { Aviso, BarrasLista, CEL, Como, dataHora, DICA, EIXO, Escolha, Externo, LINHA, Numero, Pagina, Tabela, Titulo, VERMELHO } from "@/components/minimal";
import { cn } from "@/lib/utils";
import { useProspeccaoData, type Etapa, type ProspeccaoItem } from "@/hooks/use-prospeccao-data";
import { PlacarReunioes, SEMPRE_NO_PLACAR, formatarReuniao } from "@/components/prospeccao/PlacarReunioes";
import { ListaOportunidades } from "@/components/prospeccao/ListaOportunidades";
import { PendenciasCadastro } from "@/components/prospeccao/PendenciasCadastro";
import { calcularIndicadores, TEMPOS_DESDE, type TempoEtapa } from "@/lib/indicadores-prospeccao";
import {
  calcularFluxo, calcularConversao, marcarParados, FATOR_PARADO, MINIMO_DIAS_PARADO, type Taxa,
} from "@/lib/saude-pipeline";

const DESFECHO_LABEL: Record<string, string> = {
  ganho: "Ganho",
  perdido: "Perdido",
  generico: "Motivo genérico",
  vazio: "Sem classificação",
};

// "Em espera" fica numa barra própria: lead em espera não aparece com etapa do funil.
// Projeto concluído também não fica em etapa de andamento: vai para Ganho, Perdido ou "Encerrado sem resultado".
type BarraFunil = Etapa | "Em espera" | "Encerrado sem resultado";

const ETAPAS_EM_ANDAMENTO: Etapa[] = ["Lead recebido", "Reunião", "Proposta enviada", "Negociação"];

// Projetos em modelo antigo ("Sem estrutura de funil") não entram no gráfico: ficam nas pendências de cadastro.
const ETAPA_ORDER: BarraFunil[] = ["Lead recebido", "Reunião", "Proposta enviada", "Negociação", "Em espera", "Ganho", "Perdido", "Encerrado sem resultado"];

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(2, 4)}`;
const desdeBR = new Date(TEMPOS_DESDE).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const primeiroNome = (n: string | null) => (n ? n.split(" ")[0] : "Sem responsável");

type Painel = "ativos" | "espera" | "encerramentos" | "reunioes";

function barraDoItem(i: ProspeccaoItem): BarraFunil {
  if (!ETAPAS_EM_ANDAMENTO.includes(i.etapaAtual)) return i.etapaAtual;
  if (i.statusGeral === "em_espera") return "Em espera";
  if (i.statusGeral === "concluido") {
    if (i.desfecho === "ganho") return "Ganho";
    if (i.desfecho === "perdido") return "Perdido";
    return "Encerrado sem resultado";
  }
  return i.etapaAtual;
}

function formatarDias(t: TempoEtapa) {
  if (t.mediana === null) return "—";
  return `${t.mediana.toLocaleString("pt-BR")} ${t.mediana === 1 ? "dia" : "dias"}`;
}

export default function ProspeccaoDashboard() {
  const { data, updatedAt, isLoading, error } = useProspeccaoData();

  const [responsavel, setResponsavel] = useState<string>("todos");
  const [painel, setPainel] = useState<Painel | null>(null);
  const [etapaSel, setEtapaSel] = useState<BarraFunil | null>(null);
  const [desfechoSel, setDesfechoSel] = useState<string | null>(null);

  const temOutros = useMemo(
    () => !!data?.items.some((i) => !i.owner || !SEMPRE_NO_PLACAR.includes(i.owner)),
    [data]
  );

  const pertence = (owner: string | null) =>
    responsavel === "todos" ||
    (responsavel === "outros" ? !owner || !SEMPRE_NO_PLACAR.includes(owner) : owner === responsavel);

  const items = useMemo(() => (data ? data.items.filter((i) => pertence(i.owner)) : []), [data, responsavel]);
  const ind = useMemo(() => calcularIndicadores(items), [items]);

  const proximas = useMemo(() => {
    if (!data?.placar?.reunioesFuturas) return [];
    const donoDoProjeto = new Map(data.items.map((i) => [i.gid, i.owner]));
    return data.placar.reunioesFuturas.filter((r) => pertence(donoDoProjeto.get(r.projetoGid) ?? null));
  }, [data, responsavel]);

  const funilChartData = useMemo(() => {
    const contagem: Partial<Record<BarraFunil, number>> = {};
    for (const i of items) {
      const b = barraDoItem(i);
      contagem[b] = (contagem[b] ?? 0) + 1;
    }
    return ETAPA_ORDER.map((etapa) => ({ etapa, value: contagem[etapa] ?? 0 })).filter((d) => d.value > 0);
  }, [items]);

  const itensDaEtapa = useMemo(
    () => (etapaSel ? items.filter((i) => barraDoItem(i) === etapaSel) : []),
    [items, etapaSel]
  );

  const desfechoChartData = useMemo(() => {
    const concluidos = items.filter((i) => i.statusGeral === "concluido");
    return (["ganho", "perdido", "generico", "vazio"] as const)
      .map((key) => {
        const value = concluidos.filter((i) => i.desfecho === key).length;
        return { key, label: DESFECHO_LABEL[key], value, pct: concluidos.length ? Math.round((value / concluidos.length) * 100) : 0 };
      })
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [items]);

  const itensDoDesfecho = useMemo(
    () => (desfechoSel ? items.filter((i) => i.statusGeral === "concluido" && i.desfecho === desfechoSel) : []),
    [items, desfechoSel]
  );

  const aguardandoDecisao = ind.emDia.filter((l) => l.etapa === "Aguardando decisão").length;
  const parados = useMemo(() => marcarParados(ind.emDia), [ind]);
  const ativosOrdenados = useMemo(
    () => [...ind.emDia].sort((a, b) => Number(parados.has(b.gid)) - Number(parados.has(a.gid)) || b.dias - a.dias),
    [ind, parados]
  );
  const fluxo = useMemo(() => calcularFluxo(items), [items]);

  const conversao = useMemo(() => calcularConversao(items), [items]);
  const esperaAntigos = ind.emEspera.filter((l) => l.dias > 30).length;
  const alternarPainel = (p: Painel) => setPainel((atual) => (atual === p ? null : p));

  const taxa = (t: Taxa) => ({ valor: t.pct === null ? "-" : `${t.pct}%`, apoio: t.base > 0 ? `${t.avancaram} de ${t.base}` : "sem casos" });
  const tempo = (t: TempoEtapa) => ({ valor: formatarDias(t), apoio: t.base ? `${t.base} ${t.base === 1 ? "lead" : "leads"}` : "sem casos" });
  const leads = (lista: typeof ativosOrdenados, vazio: string, comEtapa: boolean) => !lista.length ? <Nada>{vazio}</Nada> : (
    <Tabela rolar colunas={comEtapa ? ["Projeto", "Etapa", ">Dias na etapa"] : ["Projeto", ">Dias em espera"]}>
      {lista.map((l) => (
        <tr key={l.gid} className={LINHA}>
          <td className={CEL}><Externo href={`https://app.asana.com/0/${l.gid}`}>{l.nome}</Externo><span className="block text-xs text-muted-foreground">{primeiroNome(l.owner)}</span></td>
          {comEtapa && <td className={cn(CEL, "text-muted-foreground")}>{l.etapa}</td>}
          <td className={cn(CEL, "text-right tabular-nums", comEtapa && parados.has(l.gid) ? VERMELHO : "text-muted-foreground")}>{l.dias}</td>
        </tr>
      ))}
    </Tabela>
  );

  return (
    <AppShell>
      <Pagina titulo="Funil de prospecção" apoio={data && updatedAt && `Asana, ${dataHora(updatedAt)}`}
        acoes={data && temOutros && (
          <Escolha rotulo="Responsável" valor={responsavel === "todos" ? "" : responsavel}
            onChange={(v) => { setResponsavel(v || "todos"); setEtapaSel(null); setDesfechoSel(null); }}
            opcoes={[...SEMPRE_NO_PLACAR.map((n) => [n, primeiroNome(n)] as [string, string]), ["outros", "Outros"]]} />
        )}>
        {isLoading ? <p className="text-sm text-muted-foreground py-16 text-center">Carregando…</p>
          : error && !data ? <Aviso>{error}</Aviso>
          : !data ? null : (
          <>
            <section>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-6">
                <Numero rotulo="Em andamento" valor={ind.emDia.length} ativo={painel === "ativos"} onClick={() => alternarPainel("ativos")} ajuda="Clique para ver os leads"
                  apoio={parados.size ? `${parados.size} ${parados.size > 1 ? "parados" : "parado"} além do normal` : aguardandoDecisao ? `${aguardandoDecisao} aguardando decisão` : undefined} />
                <Numero rotulo="Em espera" valor={ind.emEspera.length} ativo={painel === "espera"} onClick={() => alternarPainel("espera")} ajuda="Clique para ver os leads"
                  apoio={esperaAntigos ? `${esperaAntigos} há mais de 30 dias` : undefined} />
                <Numero rotulo="Fechamento" valor={ind.indiceFechamento === null ? "-" : `${ind.indiceFechamento}%`} ativo={painel === "encerramentos"} onClick={() => alternarPainel("encerramentos")}
                  ajuda="Clique para ver como terminaram" apoio={`${ind.ganhos} ganhos em ${ind.ganhos + ind.perdidos}`} />
                <Numero rotulo="Próximas reuniões" valor={proximas.length} ativo={painel === "reunioes"} onClick={() => alternarPainel("reunioes")} ajuda="Clique para ver as reuniões"
                  apoio={proximas[0] ? `a primeira em ${formatarReuniao(proximas[0].reuniaoData)}` : undefined} />
              </div>
              {painel && (
                <div className="mt-6">
                  {painel === "ativos" && leads(ativosOrdenados, "Nenhum lead em andamento.", true)}
                  {painel === "espera" && leads(ind.emEspera as typeof ativosOrdenados, "Nenhum lead em espera.", false)}
                  {painel === "encerramentos" && (
                    <>
                      <div className="max-w-xl">
                        <BarrasLista itens={desfechoChartData.map((d) => ({ id: d.key, rotulo: d.label, valor: d.value, texto: `${d.value} (${d.pct}%)` }))}
                          ativo={desfechoSel} onClick={(k) => setDesfechoSel(desfechoSel === k ? null : k)} />
                      </div>
                      {desfechoSel && <ListaOportunidades titulo={DESFECHO_LABEL[desfechoSel]} itens={itensDoDesfecho} mostrarMotivo onFechar={() => setDesfechoSel(null)} />}
                    </>
                  )}
                  {painel === "reunioes" && (!proximas.length ? <Nada>Nenhuma reunião com data de hoje em diante.</Nada> : (
                    <Tabela rolar colunas={["Reunião", "Projeto", ">Agendou"]}>
                      {proximas.map((r) => (
                        <tr key={r.taskGid} className={LINHA}>
                          <td className={cn(CEL, "whitespace-nowrap tabular-nums")}>{formatarReuniao(r.reuniaoData)}</td>
                          <td className={CEL}><Externo href={`https://app.asana.com/0/${r.projetoGid}/${r.taskGid}`}>{r.projeto}</Externo></td>
                          <td className={cn(CEL, "text-right text-muted-foreground")}>{primeiroNome(r.agendadaPor)}</td>
                        </tr>
                      ))}
                    </Tabela>
                  ))}
                </div>
              )}
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-16 gap-y-10 items-start">
              <section className="min-w-0">
                <Titulo>Onde estão</Titulo>
                <div className="mt-3">
                  <BarrasLista itens={funilChartData.map((d) => ({ id: d.etapa, rotulo: d.etapa, valor: d.value }))}
                    ativo={etapaSel} onClick={(k) => setEtapaSel(etapaSel === k ? null : (k as BarraFunil))} />
                </div>
              </section>
              <section className="min-w-0">
                <Titulo>Entrada e saída</Titulo>
                <p className="text-[13px] text-muted-foreground mt-2">
                  Em 30 dias, {fluxo.entradas30} {fluxo.entradas30 === 1 ? "entrou" : "entraram"} e {fluxo.saidas30} {fluxo.saidas30 === 1 ? "saiu" : "saíram"}. A média anterior de entrada era {Math.round(fluxo.mediaEntradasAnterior)} por mês.
                </p>
                <div className="h-[160px] mt-3">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={fluxo.porMes.map((d) => ({ ...d, rotulo: rotuloMes(d.mes) }))} margin={{ top: 8, left: 0, right: 0 }} barGap={2}>
                      <XAxis dataKey="rotulo" {...EIXO} />
                      <YAxis allowDecimals={false} hide />
                      <Tooltip cursor={{ fill: "hsl(var(--muted))" }} contentStyle={DICA} />
                      <Bar dataKey="entradas" name="Entraram" fill="hsl(var(--foreground) / 0.75)" maxBarSize={12} isAnimationActive={false} />
                      <Bar dataKey="saidas" name="Saíram" fill="hsl(var(--foreground) / 0.2)" maxBarSize={12} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="flex gap-5 text-xs text-muted-foreground mt-1" aria-hidden>
                  <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 bg-foreground/75" />Entraram</span>
                  <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 bg-foreground/20" />Saíram</span>
                </p>
              </section>
            </div>

            {etapaSel && (
              <ListaOportunidades titulo={etapaSel} itens={itensDaEtapa} onFechar={() => setEtapaSel(null)}
                mostrarMotivo={etapaSel === "Ganho" || etapaSel === "Perdido" || etapaSel === "Encerrado sem resultado"} />
            )}

            <div className="grid grid-cols-1 lg:grid-cols-[4fr_3fr] gap-x-16 gap-y-10">
              <section>
                <Titulo>Conversão por etapa</Titulo>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-6 mt-4">
                  <Numero rotulo="Lead a reunião" {...taxa(conversao.leadReuniao)} />
                  <Numero rotulo="Reunião a proposta" {...taxa(conversao.reuniaoProposta)} />
                  <Numero rotulo="Proposta a ganho" {...taxa(conversao.propostaGanho)} />
                  <Numero rotulo="Lead a contrato" {...taxa(conversao.geral)} />
                </div>
              </section>
              <section>
                <Titulo>Tempo entre etapas</Titulo>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-6 mt-4">
                  <Numero rotulo="Lead à proposta" {...tempo(ind.ateProposta)} />
                  <Numero rotulo="Proposta ao ganho" {...tempo(ind.ateGanho)} />
                  <Numero rotulo="Proposta à perda" {...tempo(ind.atePerda)} />
                </div>
              </section>
            </div>

            {data.placar && <PlacarReunioes placar={data.placar} />}
            <PendenciasCadastro items={items} placar={data.placar} />

            <Como>
              <li>Parado além do normal (em vermelho na lista): está na etapa há mais de {String(FATOR_PARADO).replace(".", ",")} vezes o tempo típico dela, e há pelo menos {MINIMO_DIAS_PARADO} dias.</li>
              <li>Fechamento: ganhos sobre ganhos e perdidos. {ind.concluidosSemResultado} encerrados sem resultado registrado ficam fora.</li>
              <li>Conversão: dos leads que saíram da etapa, quantos avançaram. Quem ainda está nela não entra.</li>
              <li>Tempo entre etapas: mediana dos leads criados desde {desdeBR}.</li>
              <li>Saída: ganho, perdido ou concluído, na data da decisão.</li>
            </Como>
          </>
        )}
      </Pagina>
    </AppShell>
  );
}

function Nada({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground py-3">{children}</p>;
}
