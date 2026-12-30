import { useMemo, useState, useRef, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MessageCircle, RefreshCw, Send, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Acao, FOCO, Numero, Numeros, Titulo, TITULO, type LinhaNumero } from "@/components/minimal";
import { useAuth } from "@/contexts/AuthContext";
import { dataBR, diaDaSemana, hojeSP, saudacao } from "@/lib/datas";
import { cn } from "@/lib/utils";
import { useCarteiraData } from "@/hooks/use-carteira-data";
import { useProspeccaoData } from "@/hooks/use-prospeccao-data";
import { useRegistrosData } from "@/hooks/use-registros-data";
import { supabase } from "@/integrations/supabase/client";
import type { ClientData, DashboardData } from "@/lib/data-parser";
import { mesDosDados } from "@/lib/month-progress";
import { proximosPrazos, RECORTE, resumirCarteira, type DiaDePrazo } from "@/lib/carteira-resumo";
import { avisosDaCopia, useCopia } from "@/lib/copia";
import { emLista, ultimaLeitura } from "@/lib/inicio";
import { nomeCurto } from "@/lib/nomes";
import { calcularFluxo } from "@/lib/saude-pipeline";
import { useDecisoesAbertas, usePermissoes } from "@/lib/processos/dados";
import { semanaPassada, usePrazoContratos } from "@/lib/processos/medidas";
import { atualizarTudo, useAtualizacao } from "@/lib/atualizar-tudo";
import { responderPergunta } from "@/lib/assistant-rules";
import { dadosParaIA } from "@/lib/assistente-dados";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
interface SistemaHomeProps {
  dashboardData: DashboardData | null;
  lastUpdated: Date | null;
}

export default function SistemaHome({ dashboardData, lastUpdated }: SistemaHomeProps) {
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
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
  const { projetos, historico, carregando: lendoCarteira } = useCarteiraData();
  const registrosParados = registrosData?.registros.filter((r) => r.aberto && r.diasCiclo > 30).length ?? 0;
  const fullName = user?.user_metadata?.name || (user?.email || "").split("@")[0].split(".")[0];
  const greetingName = fullName ? fullName.trim().split(/\s+/)[0].replace(/^\w/, (c: string) => c.toUpperCase()) : "";

  const { veTudo } = usePermissoes();
  const contratos = usePrazoContratos();
  const decisoes = useDecisoesAbertas(veTudo);
  const copia = useCopia(isAdmin);
  const prospeccao = { total: prospeccaoData?.resumo.total ?? 0, semMotivo: prospeccaoData?.resumo.semMotivo ?? 0 };

  // Quem está em alerta, de quem mais usou para quem menos usou: a mesma regra da tela de recorrentes
  const credito = useMemo(() => {
    const comCredito = (dashboardData?.clients ?? []).filter((c) => c.creditUsage), soma = (f: (u: NonNullable<ClientData["creditUsage"]>) => number) => comCredito.reduce((t, c) => t + f(c.creditUsage!), 0);
    const alerta = comCredito.filter((c) => c.creditUsage!.isCritical).sort((a, b) => b.creditUsage!.percentualUsado - a.creditUsage!.percentualUsado), total = soma((u) => u.valorCredito);
    return { alerta, uso: total > 0 ? Math.round((soma((u) => u.valorConsumido) / total) * 100) : null };
  }, [dashboardData]);
  const recorrentes = { contratos: dashboardData?.clients.length ?? 0, emAlerta: credito.alerta.length, clientesAlerta: credito.alerta.map((c) => c.project) };
  const { corrente, indice, progresso } = mesDosDados(dashboardData?.mes, lastUpdated);

  const carteira = useMemo(() => {
    const pontuais = projetos.filter((p) => !p.continuo);
    return { ...resumirCarteira(projetos), atrasadosSemNinguem: pontuais.filter(RECORTE.atrasadoSemNinguem).length, semDonoNemNinguem: pontuais.filter(RECORTE.semDonoNemNinguem).length,
      prazos: proximosPrazos(pontuais, hojeSP()).slice(0, 8) };
  }, [projetos]);
  const antes = useMemo(() => semanaPassada(historico), [historico]);
  // O dia mais cheio, e se ele pesa em uma pessoa só: dá tempo de dividir antes de chegar
  const { prazos } = carteira, pico = prazos.reduce<DiaDePrazo | null>((m, p) => (!m || p.n > m.n ? p : m), null);
  const concentrado = veTudo && pico?.quem && pico.dele >= 10 && pico.dele > pico.n / 2 ? pico : null;
  const leads = useMemo(() => (prospeccaoData ? calcularFluxo(prospeccaoData.items) : null), [prospeccaoData]);
  // Enquanto lê, reticências; se não deu para ler, um traço. Zero só aparece quando é zero mesmo
  const lido = (lendo: boolean, tem: boolean, v: number | string) => (lendo ? "…" : tem ? v : "—"), temCarteira = projetos.length > 0;

  // No começo do mês ainda há poucas entregas: o número é o do mês que fechou, e a tela diz qual
  const prazo = contratos.data, prazoDeOutroMes = !!prazo?.mes && prazo.mes !== hojeSP().slice(0, 7);
  const antesDoPrazo = prazo?.antes?.split(": "); // "nov: 75%"
  const era = (n: number) => (n === 1 ? "era" : "eram");

  // Um número de cada frente, na ordem do menu
  const frentes = [
    { nome: "Prospecção", para: "/prospeccao", valor: lido(lendoProspeccao, !!leads, leads?.entradas30 ?? 0), rotulo: leads?.entradas30 === 1 ? "lead novo em 30 dias" : "leads novos em 30 dias",
      apoio: leads ? `antes ${era(Math.round(leads.mediaEntradasAnterior))} ${Math.round(leads.mediaEntradasAnterior)} por mês` : undefined },
    { nome: "Projetos", para: "/carteira?situacao=atrasado", valor: lido(lendoCarteira, temCarteira, carteira.atrasados), alerta: carteira.atrasados > 0, rotulo: temCarteira ? `atrasados, de ${carteira.total} abertos` : "atrasados",
      apoio: antes && temCarteira ? `${era(antes.atrasados)} ${antes.atrasados} há ${antes.dias} dias` : undefined },
    { nome: "Clientes recorrentes", para: "/recorrentes", valor: lido(false, credito.uso !== null, `${credito.uso}%`), alerta: (credito.uso ?? 0) >= 100, rotulo: "do crédito usado",
      apoio: credito.uso === null ? undefined : corrente ? `${Math.round(progresso.percentElapsed)}% do mês já passou` : `em ${MESES[indice]}, mês encerrado` },
    { nome: "Contratos", para: "/indicadores", valor: lido(contratos.isLoading, !!prazo?.valor, prazo?.valor ?? ""), rotulo: `entregues em até 5 dias úteis${prazoDeOutroMes ? `, em ${MESES[+prazo!.mes!.slice(5) - 1]}` : ""}`,
      apoio: antesDoPrazo ? `eram ${antesDoPrazo[1]} em ${MESES.find((m) => m.startsWith(antesDoPrazo[0]))}` : undefined },
  ];

  // Só entra o que pede ação e leva a algum lugar; zero não ocupa linha. O mais urgente primeiro.
  // Parte que não deu para ler continua na lista, com um traço: sumir pareceria que está tudo certo
  const daCarteira = (n: number) => (lendoCarteira ? "…" : temCarteira ? n : null), alertas = credito.alerta.map((c) => `${c.project} ${Math.round(c.creditUsage!.percentualUsado)}%`), comAlguem = carteira.semDono - carteira.semDonoNemNinguem;
  const pendencias = ([
    { valor: daCarteira(carteira.atrasadosSemNinguem), texto: "projetos atrasados, sem ninguém na tarefa", para: "/carteira?situacao=atrasado_sem_ninguem", urgente: true, ajuda: "A tarefa vencida está sem responsável, ou com quem saiu do escritório" },
    { valor: dashboardData ? alertas.length : null, texto: "clientes recorrentes com crédito em alerta", para: "/recorrentes", urgente: true, apoio: emLista(alertas, alertas.slice(0, 3).join(", ").length > 48 ? 2 : 3), ajuda: "Acima do crédito ou perto de esgotar" },
    ...avisosDaCopia(copia.data),
    { valor: daCarteira(carteira.semDonoNemNinguem), texto: "projetos sem dono e sem ninguém na tarefa", para: "/carteira?situacao=sem_dono_nem_ninguem", apoio: comAlguem ? `outros ${comAlguem} sem dono têm alguém na tarefa` : undefined, ajuda: "Não têm tarefa pendente, ou ela está sem responsável ou com quem saiu do escritório" },
    { valor: daCarteira(carteira.parados), texto: "projetos parados, sem próximo passo com data", para: "/carteira?situacao=parado" },
    { valor: lendoRegistros ? "…" : registrosData ? registrosParados : null, texto: "registros na junta há mais de 30 dias", para: "/indicadores?ver=registros" },
    { valor: decisoes, texto: decisoes === 1 ? "decisão de processo em aberto" : "decisões de processo em aberto", para: "/processos/decisoes" },
    { valor: lendoProspeccao ? "…" : prospeccaoData ? prospeccao.semMotivo : null, texto: "prospecções encerradas sem motivo", para: "/prospeccao" },
  ] as LinhaNumero[]).filter((l) => l.valor !== 0).map((l) => ({ ...l, urgente: l.urgente && l.valor !== null && l.valor !== "…" }));

  const lendo = lendoCarteira || lendoRegistros || lendoProspeccao;
  const leitura = ultimaLeitura([["Clientes recorrentes", lastUpdated], ["Projetos", projetos.reduce<string | null>((m, p) => (!m || p.sincronizado_em < m ? p.sincronizado_em : m), null)],
    ["Registros na junta", registrosData?.generatedAt], ["Prospecção", prospeccaoData?.generatedAt]]);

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

  return (
    <AppShell>
      <div className="max-w-[1120px] mx-auto pt-4 space-y-9">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h1 className={TITULO}>{saudacao()}{greetingName ? `, ${greetingName}` : ""}</h1>
            <p role="status" className={cn("text-[13px] mt-1.5", atualizacao.resultado?.erro ? "text-destructive dark:text-red-400" : "text-muted-foreground")}>
              {atualizacao.rodando ? `Lendo o Asana, ${atualizacao.feitas} de ${atualizacao.total} partes prontas. Você pode usar o painel enquanto isso.`
                : atualizacao.resultado ? atualizacao.resultado.texto
                : lendo ? "\u00a0" : leitura}
            </p>
          </div>
          <div className="flex gap-5">
            <Acao icone={RefreshCw} onClick={atualizarTudo} disabled={atualizacao.rodando} girando={atualizacao.rodando}>{atualizacao.rodando ? "Atualizando" : "Atualizar"}</Acao>
            <Acao icone={MessageCircle} onClick={() => setChatOpen((v) => !v)}>Assistente</Acao>
          </div>
        </header>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-9">
          {frentes.map(({ nome, para, ...n }) => (
            <section key={nome} aria-label={nome}>
              <Titulo>{nome}</Titulo>
              <div className="mt-4"><Numero {...n} para={para} /></div>
            </section>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-12 items-start">
          <section className="lg:pr-8">
            <Titulo>Pede atenção</Titulo>
            {pendencias.length > 0 ? <Numeros itens={pendencias} />
              : <p role="status" className="mt-3 text-sm text-muted-foreground">Nada pendente.</p>}
          </section>
          {prazos.length > 0 && (
            <section>
              <Titulo>Próximos prazos <span className="font-normal text-muted-foreground">projetos por dia</span></Titulo>
              <ul className="mt-2.5">{prazos.map(({ dia, n }) => (
                <li key={dia}>
                  <Link to={`/carteira?dia=${dia}`} title="Ver os projetos com passo marcado para este dia" className={cn("group grid grid-cols-[72px_1fr_28px] items-center gap-4 py-2.5", FOCO, "rounded-none")}>
                    <span className="text-[13px] text-foreground group-hover:underline underline-offset-4 decoration-border">{diaDaSemana(dia)}</span>
                    <span className="flex h-1.5" aria-hidden><span className={dia === pico!.dia ? "bg-foreground/60" : "bg-foreground/20"} style={{ width: `${(n / pico!.n) * 100}%` }} /></span>
                    <span className="text-[13px] tabular-nums text-right text-foreground">{n}</span>
                  </Link>
                </li>
              ))}</ul>
              {concentrado && <p className="mt-2 text-[13px] text-muted-foreground">{concentrado.dele} dos {concentrado.n} prazos de {concentrado.dia === hojeSP() ? "hoje" : dataBR(concentrado.dia).slice(0, 5)} são com {nomeCurto(concentrado.quem!)}</p>}
            </section>
          )}
        </div>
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
