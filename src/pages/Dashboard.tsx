import { useCallback, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Download, FileDown, ListChecks, Search } from "lucide-react";
import type { ClientData, DashboardData } from "@/lib/data-parser";
import { AppShell } from "@/components/layout/AppShell";
import { Acao, FOCO, Numero, TITULO } from "@/components/minimal";
import { AsanaDrawer } from "@/components/dashboard/AsanaDrawer";
import { PresentationMode } from "@/components/dashboard/PresentationMode";
import { Historico } from "@/components/recorrentes/Historico";
import { useContratosAntesDe } from "@/hooks/use-contratos-em";
import { usePresentationMode } from "@/hooks/use-presentation-mode";
import { useMonthlySnapshots } from "@/hooks/use-monthly-snapshots";
import { mesDosDados } from "@/lib/month-progress";
import { cn } from "@/lib/utils";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

type Faixa = "estouro" | "risco" | "atencao" | "ok" | "avulso";
const FAIXAS: [Faixa, string, string][] = [
  ["estouro", "Acima do crédito", "Passaram do limite do crédito contratado"],
  ["risco", "Em risco", "Perto de esgotar o crédito (padrão: a partir de 80%)"],
  ["atencao", "Atenção", "Consumo a acompanhar (padrão: a partir de 60%)"],
  ["ok", "Dentro do crédito", "Abaixo do limite de atenção"],
  ["avulso", "Avulsos", "Sem crédito mensal contratado"],
];

/** Usa os limites configurados para o cliente; sem eles, a régua padrão 60/80/100. */
export function faixaDe(c: ClientData): Faixa {
  const u = c.creditUsage;
  if (!u) return "avulso";
  if (u.statusConsumo) return u.statusConsumo;
  return u.percentualUsado >= 100 ? "estouro" : u.percentualUsado >= 80 ? "risco" : u.percentualUsado >= 60 ? "atencao" : "ok";
}

/** Crédito menos consumido menos previsto. Vazio para avulso ou quando não há previsão do Asana. */
const saldoDe = (c: ClientData) =>
  c.creditUsage && c.horasProvisionadas !== undefined ? c.creditUsage.valorCredito - c.valorMensal - (c.valorProvisionado ?? 0) : null;

type Ordem = "uso" | "horas" | "valor" | "saldo";
const VALOR: Record<Ordem, (c: ClientData) => number | null> = {
  uso: (c) => c.creditUsage?.percentualUsado ?? null,
  horas: (c) => c.horasMensal,
  valor: (c) => c.valorMensal,
  saldo: saldoDe,
};

const reais = (v: number, casas = 0) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: casas, maximumFractionDigits: casas });
const horas = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}h`;
const dataBR = (d: string) => d.slice(0, 10).split("-").reverse().slice(0, 2).join("/");
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const VERMELHO = "text-destructive dark:text-red-400";
/** "25 contratos, 2 a mais que em novembro" */
const contratos = (n: number, antes: number | undefined, mes: string) => {
  const d = antes === undefined ? null : n - antes;
  return `${n} contrato${n === 1 ? "" : "s"}${d === null ? "" : d === 0 ? `, como em ${mes}` : `, ${Math.abs(d)} a ${d > 0 ? "mais" : "menos"} que em ${mes}`}`;
};
const COLUNAS = "md:grid-cols-[minmax(0,5fr)_minmax(0,5fr)_52px_84px_104px_112px]";

export function Dashboard({ data, lastUpdated }: { data: DashboardData; lastUpdated?: Date | null }) {
  const [busca, setBusca] = useState("");
  const [faixa, setFaixa] = useState<Faixa | null>(null);
  const [ordem, setOrdem] = useState<{ por: Ordem; desc: boolean }>({ por: "uso", desc: true });
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [asana, setAsana] = useState<string | null>(null);
  const tv = usePresentationMode();
  const { snapshots, getPreviousMonthSnapshot } = useMonthlySnapshots();

  // Na virada, os dados seguem sendo do mês anterior até a primeira atualização
  const { indice: mes, ano, corrente } = mesDosDados(data.mes, lastUpdated);
  const anterior = getPreviousMonthSnapshot(mes, ano);
  const nomeAnterior = MESES[(mes + 11) % 12];
  const contratosAntes = useContratosAntesDe(ano, mes);
  const usoAnterior = anterior?.total_valor && contratosAntes && contratosAntes.credito > 0 ? Math.round((anterior.total_valor / contratosAntes.credito) * 100) : null;
  const { currentDay, totalDays, percentElapsed } = data.monthProgress;

  const total = useMemo(() => {
    const comCredito = data.clients.filter((c) => c.creditUsage);
    const soma = (cs: ClientData[], f: (c: ClientData) => number) => cs.reduce((t, c) => t + f(c), 0);
    const valor = soma(data.clients, (c) => c.valorMensal);
    const credito = soma(comCredito, (c) => c.creditUsage!.valorCredito);
    return {
      valor,
      contratos: comCredito.length,
      mensalidades: soma(comCredito, (c) => c.creditUsage!.valorPago ?? 0),
      horas: soma(data.clients, (c) => c.horasMensal),
      projecao: percentElapsed > 0 ? valor / (percentElapsed / 100) : valor,
      uso: credito > 0 ? Math.round((soma(comCredito, (c) => c.creditUsage!.valorConsumido) / credito) * 100) : null,
    };
  }, [data.clients, percentElapsed]);

  const lista = useMemo(() => data.clients
    .filter((c) => (!faixa || faixaDe(c) === faixa) && norm(c.project).includes(norm(busca.trim())))
    .sort((a, b) => {
      const x = VALOR[ordem.por](a), y = VALOR[ordem.por](b);
      if (x === null || y === null) return x === y ? b.valorMensal - a.valorMensal : x === null ? 1 : -1; // sem valor fica no fim
      return (ordem.desc ? y - x : x - y) || a.project.localeCompare(b.project, "pt-BR");
    }), [data.clients, faixa, busca, ordem]);

  // Todas as barras na mesma escala, para poder comparar um cliente com o outro
  const escala = useMemo(() => Math.max(100, ...data.clients.map((c) => (c.creditUsage?.percentualUsado ?? 0) + previstoPct(c))), [data.clients]);

  const exportar = useCallback(async () => {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(lista.map((c) => ({
      Cliente: c.project, Situação: FAIXAS.find(([id]) => id === faixaDe(c))![1],
      "Uso do crédito (%)": c.creditUsage ? Math.round(c.creditUsage.percentualUsado) : "",
      Horas: Math.round(c.horasMensal * 100) / 100, "Horas previstas": c.horasProvisionadas ?? "",
      "Consumido (R$)": c.valorMensal, "Previsto (R$)": c.valorProvisionado ?? "",
      "Mensalidade (R$)": c.creditUsage?.valorPago ?? "", "Crédito (R$)": c.creditUsage?.valorCredito ?? "", "Saldo previsto (R$)": saldoDe(c) ?? "",
    })));
    ws["!cols"] = [32, 18, 16, 10, 14, 16, 16, 16, 16, 18].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Clientes recorrentes");
    XLSX.writeFile(wb, `WSA - Clientes recorrentes - ${MESES[mes]} ${ano}.xlsx`);
  }, [lista, mes, ano]);

  if (tv.isActive) {
    return (
      <PresentationMode data={data} currentSlide={tv.currentSlide} slideCount={tv.slideCount} onExit={tv.toggle}
        previousMonthTotalValor={anterior?.total_valor ?? null} previousMonthTotalHoras={anterior?.total_horas ?? null}
        previousMonthName={nomeAnterior} monthProgress={data.monthProgress} />
    );
  }

  const alternar = (nome: string) => setAbertos((v) => {
    const n = new Set(v);
    if (n.has(nome)) n.delete(nome); else n.add(nome);
    return n;
  });

  const coluna = (por: Ordem, rotulo: string, ajuda?: string) => {
    const ativa = ordem.por === por;
    const Seta = ordem.desc ? ArrowDown : ArrowUp;
    return (
      <button title={ajuda} onClick={() => setOrdem({ por, desc: ativa ? !ordem.desc : por !== "saldo" })}
        aria-label={`Ordenar por ${rotulo}`} className={cn("inline-flex items-center justify-end gap-1 hover:text-foreground transition-colors", FOCO, ativa && "text-foreground")}>
        {ativa && <Seta className="w-3 h-3" />}{rotulo}
      </button>
    );
  };

  return (
    <AppShell>
      <div className="max-w-[1120px] mx-auto pt-4 pb-10 space-y-10">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h1 className={TITULO}>Clientes recorrentes</h1>
            <p className="text-[13px] text-muted-foreground mt-1.5">
              {MESES[mes][0].toUpperCase() + MESES[mes].slice(1)}{corrente ? `, dia ${currentDay} de ${totalDays}` : ", mês encerrado"}
              {lastUpdated && `. Atualizado em ${lastUpdated.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`}
            </p>
          </div>
          <div className="flex gap-5">
            <Acao icone={Download} onClick={exportar} disabled={!lista.length}>Excel</Acao>
            <Acao icone={FileDown} onClick={async () => (await import("@/lib/recorrentes-pdf-export")).exportRecorrentesPDF(data, mes, ano, true)}>PDF</Acao>
          </div>
        </header>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-8 gap-y-8">
          <Numero rotulo={corrente ? "Consumido no mês" : `Consumido em ${MESES[mes]}`} valor={reais(total.valor)} ajuda="Horas trabalhadas vezes o valor-hora de cada pessoa"
            apoio={anterior?.total_valor ? `${nomeAnterior} fechou em ${reais(anterior.total_valor)}` : undefined} />
          {corrente && <Numero rotulo="Projeção do mês" valor={reais(total.projecao)} ajuda="Se o ritmo continuar igual" apoio={`${Math.round(percentElapsed)}% do mês já passou`} />}
          <Numero rotulo={corrente ? "Horas no mês" : `Horas em ${MESES[mes]}`} valor={horas(Math.round(total.horas))}
            apoio={anterior?.total_horas ? `${nomeAnterior} fechou em ${horas(Math.round(anterior.total_horas))}` : undefined} />
          {total.uso !== null && <Numero rotulo="Crédito consumido" valor={`${total.uso}%`} alerta={total.uso >= 100} ajuda="Somando o crédito de todos os contratos"
            apoio={usoAnterior !== null ? `${nomeAnterior} fechou em ${usoAnterior}%` : undefined} />}
          {total.contratos > 0 && <Numero rotulo="Mensalidades" valor={reais(total.mensalidades)} ajuda="O que os clientes mensais pagam por mês, pelos contratos em vigor" apoio={contratos(total.contratos, contratosAntes?.contratos, nomeAnterior)} />}
        </div>

        <Historico snapshots={snapshots} />

        {!!data.semValor?.length && (
          <p className="text-[13px] text-foreground border-l-2 border-destructive pl-3">
            Horas contando como zero, por falta de valor-hora em Configurações, Equipe:{" "}
            {data.semValor.map((x) => `${x.nome} (${horas(x.horas)})`).join(", ")}.
          </p>
        )}

        <section>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-border pb-3">
            <div className="flex flex-wrap gap-x-6 gap-y-2" role="group" aria-label="Situação do crédito">
              {([[null, "Todos", ""], ...FAIXAS] as [Faixa | null, string, string][]).map(([id, rotulo, ajuda]) => {
                const n = id ? data.clients.filter((c) => faixaDe(c) === id).length : data.clients.length;
                if (!n) return null;
                return (
                  <button key={rotulo} title={ajuda || undefined} aria-pressed={faixa === id} onClick={() => setFaixa(faixa === id ? null : id)}
                    className={cn("text-[13px] pb-0.5 border-b-2 transition-colors", FOCO, "rounded-none",
                      faixa === id ? "text-foreground font-medium border-primary" : "text-muted-foreground border-transparent hover:text-foreground")}>
                    {rotulo} <span className={cn("tabular-nums", id === "estouro" && VERMELHO)}>{n}</span>
                  </button>
                );
              })}
            </div>
            <label className="flex items-center gap-2 flex-1 min-w-[160px] md:max-w-[240px] md:ml-auto">
              <Search className="w-4 h-4 text-muted-foreground shrink-0" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente" aria-label="Buscar cliente"
                className="w-full h-8 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none" />
            </label>
          </div>

          <div className={cn("hidden md:grid gap-x-6 pt-4 pb-2 text-xs text-muted-foreground", COLUNAS)}>
            <span className="pl-[26px]">Cliente</span>
            <span title="Cinza: consumido. Vermelho: acima do crédito. Claro: previsto nas tarefas abertas do mês">Uso do crédito</span>
            {coluna("uso", "%")}
            {coluna("horas", "Horas")}
            {coluna("valor", "Consumido")}
            {coluna("saldo", "Saldo previsto", "Crédito menos o consumido e o previsto nas tarefas abertas")}
          </div>

          {!lista.length && <p role="status" className="text-sm text-muted-foreground py-12 text-center">Nenhum cliente com esse filtro.</p>}
          {lista.map((c) => (
            <Cliente key={c.project} c={c} escala={escala} aberto={abertos.has(c.project)} onAbrir={() => alternar(c.project)} onAsana={() => setAsana(c.project)} />
          ))}
        </section>

        <details className="text-[13px] text-muted-foreground">
          <summary className="cursor-pointer hover:text-foreground w-fit">Como os números são calculados</summary>
          <ul className="mt-3 space-y-1.5 max-w-[75ch]">
            <li>Uso do crédito: quanto do pacote mensal contratado já foi consumido.</li>
            <li>Previsto: horas estimadas das tarefas abertas no Asana com prazo neste mês, pelo valor-hora do responsável. Sem responsável, vale o valor-hora médio do cliente.</li>
            <li>Saldo previsto: crédito menos o consumido e o previsto.</li>
            <li>Projeção do mês: o consumido até hoje, estendido no mesmo ritmo até o último dia.</li>
            <li>Valor-hora e mensalidade vêm de Configurações, pelo que valia na data de cada tarefa.</li>
            <li>O Asana é lido todo dia de manhã. Nos 10 primeiros dias do mês, o mês anterior também é refeito, para incluir horas lançadas depois da virada.</li>
            <li>Os limites de atenção e risco são os de Configurações. O padrão é 60%, 80% e 100%.</li>
          </ul>
        </details>
      </div>
      {asana && <AsanaDrawer clientName={asana} onClose={() => setAsana(null)} />}
    </AppShell>
  );
}

function previstoPct(c: ClientData) {
  return c.creditUsage && c.creditUsage.valorCredito > 0 ? ((c.valorProvisionado ?? 0) / c.creditUsage.valorCredito) * 100 : 0;
}

function Cliente({ c, escala, aberto, onAbrir, onAsana }: { c: ClientData; escala: number; aberto: boolean; onAbrir: () => void; onAsana: () => void }) {
  const uso = c.creditUsage?.percentualUsado ?? null;
  const saldo = saldoDe(c);
  const previsto = previstoPct(c);
  const parte = (v: number) => ({ width: `${(v / escala) * 100}%` });
  const avisos = [
    c.semProjetoAsana && "sem projeto no Asana",
    !!c.tarefasSemEstimativa && `${c.tarefasSemEstimativa} ${c.tarefasSemEstimativa === 1 ? "tarefa" : "tarefas"} sem estimativa`,
    c.creditUsage?.limiteProprio && "limites próprios",
  ].filter(Boolean).join(" · ");

  return (
    <div className="border-b border-border/60">
      <button onClick={onAbrir} aria-expanded={aberto}
        className={cn("group w-full grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1.5 items-center py-3 text-left", COLUNAS, FOCO)}>
        <span className="flex items-start gap-3 min-w-0">
          <ChevronRight className={cn("w-3.5 h-3.5 mt-[3px] shrink-0 text-muted-foreground transition-transform", aberto && "rotate-90")} />
          <span className="min-w-0">
            <span translate="no" className="block text-sm text-foreground truncate group-hover:underline underline-offset-4 decoration-border">{c.project}</span>
            {avisos && <span className="block text-xs text-muted-foreground">{avisos}</span>}
            {c.erroAsana && <span className={cn("block text-xs", VERMELHO)} title="O Asana não devolveu tudo nesta atualização. Atualize de novo em 1 minuto.">dados incompletos</span>}
          </span>
        </span>
        <span className="hidden md:flex h-1.5" title={uso === null ? undefined : `${Math.round(uso)}% consumido${previsto > 0 ? `, ${Math.round(uso + previsto)}% com o previsto` : ""}`}>
          {uso !== null && <>
            <span className="bg-foreground/25" style={parte(Math.min(uso, 100))} />
            <span className="bg-destructive dark:bg-red-400" style={parte(Math.max(uso - 100, 0))} />
            <span className="bg-foreground/10" style={parte(previsto)} />
          </>}
        </span>
        <span className={cn("text-[13px] tabular-nums text-right", uso !== null && uso > 100 ? VERMELHO : "text-foreground")}>{uso === null ? "avulso" : `${Math.round(uso)}%`}</span>
        <span className="hidden md:block text-[13px] tabular-nums text-right text-foreground">{horas(c.horasMensal)}</span>
        <span className="hidden md:block text-[13px] tabular-nums text-right text-foreground">{reais(c.valorMensal)}</span>
        <span className={cn("hidden md:block text-[13px] tabular-nums text-right", saldo !== null && saldo < 0 ? VERMELHO : "text-muted-foreground")}>{saldo === null ? "" : reais(saldo)}</span>
        <span className="md:hidden col-span-2 pl-[26px] text-[13px] text-muted-foreground tabular-nums">
          {horas(c.horasMensal)} · {reais(c.valorMensal)}{saldo !== null && ` · saldo ${reais(saldo)}`}
        </span>
      </button>
      {aberto && <Detalhe c={c} onAsana={onAsana} />}
    </div>
  );
}

function Detalhe({ c, onAsana }: { c: ClientData; onAsana: () => void }) {
  const u = c.creditUsage;
  const itens: [string, string, string?][] = [];
  if (u) itens.push(["Mensalidade", reais(u.valorPago, 2)], ["Crédito", reais(u.valorCredito, 2)]);
  if (c.horasProvisionadas) itens.push(["Previsto até o fim do mês", `${horas(c.horasProvisionadas)}, ${reais(c.valorProvisionado ?? 0)}`]);
  if (u && c.horasMensal > 0) {
    itens.push(["Recebido por hora", reais(u.valorPago / c.horasMensal, 2), "Mensalidade dividida pelas horas trabalhadas"]);
    itens.push(["Valor de tabela por hora", reais(c.valorMensal / c.horasMensal, 2), "Consumido dividido pelas horas trabalhadas"]);
  }
  return (
    <div className="pl-[26px] pb-6 pt-1 space-y-5">
      {itens.length > 0 && (
        <dl className="flex flex-wrap gap-x-10 gap-y-3">
          {itens.map(([nome, valor, ajuda]) => (
            <div key={nome} title={ajuda}>
              <dt className="text-xs text-muted-foreground">{nome}</dt>
              <dd className="text-[13px] text-foreground tabular-nums mt-0.5">{valor}</dd>
            </div>
          ))}
        </dl>
      )}
      <div>
        {c.lawyers.map((p) => {
          const tarefas = [
            ...(p.tasks ?? []).map((t, i) => ({ id: `f${i}`, nome: t.taskName, data: t.completedAt ? dataBR(t.completedAt) : "", h: horas(t.hours), prevista: false })),
            ...(p.provisionTasks ?? []).map((t, i) => ({ id: `p${i}`, nome: t.taskName, data: `prazo ${dataBR(t.dueOn)}`, h: t.hours ? horas(t.hours) : "sem estimativa", prevista: true })),
          ];
          const linha = (
            <span className="flex-1 min-w-0 grid grid-cols-[minmax(0,1fr)_auto_auto] md:grid-cols-[minmax(0,1fr)_110px_84px_104px] gap-x-6 text-[13px]">
              <span translate="no" className="text-foreground truncate" title={`${reais(p.hourlyRate)} por hora`}>{p.name}</span>
              <span className="hidden md:block text-right text-muted-foreground tabular-nums">{p.horasProvisionadas ? `+${horas(p.horasProvisionadas)} previstas` : ""}</span>
              <span className="text-right tabular-nums text-foreground">{horas(p.hours)}</span>
              <span className="text-right tabular-nums text-foreground">{reais(p.value)}</span>
            </span>
          );
          if (!tarefas.length) return <div key={p.name} className="flex gap-3 py-1.5 pl-[26px]">{linha}</div>;
          return (
            <details key={p.name} className="group/pessoa">
              <summary className={cn("flex items-center gap-3 py-1.5 cursor-pointer list-none [&::-webkit-details-marker]:hidden", FOCO)}>
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-muted-foreground transition-transform group-open/pessoa:rotate-90" />{linha}
              </summary>
              <ul className="pl-[26px] pb-3">
                {tarefas.map((t) => (
                  <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_96px_104px] gap-x-6 py-1 text-[13px] text-muted-foreground">
                    <span>{t.nome || "Sem descrição"}{t.prevista && <span className="italic"> (prevista)</span>}</span>
                    <span className="hidden md:block text-right tabular-nums">{t.data}</span>
                    <span className="text-right tabular-nums">{t.h}</span>
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </div>
      <Acao icone={ListChecks} onClick={onAsana}>Tarefas no Asana</Acao>
    </div>
  );
}

export default Dashboard;
