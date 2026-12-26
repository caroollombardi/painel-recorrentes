import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FileDown, Plus, Search } from "lucide-react";
import { Acao, FOCO, Numeros, Pagina, Titulo, type LinhaNumero } from "@/components/minimal";
import { dataBR, NovoProcesso, revisaoVencida, TelaHub, textoStatus } from "@/components/processos/comum";
import { useToast } from "@/hooks/use-toast";
import type { DashboardData } from "@/lib/data-parser";
import { linkDoAchado, useBusca } from "@/lib/processos/busca";
import { mensagem, useHub, usePermissoes, type ProcessoLista } from "@/lib/processos/dados";
import { useMedidas } from "@/lib/processos/medidas";
import { emLista } from "@/lib/processos/retorno";
import { concentracao, emQuePe, etapasSemProcesso, porProcesso, porQuem, pronto, reais, semResposta } from "@/lib/processos/situacao";
import { STATUS_SUGESTAO } from "@/lib/processos/tipos";
import { cn } from "@/lib/utils";

const GRUPO = { processo: "Processos", atividade: "Atividades", documento: "Documentos" };

export default function HubInicio({ mensais }: { mensais: DashboardData | null }) {
  const hub = useHub();
  const navegar = useNavigate();
  const { edita, veTudo } = usePermissoes();
  const { toast } = useToast();
  const [novo, setNovo] = useState(false), [gerando, setGerando] = useState(false);
  const [q, setQ] = useState("");
  const { achados, falhou } = useBusca(q);

  const ativos = hub.processos.filter((p) => !p.arquivado_em), todos = reais(hub.processos);
  const conta = (f: (p: ProcessoLista) => boolean) => todos.filter(f).length;
  const { medidas, lendo } = useMedidas(mensais, veTudo && !hub.semTabelas);

  const pl = (n: number, um: string, varios: string) => ({ valor: n, texto: n === 1 ? `processo ${um}` : `processos ${varios}` });
  // Só entra na lista o que existe de verdade: zero não ocupa lugar
  const linhas = (l: (LinhaNumero | false | null)[]) => l.filter((x): x is LinhaNumero => !!x && x.valor !== 0);
  const biblioteca = (filtro: string) => `/processos/biblioteca?${filtro}`;
  const decisoes = semResposta(hub.decisoes, hub.processos), quens = porQuem(decisoes);
  const falta = linhas([
    ...quens.map((x) => ({ valor: x.n, texto: x.quem, lado: x.ate ? `até ${dataBR(x.ate).slice(0, 5)}` : undefined, para: `/processos/decisoes?quem=${encodeURIComponent(x.quem)}` })),
    { ...pl(conta((p) => p.aberta?.status === "aprovacao"), "aguardando aprovação", "aguardando aprovação"), para: biblioteca("status=aprovacao") },
    { ...pl(hub.temDecisoes ? conta(pronto) : 0, "pronto para aprovar", "prontos para aprovar"), para: biblioteca("falta=pronto"), ajuda: "Têm responsável e nenhuma pergunta em aberto" },
    { ...pl(conta((p) => p.sugestoes.some((s) => s.status === "nova")), "com sugestão para responder", "com sugestão para responder"), para: biblioteca("falta=sugestao") },
  ]);
  const dono = concentracao(hub.quemFaz), vazias = etapasSemProcesso(hub.macros, hub.processos), temCobertura = hub.processos.some((p) => p.substituto_id !== undefined);
  const riscos = linhas([
    { ...pl(conta(revisaoVencida), "com a revisão vencida", "com a revisão vencida"), para: biblioteca("falta=revisao"), urgente: true },
    dono && { valor: `${dono.pct}%`, texto: `dos passos dependem de ${dono.quem}, em ${dono.processos} processos`, ajuda: `${dono.passos} de ${dono.total} passos` },
    { valor: todos.length ? vazias.length : 0, texto: `${vazias.length === 1 ? "etapa do cliente sem processo" : "etapas do cliente sem processo"}: ${emLista(vazias.map((m) => m.nome))}`, para: "/processos/cadeia" },
    { ...pl(conta((p) => !p.responsavel_id), "sem responsável", "sem responsável"), para: biblioteca("falta=responsavel") },
    temCobertura && { ...pl(conta((p) => !p.substituto_id), "sem ninguém para cobrir uma ausência", "sem ninguém para cobrir uma ausência"), para: biblioteca("falta=cobertura") },
  ]);
  const semMedida = todos.filter((p) => !medidas.some((m) => m.processo === p.id)).length;
  const resumo = async () => {
    const alvo = quens.find((x) => /^s[oó]ci/i.test(x.quem)) ?? quens[0];
    setGerando(true);
    try {
      await (await import("@/lib/processos/pdf")).pdfResumo({
        frase: emQuePe(hub.processos, hub.temDecisoes), medidas, riscos: riscos.map((r) => ({ valor: String(r.valor), texto: String(r.texto) })),
        decisoes: porProcesso(decisoes.filter((d) => d.quem === alvo?.quem), todos), quem: alvo?.quem ?? "", demais: quens.filter((x) => x !== alvo),
      });
    } catch (e) { toast({ title: "Não foi possível gerar o PDF", description: mensagem(e), variant: "destructive" }); } finally { setGerando(false); }
  };
  const favoritos = ativos.filter((p) => p.favorito), paraLer = ativos.filter((p) => p.faltaLer);
  const minhas = ativos.flatMap((p) => p.sugestoes.filter((s) => s.minha).map((s) => ({ ...s, p }))).sort((a, b) => b.criado_em.localeCompare(a.criado_em)).slice(0, 5);
  const recentes = [...ativos].sort((a, b) => (b.aberta ?? b.versao)?.atualizado_em.localeCompare((a.aberta ?? a.versao)?.atualizado_em ?? "") ?? 0).slice(0, 5);
  const areas = hub.areas.filter((a) => a.ativa).map((a) => [a, ativos.filter((p) => p.area_id === a.id).length] as const).filter(([, n]) => n > 0);
  const linha = (p: ProcessoLista) => (
    <li key={p.id} className="border-b border-border/60"><Link to={`/processos/${p.id}`} className={cn("group flex items-baseline gap-3 py-2 text-[13px]", FOCO)}>
      <span className="w-[62px] shrink-0 text-xs text-muted-foreground tabular-nums">{p.codigo}</span>
      <span className="flex-1 min-w-0 truncate text-foreground group-hover:underline underline-offset-4 decoration-border">{p.nome}{p.demonstrativo && <span className="text-muted-foreground"> (exemplo)</span>}</span>
      {veTudo && <span className="hidden sm:inline text-xs text-muted-foreground">{textoStatus(p)}</span>}
    </Link></li>
  );

  return (
    <TelaHub hub={hub}>
      <Pagina titulo="Processos" apoio={veTudo ? emQuePe(hub.processos, hub.temDecisoes) : "Como o escritório funciona e como cada atividade é feita"}
        acoes={<>{veTudo && todos.length > 0 && <Acao icone={FileDown} disabled={gerando || lendo} onClick={resumo}>{gerando ? "Gerando" : "Resumo em PDF"}</Acao>}{edita && <Acao icone={Plus} onClick={() => setNovo(true)}>Novo processo</Acao>}</>}>
        <section>
          <label className="flex items-center gap-3 border-b border-foreground/30 focus-within:border-primary pb-2">
            <Search className="w-5 h-5 text-muted-foreground shrink-0" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="O que você precisa fazer?" aria-label="Buscar processos, atividades e documentos" className="w-full h-9 bg-transparent text-lg text-foreground placeholder:text-muted-foreground focus:outline-none" />
          </label>
          {falhou && <p role="alert" className="text-[13px] text-destructive dark:text-red-400 mt-3">A busca falhou. Tente de novo.</p>}
          {achados && !falhou && (
            <div role="status" className="mt-4 space-y-5">
              {!achados.length && <p className="text-sm text-muted-foreground">Nada encontrado para "{q}".</p>}
              {(["processo", "atividade", "documento"] as const).map((t) => {
                const itens = achados.filter((a) => a.tipo === t);
                return itens.length > 0 && (
                  <div key={t}><Titulo>{GRUPO[t]}</Titulo><ul className="mt-1">{itens.map((a, i) => (
                    <li key={i} className="border-b border-border/60 py-2 text-[13px]">
                      <Link to={linkDoAchado(a)} className="text-foreground hover:underline underline-offset-4">{a.titulo}</Link>
                      <span className="block text-xs text-muted-foreground">{a.codigo} · {a.detalhe}</span>
                    </li>
                  ))}</ul></div>
                );
              })}
            </div>
          )}
        </section>

        {!achados && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-16 gap-y-12 items-start">
              {veTudo && todos.length > 0 && <>
                <section><Titulo>Falta decidir</Titulo>{falta.length ? <Numeros itens={falta} /> : <p className="mt-3 text-sm text-muted-foreground">Nada esperando decisão.</p>}</section>
                <section><Titulo>Como está indo</Titulo>
                  {lendo ? <p role="status" className="mt-3 text-sm text-muted-foreground">Lendo os números…</p> : <Numeros itens={medidas.map((m) => ({ valor: m.valor, texto: m.texto, lado: m.antes, para: m.destino, urgente: m.urgente }))} />}
                  {!lendo && semMedida > 0 && <p className="mt-2.5 text-[13px] text-muted-foreground">{semMedida === 1 ? "1 processo ainda não tem medição." : `${semMedida} processos ainda não têm medição.`}</p>}
                </section>
                {riscos.length > 0 && <section><Titulo>Onde pode quebrar</Titulo><Numeros itens={riscos} /></section>}
              </>}
              {paraLer.length > 0 && <section><Titulo>Falta você ler</Titulo><ul className="mt-2">{paraLer.slice(0, 5).map(linha)}</ul>
                {paraLer.length > 5 && <Link to="/processos/biblioteca?falta=leitura" className={cn("inline-block mt-2 text-[13px] text-muted-foreground hover:text-foreground underline underline-offset-4", FOCO)}>Ver os {paraLer.length}</Link>}</section>}
              {favoritos.length > 0 && <section><Titulo>Favoritos</Titulo><ul className="mt-2">{favoritos.map(linha)}</ul></section>}
              {recentes.length > 0 && (veTudo || !paraLer.length) && <section><Titulo>Últimas atualizações</Titulo><ul className="mt-2">{recentes.map(linha)}</ul></section>}
              {minhas.length > 0 && <section><Titulo>Suas sugestões</Titulo><ul className="mt-2">{minhas.map((s) => (
                <li key={s.id} className="border-b border-border/60"><Link to={`/processos/${s.p.id}?aba=sugestoes`} className={cn("group flex items-baseline gap-3 py-2 text-[13px]", FOCO)}>
                  <span className="w-[62px] shrink-0 text-xs text-muted-foreground tabular-nums">{s.p.codigo}</span>
                  <span className="flex-1 min-w-0 truncate text-foreground group-hover:underline underline-offset-4 decoration-border">{s.texto}</span>
                  <span className={cn("text-xs", s.status === "nova" ? "text-muted-foreground" : "text-foreground")}>{STATUS_SUGESTAO[s.status]}</span>
                </Link></li>))}</ul></section>}
              {!veTudo && areas.length > 1 && <section><Titulo>Áreas</Titulo><ul className="mt-2">{areas.map(([a, n]) => (
                <li key={a.id} className="border-b border-border/60"><Link to={`/processos/biblioteca?area=${a.id}`} className={cn("group flex justify-between py-2 text-[13px]", FOCO)}><span className="text-foreground group-hover:underline underline-offset-4 decoration-border">{a.nome}</span><span className="tabular-nums text-muted-foreground">{n}</span></Link></li>
              ))}</ul></section>}
            </div>
        )}
        {!ativos.length && !veTudo && <p className="text-sm text-muted-foreground">Ainda não há processos publicados.</p>}
      </Pagina>
      {novo && <NovoProcesso hub={hub} aberto aoFechar={() => setNovo(false)} aoCriar={(id) => navegar(`/processos/${id}`)} />}
    </TelaHub>
  );
}
