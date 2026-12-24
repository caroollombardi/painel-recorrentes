import { useMemo, useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, MessageCircle, RefreshCw, Send, X } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { AppShell } from "@/components/layout/AppShell";
import { Acao, Escolha, FOCO, Numero, Titulo } from "@/components/minimal";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { useCarteiraData } from "@/hooks/use-carteira-data";
import { useProspeccaoData } from "@/hooks/use-prospeccao-data";
import { useRegistrosData } from "@/hooks/use-registros-data";
import { useMonthlySnapshots } from "@/hooks/use-monthly-snapshots";
import { supabase } from "@/integrations/supabase/client";
import { DashboardData } from "@/lib/data-parser";
import { mesDosDados } from "@/lib/month-progress";
import { atualizarTudo, useAtualizacao } from "@/lib/atualizar-tudo";
import { responderPergunta } from "@/lib/assistant-rules";
import { dadosParaIA } from "@/lib/assistente-dados";

interface SistemaHomeProps {
  dashboardData: DashboardData | null;
  lastUpdated: Date | null;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function comparaContratos(atual: number, anterior: number, mes: string): string {
  const d = atual - anterior;
  if (d === 0) return `igual a ${mes}`;
  return `${d > 0 ? "+" : ""}${d} contrato${Math.abs(d) !== 1 ? "s" : ""} vs. ${mes}`;
}

function timeAgo(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h}h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "há 1 dia" : `há ${d} dias`;
}

export default function SistemaHome({ dashboardData, lastUpdated }: SistemaHomeProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const atualizacao = useAtualizacao();
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; text: string }[]>([
    { role: "assistant", text: "Oi! Pergunte sobre clientes, projetos, horas ou prospecção." },
  ]);
  const [pensando, setPensando] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { data: prospeccaoData, isLoading: lendoProspeccao } = useProspeccaoData();
  const { data: registrosData, isLoading: lendoRegistros } = useRegistrosData();
  const { projetos, carregando: lendoCarteira } = useCarteiraData();
  const registrosParados = registrosData?.registros.filter((r) => r.aberto && r.diasCiclo > 30).length ?? 0;
  // Mesmas regras da tela Carteira: só projetos pontuais
  const projetosAbertos = useMemo(() => {
    const p = projetos.filter((x) => !x.continuo);
    return {
      total: p.length,
      clientes: new Set(p.map((x) => x.cliente)).size,
      atrasados: p.filter((x) => x.situacao === "atrasado").length,
      semDono: p.filter((x) => !x.dono || x.dono_saiu).length,
      parados: p.filter((x) => x.situacao === "sem_tarefa" || x.situacao === "sem_data").length,
    };
  }, [projetos]);
  const { snapshots } = useMonthlySnapshots();
  const [serie, setSerie] = useState<"valor" | "horas" | "clientes">("valor");
  const [periodo, setPeriodo] = useState<3 | 6 | 0>(6); // 0 = todo o histórico

  const fullName = user?.user_metadata?.name || (user?.email || "").split("@")[0].split(".")[0];
  const greetingName = fullName ? fullName.trim().split(/\s+/)[0].replace(/^\w/, (c: string) => c.toUpperCase()) : "";

  const greetingWord = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Bom dia";
    if (hour < 18) return "Boa tarde";
    return "Boa noite";
  })();

  // --- Números reais por módulo ---
  const recorrentes = useMemo(() => {
    const contratos = dashboardData?.clients.length ?? 0;
    const clientesAlerta = (dashboardData?.clients ?? [])
      .filter((c) => c.creditUsage?.isCritical)
      .map((c) => c.project);
    // clientsAtCritical já inclui quem estourou: somar os dois contava o mesmo cliente duas vezes.
    // A lista usa os limites configurados hoje, a mesma regra da tela de recorrentes.
    return { contratos, emAlerta: clientesAlerta.length, clientesAlerta };
  }, [dashboardData]);

  const historico = useMemo(() => {
    const ordenados = [...snapshots].sort((a, b) => (a.year - b.year) || (a.month - b.month));
    const recorte = periodo === 0 ? ordenados : ordenados.slice(-periodo);
    return recorte.map((s) => ({
      mes: `${MESES[s.month - 1]}/${String(s.year).slice(2)}`,
      horas: Math.round(s.total_horas),
      valor: Math.round(s.total_valor),
      clientes: (s.client_data ?? []).length,
    }));
  }, [snapshots, periodo]);

  // O último snapshot pode ser do mês corrente, que ainda não fechou.
  // Comparar mês pela metade com mês fechado sempre mostra queda.
  const mesCorrenteAberto = useMemo(() => {
    const ultimo = [...snapshots].sort((a, b) => (a.year - b.year) || (a.month - b.month)).at(-1);
    if (!ultimo) return false;
    const hoje = new Date();
    return ultimo.month === hoje.getMonth() + 1 && ultimo.year === hoje.getFullYear();
  }, [snapshots]);

  const variacao = useMemo(() => {
    const fechados = mesCorrenteAberto ? historico.slice(0, -1) : historico;
    if (fechados.length < 2) return null;
    const campo = serie;
    const atual = fechados.at(-1)![campo];
    const anterior = fechados.at(-2)![campo];
    if (!anterior) return null;
    return {
      pct: Math.round(((atual - anterior) / anterior) * 1000) / 10,
      mes: fechados.at(-1)!.mes,
    };
  }, [historico, serie, mesCorrenteAberto]);

  const prospeccao = useMemo(() => ({
    total: prospeccaoData?.resumo.total ?? 0,
    semMotivo: prospeccaoData?.resumo.semMotivo ?? 0,
  }), [prospeccaoData]);

  // Mês anterior fechado, para dar régua aos números do mês corrente.
  // Na virada, até a primeira atualização, os números ainda são do mês que passou.
  const { chave: mesChave, ano: mesAno, indice: mesIndice, corrente } = mesDosDados(dashboardData?.mes, lastUpdated);
  const mesAnterior = useMemo(() => {
    const ultimo = [...snapshots].sort((a, b) => (a.year - b.year) || (a.month - b.month))
      .filter((s) => `${s.year}-${String(s.month).padStart(2, "0")}` < mesChave).at(-1);
    if (!ultimo) return null;
    return { mes: MESES[ultimo.month - 1], horas: Math.round(ultimo.total_horas), valor: Math.round(ultimo.total_valor) };
  }, [snapshots, mesChave]);

  // Como a carteira estava no último dia do mês anterior. Só é possível
  // porque cliente_contratos guarda vigência: dá para perguntar ao banco
  // "o que valia naquela data" em vez de assumir que nada mudou.
  const [carteiraAnterior, setCarteiraAnterior] = useState<{ contratos: number; credito: number } | null>(null);

  useEffect(() => {
    const data = new Date(Date.UTC(mesAno, mesIndice, 0)).toISOString().slice(0, 10);

    (supabase as any)
      .from("cliente_contratos")
      .select("valor_mensal, multiplicador_credito, vigencia_inicio, vigencia_fim, clientes!inner(ativo)")
      .lte("vigencia_inicio", data)
      .or(`vigencia_fim.is.null,vigencia_fim.gte.${data}`)
      .then(({ data: linhas, error }: { data: any[] | null; error: unknown }) => {
        if (error || !linhas) return;
        const validos = linhas.filter((l) => l.clientes?.ativo);
        setCarteiraAnterior({
          contratos: validos.length,
          credito: validos.reduce((t, l) => t + Number(l.valor_mensal) * Number(l.multiplicador_credito), 0),
        });
      });
  }, [mesAno, mesIndice]);

  const pctAnterior = useMemo(() => {
    if (!mesAnterior || !carteiraAnterior || carteiraAnterior.credito <= 0) return null;
    return Math.round((mesAnterior.valor / carteiraAnterior.credito) * 100);
  }, [mesAnterior, carteiraAnterior]);

  // Carteira mensal: os três números que respondem "como estamos agora".
  // Vêm da mesma fonte do painel de recorrentes, para não divergir dele.
  const carteira = useMemo(() => {
    const comContrato = (dashboardData?.clients ?? []).filter((c) => c.creditUsage);
    const mensalidades = comContrato.reduce((soma, c) => soma + (c.creditUsage!.valorPago ?? 0), 0);
    const horasMes = comContrato.reduce((soma, c) => soma + (c.horasMensal ?? 0), 0);
    const creditoTotal = comContrato.reduce((soma, c) => soma + (c.creditUsage!.valorCredito ?? 0), 0);
    const consumido = comContrato.reduce((soma, c) => soma + (c.creditUsage!.valorConsumido ?? 0), 0);
    return {
      mensalidades,
      credito: creditoTotal,
      contratos: comContrato.length,
      horasMes,
      consumoPct: creditoTotal > 0 ? Math.round((consumido / creditoTotal) * 100) : 0,
    };
  }, [dashboardData]);

  // Quem está mais perto de estourar. É a resposta ao "19 em alerta":
  // o número sozinho não diz em quem mexer.
  const proximosDoLimite = useMemo(() => {
    return (dashboardData?.clients ?? [])
      .filter((c) => c.creditUsage)
      .map((c) => ({
        nome: c.project,
        pct: Math.round(c.creditUsage!.percentualUsado),
        horas: c.horasMensal,
      }))
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 6);
  }, [dashboardData]);
  const maiorConsumo = Math.max(100, ...proximosDoLimite.map((c) => c.pct));

  // Só entra o que pede ação e leva a algum lugar. null = ainda lendo; zero some da lista.
  const pendencias = ([
    { texto: "projetos atrasados", n: lendoCarteira ? null : projetosAbertos.atrasados, destino: "/carteira?situacao=atrasado", urgente: true },
    { texto: "clientes mensais com crédito em alerta", n: recorrentes.emAlerta, destino: "/recorrentes", urgente: true },
    { texto: "projetos sem dono", n: lendoCarteira ? null : projetosAbertos.semDono, destino: "/carteira?situacao=sem_dono" },
    { texto: "projetos parados, sem próximo passo com data", n: lendoCarteira ? null : projetosAbertos.parados, destino: "/carteira?situacao=parado" },
    { texto: "registros na junta há mais de 30 dias", n: lendoRegistros ? null : registrosParados, destino: "/registros" },
    { texto: "prospecções encerradas sem motivo", n: lendoProspeccao ? null : prospeccao.semMotivo, destino: "/prospeccao" },
  ] as { texto: string; n: number | null; destino: string; urgente?: boolean }[]).filter((p) => p.n !== 0);

  useEffect(() => {
    if (chatOpen) messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, chatOpen, pensando]);

  // Pergunta para a IA. Enquanto a chave não existe na Vercel, valem as respostas fixas.
  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const pergunta = chatInput.trim();
    if (!pergunta || pensando) return;
    const conversa = [...messages, { role: "user" as const, text: pergunta }];
    setMessages(conversa);
    setChatInput("");
    setPensando(true);
    let resposta: string;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const r = await fetch("/api/assistente", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({
          mensagens: conversa.map((m) => ({ role: m.role, content: m.text })),
          dados: dadosParaIA({
            recorrentes: dashboardData, recorrentesEm: lastUpdated, projetos, prospeccao: prospeccaoData,
            registrosParados: registrosData ? registrosParados : null,
          }),
        }),
      });
      const j = await r.json();
      if (j.ok) resposta = j.texto;
      else if (j.desligado) {
        resposta = responderPergunta(pergunta, {
          recorrentes,
          prospeccao: { total: prospeccao.total, semMotivo: prospeccao.semMotivo, porResponsavel: prospeccaoData?.porResponsavel ?? {} },
        });
      } else resposta = j.erro || "Não consegui responder agora.";
    } catch {
      resposta = "Não consegui responder agora. Confira a conexão e tente de novo.";
    }
    setMessages((m) => [...m, { role: "assistant", text: resposta }]);
    setPensando(false);
  };

  const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  const formatar = (v: number) => (serie === "valor" ? reais(v) : serie === "horas" ? `${v}h` : `${v} clientes`);

  return (
    <AppShell>
      <div className="max-w-[1120px] mx-auto pt-4 pb-10 space-y-12">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h1 className="text-2xl font-display font-semibold tracking-tight text-foreground">
              {greetingWord}{greetingName ? `, ${greetingName}` : ""}
            </h1>
            <p role="status" className={cn("text-[13px] mt-1.5", atualizacao.resultado?.erro ? "text-destructive dark:text-red-400" : "text-muted-foreground")}>
              {atualizacao.rodando ? `Lendo o Asana, ${atualizacao.feitas} de ${atualizacao.total} partes prontas. Você pode usar o painel enquanto isso.`
                : atualizacao.resultado ? atualizacao.resultado.texto
                : lastUpdated ? `Horas e créditos dos mensais atualizados ${timeAgo(lastUpdated).toLowerCase()}` : "Os clientes recorrentes ainda não foram lidos"}
            </p>
          </div>
          <div className="flex gap-5">
            <Acao icone={RefreshCw} onClick={atualizarTudo} disabled={atualizacao.rodando} girando={atualizacao.rodando}>{atualizacao.rodando ? "Atualizando" : "Atualizar"}</Acao>
            <Acao icone={MessageCircle} onClick={() => setChatOpen((v) => !v)}>Assistente</Acao>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-x-8 gap-y-10">
          {carteira.contratos > 0 && (
            <section className="lg:col-span-3">
              <Titulo>Projetos mensais recorrentes</Titulo>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-8 mt-5">
              <Numero rotulo="Mensalidades" valor={reais(carteira.mensalidades)} onClick={() => navigate("/recorrentes")}
                ajuda={`Crédito contratado: ${reais(carteira.credito)}`}
                apoio={carteiraAnterior && mesAnterior ? comparaContratos(carteira.contratos, carteiraAnterior.contratos, mesAnterior.mes) : `${carteira.contratos} contratos`} />
              <Numero rotulo={corrente ? "Horas no mês" : `Horas em ${MESES[mesIndice]}`} valor={`${carteira.horasMes.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}h`} onClick={() => navigate("/recorrentes")}
                ajuda="Horas trabalhadas nos clientes mensais"
                apoio={mesAnterior ? `${mesAnterior.mes} fechou em ${mesAnterior.horas}h` : undefined} />
              <Numero rotulo="Crédito consumido" valor={`${carteira.consumoPct}%`} alerta={carteira.consumoPct >= 100} onClick={() => navigate("/recorrentes")}
                ajuda="Quanto do crédito contratado no mês já foi usado"
                apoio={pctAnterior !== null && mesAnterior ? `${mesAnterior.mes} fechou em ${pctAnterior}%` : undefined} />
              </div>
            </section>
          )}
          {(lendoCarteira || projetosAbertos.total > 0) && (
            <section>
              <Titulo>Todos os clientes</Titulo>
              <div className="mt-5">
            <Numero rotulo="Projetos em aberto" valor={lendoCarteira ? "…" : projetosAbertos.total} onClick={() => navigate("/carteira")}
              ajuda="Projetos pontuais de todos os clientes, sem os contínuos"
              apoio={lendoCarteira ? undefined : `${projetosAbertos.clientes} clientes`} />
              </div>
            </section>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-16 gap-y-12 items-start">
          <section>
            <Titulo>Pede atenção</Titulo>
            <div className="mt-2">
              {!pendencias.length && <p className="text-sm text-muted-foreground py-3">Nada pendente.</p>}
              {pendencias.map((p) => (
                <button key={p.destino} onClick={() => navigate(p.destino)} disabled={p.n === null}
                  className={cn("group w-full flex items-center gap-4 py-2.5 text-left border-b border-border/60", FOCO, "rounded-none")}>
                  <span className={cn("w-9 text-right text-base font-semibold tabular-nums", p.n === null ? "text-muted-foreground" : p.urgente ? "text-destructive dark:text-red-400" : "text-foreground")}>{p.n ?? "…"}</span>
                  <span className="flex-1 min-w-0 text-sm text-foreground group-enabled:group-hover:underline underline-offset-4 decoration-border">{p.texto}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                </button>
              ))}
            </div>
          </section>

          {proximosDoLimite.length > 0 && (
            <section>
              <Titulo>Crédito mais usado <span className="font-normal text-muted-foreground">nos mensais recorrentes</span></Titulo>
              <div className="mt-3">
                {proximosDoLimite.map((c) => (
                  <button key={c.nome} onClick={() => navigate("/recorrentes")}
                    title={`${c.horas.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}h no mês. Em vermelho, o que passou de 100%`}
                    aria-label={`${c.nome}, ${c.pct}% do crédito usado`}
                    className={cn("group w-full grid grid-cols-[minmax(0,150px)_1fr_44px] items-center gap-4 py-2 text-left", FOCO)}>
                    <span className="text-[13px] text-foreground truncate group-hover:underline underline-offset-4 decoration-border">{c.nome}</span>
                    <span className="flex h-1.5" aria-hidden>
                      <span className="bg-foreground/20" style={{ width: `${(Math.min(c.pct, 100) / maiorConsumo) * 100}%` }} />
                      <span className="bg-destructive dark:bg-red-400" style={{ width: `${(Math.max(c.pct - 100, 0) / maiorConsumo) * 100}%` }} />
                    </span>
                    <span className={cn("text-[13px] tabular-nums text-right", c.pct > 100 ? "text-destructive dark:text-red-400" : "text-muted-foreground")}>{c.pct}%</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        {historico.length > 1 && (
          <section>
            <Titulo>Histórico dos clientes recorrentes</Titulo>
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 mt-4">
              <div className="flex gap-6" role="group" aria-label="Série do gráfico">
                {([["valor", "Valor consumido"], ["horas", "Horas"], ["clientes", "Clientes"]] as const).map(([id, rotulo]) => (
                  <button key={id} onClick={() => setSerie(id)} aria-pressed={serie === id}
                    className={cn("text-sm pb-1 border-b-2 transition-colors", FOCO,
                      serie === id ? "font-semibold text-foreground border-primary" : "text-muted-foreground border-transparent hover:text-foreground", "rounded-none")}>{rotulo}</button>
                ))}
              </div>
              <Escolha rotulo="Período" valor={periodo === 6 ? "" : String(periodo)} vazio="6 meses" padrao="6 meses"
                onChange={(x) => setPeriodo(x === "" ? 6 : (Number(x) as 3 | 0))} opcoes={[["3", "3 meses"], ["0", "Todo o histórico"]]} />
            </div>
            {variacao && (
              <p className="text-[13px] text-muted-foreground mt-2">
                {variacao.pct >= 0 ? "+" : ""}{variacao.pct.toLocaleString("pt-BR")}% em {variacao.mes} contra o mês anterior{mesCorrenteAberto && ". O mês atual ainda não fechou"}
              </p>
            )}
            <div className="h-[180px] mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={historico} margin={{ top: 12, right: 24, left: 0, bottom: 0 }}>
                  <XAxis dataKey="mes" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis tickCount={3} tickLine={false} axisLine={false} width={56} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    tickFormatter={(v: number) => (serie === "valor" ? `${Math.round(v / 1000)}\u00a0mil` : serie === "horas" ? `${v}h` : `${v}`)} />
                  <Tooltip formatter={(v: number) => [formatar(v), ""]} separator=""
                    contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" }} />
                  <Line type="linear" dataKey={serie} stroke="hsl(var(--foreground))" strokeWidth={1.5} dot={{ r: 2.5, fill: "hsl(var(--foreground))", strokeWidth: 0 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}
      </div>

      {chatOpen && (
        <div className="fixed bottom-6 right-6 w-80 sm:w-96 bg-card border border-border rounded-xl shadow-lg flex flex-col z-20" style={{ height: 420 }}>
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <p className="text-sm font-medium text-foreground">Assistente do painel</p>
            <button onClick={() => setChatOpen(false)} aria-label="Fechar">
              <X className="w-4 h-4 text-muted-foreground" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {messages.map((m, i) => (
              <div key={i} className={`text-sm whitespace-pre-line ${m.role === "user" ? "text-right" : "text-left"}`}>
                <span
                  className={`inline-block px-3 py-2 rounded-lg max-w-[85%] ${
                    m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                  }`}
                >
                  {m.text}
                </span>
              </div>
            ))}
            {pensando && <p role="status" className="text-sm text-muted-foreground">Consultando os dados…</p>}
            <div ref={messagesEndRef} />
          </div>
          <form onSubmit={handleAsk} className="flex items-center gap-2 p-3 border-t border-border">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Pergunte sobre os dados..."
              className="flex-1 h-9 px-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <button type="submit" aria-label="Enviar" className="w-9 h-9 rounded-lg bg-primary hover:bg-primary/90 flex items-center justify-center shrink-0">
              <Send className="w-4 h-4 text-white" />
            </button>
          </form>
        </div>
      )}
    </AppShell>
  );
}
