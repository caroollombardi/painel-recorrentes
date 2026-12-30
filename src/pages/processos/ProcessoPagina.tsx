import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Archive, ArchiveRestore, Check, Copy, Download, FileDown, Pencil, PenLine, Plus, Send, Star, Trash2, Undo2, X } from "lucide-react";
import { Abas, Acao, Aviso, Escolha, Externo, FOCO, Pagina, Titulo, TITULO } from "@/components/minimal";
import { dataBR, Migalhas, NovoProcesso, NumerosDoProcesso, opcoesMacro, revisaoVencida, Selecao, TelaHub, textoStatus } from "@/components/processos/comum";
import { emOrdemDeDecisao, ItemDecisao, Pergunta } from "@/components/processos/Decisoes";
import { Diagrama, baixarImagem, type AcoesDiagrama } from "@/components/processos/Diagrama";
import { LerAtividade } from "@/components/processos/PainelAtividade";
import { FimDaLeitura, SugerirMelhoria, Sugestoes } from "@/components/processos/Retorno";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import type { DashboardData } from "@/lib/data-parser";
import { nomeLegivel } from "@/lib/nomes";
import { cn } from "@/lib/utils";
import { ehPassoDeTrabalho, emOrdem, nomeDe, validar } from "@/lib/processos/fluxo";
import { alternarFavorito, db, lerVersao, mensagem, mudarStatus, rpc, seExistir, useHub, usePermissoes, type Hub, type ProcessoLista } from "@/lib/processos/dados";
import { PROCESSO, useMedidas } from "@/lib/processos/medidas";
import { emAberto } from "@/lib/processos/situacao";
import { AUTOMACAO, CRITICIDADE, FORMA, NIVEL, STATUS, TIPO_DOC, type Documento, type Fluxo, type LinhaHistorico, type StatusVersao, type Versao } from "@/lib/processos/tipos";
import { Arvore } from "./Cadeia";

type Aba = "passos" | "fluxo" | "sobre" | "decisoes" | "sugestoes";
const TEXTOS: [keyof Versao, string][] = [["objetivo", "Objetivo"], ["descricao", "Descrição"], ["gatilho", "Quando começa"], ["entradas", "Entradas"], ["saidas", "Saídas"], ["clientes", "Clientes internos e externos"], ["frequencia", "Frequência"], ["sla", "Prazo (SLA)"]];

export default function ProcessoPagina({ mensais }: { mensais: DashboardData | null }) {
  const { id } = useParams();
  const hub = useHub();
  const navegar = useNavigate();
  const { toast } = useToast();
  const { edita, aprova, veTudo } = usePermissoes();
  const [params, setParams] = useSearchParams();
  const p = hub.processos.find((x) => x.id === id);
  const aba = (params.get("aba") || "passos") as Aba;

  // Quem edita pode alternar entre a publicada e a que está em edição
  const [qual, setQual] = useState<"vigente" | "aberta">("vigente");
  const versao = qual === "aberta" ? p?.aberta ?? p?.vigente : p?.vigente ?? p?.aberta;
  const [lida, setLida] = useState<{ versao: Versao; fluxo: Fluxo } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const ler = useCallback(async () => {
    if (!versao?.id) return;
    try { setLida(await lerVersao(versao.id)); setErro(null); } catch (e) { setErro(mensagem(e)); }
  }, [versao?.id]);
  useEffect(() => { setLida(null); ler(); }, [ler]);

  // Os passos abertos agora e os que a pessoa já abriu: só confirma a leitura quem viu todos
  const [abertos, setAbertos] = useState<Set<string>>(new Set()), [vistos, setVistos] = useState<Set<string>>(new Set());
  useEffect(() => { setAbertos(new Set()); setVistos(new Set()); }, [versao?.id]);
  const passos = useMemo(() => (lida ? emOrdem(lida.fluxo).filter(ehPassoDeTrabalho).map((a) => a.id) : []), [lida]);
  const viu = useCallback((ids: string[]) => setVistos((v) => (ids.every((i) => v.has(i)) ? v : new Set([...v, ...ids]))), []);
  const abrirPassos = useCallback((ids: string[]) => { setAbertos(new Set(ids)); viu(ids); }, [viu]);
  const { medidas } = useMedidas(mensais, veTudo && !!p && Object.values(PROCESSO).includes(p.id));

  const [janela, setJanela] = useState<"" | "dados" | "publicar" | "devolver" | "sub" | "pergunta">("");
  const [texto, setTexto] = useState("");
  const [sugerindo, setSugerindo] = useState<string | null>(null); // o passo; vazio = o processo inteiro
  const [ocupado, setOcupado] = useState(false);
  const fazer = async (acao: () => Promise<unknown>, ok?: string) => {
    setOcupado(true);
    try { await acao(); await hub.recarregar(); if (ok) toast({ title: ok }); setJanela(""); setTexto(""); return true; }
    catch (e) { toast({ title: "Não foi possível concluir", description: mensagem(e), variant: "destructive" }); return false; } finally { setOcupado(false); }
  };
  const irAba = (a: string, atividade?: string) => { const n = new URLSearchParams(); if (a !== "passos") n.set("aba", a); if (atividade) n.set("atividade", atividade); setParams(n, { replace: true }); };

  if (!hub.carregando && !hub.erro && !p) return <TelaHub hub={hub}><Pagina titulo="Processo não encontrado"><p className="text-sm text-muted-foreground">Ele pode ter sido arquivado ou ainda não foi publicado. <Link to="/processos/biblioteca" className="text-foreground underline underline-offset-4">Ver a biblioteca</Link></p></Pagina></TelaHub>;
  const pai = hub.processos.find((x) => x.id === p?.pai_id);
  const sugerir = hub.temRetorno && !p?.arquivado_em ? (passo = "") => setSugerindo(passo) : undefined;
  const novas = p?.sugestoes.filter((s) => s.status === "nova").length;
  const editarFluxo = async () => { if (!p) return; if (p.aberta || (await fazer(() => rpc("ph_nova_versao", { p_processo: p.id })))) navegar(`/processos/${p.id}/editar`); };
  const editarDados = async () => { if (!p) return; if (p.aberta || (await fazer(() => rpc("ph_nova_versao", { p_processo: p.id })))) { setQual("aberta"); setJanela("dados"); } };
  const enviar = async () => {
    const f = (await lerVersao(p!.aberta!.id)).fluxo, erros = validar(f).filter((x) => x.nivel === "erro");
    if (erros.length) throw new Error(`O fluxo tem ${erros.length} ${erros.length === 1 ? "problema" : "problemas"}: ${erros[0].texto} Veja tudo em Editar fluxo, Conferir.`);
    await mudarStatus(p!.aberta!.id, "aprovacao");
  };
  const pdf = () => fazer(async () => {
    const { data } = await db.from("ph_documentos").select("titulo,url").eq("versao_id", lida!.versao.id).order("ordem");
    await (await import("@/lib/processos/pdf")).pdfProcesso({ p: p!, v: lida!.versao, fluxo: lida!.fluxo, situacao: `${STATUS[lida!.versao.status]}, versão ${lida!.versao.numero}`, documentos: data ?? [] });
  });
  const decidir = p ? emAberto(p) : 0;

  return (
    <TelaHub hub={hub}>
      {p && (
        <div className="max-w-[1120px] mx-auto pt-4 pb-10 space-y-8">
          <header className="space-y-3">
            <Migalhas itens={[["Processos", "/processos"], ...(p.macro ? [[p.macro.nome, `/processos/cadeia?macro=${p.macro.id}`] as [string, string]] : []), ...(pai ? [[pai.nome, `/processos/${pai.id}`] as [string, string]] : []), [p.codigo]]} />
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
              <div className="min-w-0">
                <h1 className={TITULO}>{p.nome}</h1>
                <p className="text-[13px] text-muted-foreground mt-1.5">{[p.area?.nome, p.responsavel?.nome ?? "sem responsável", `${textoStatus(p)}${p.vigente && !p.arquivado_em ? ` (versão ${p.vigente.numero})` : ""}`, versao && `atualizado em ${dataBR(versao.atualizado_em)}`].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-5">
                {lida && lida.fluxo.atividades.length > 0 && <Acao icone={FileDown} disabled={ocupado} onClick={pdf}>PDF</Acao>}
                <button onClick={() => fazer(() => alternarFavorito(p))} aria-pressed={p.favorito} className="inline-flex items-center gap-1.5 h-8 text-[13px] font-medium text-foreground hover:text-primary"><Star className={cn("w-3.5 h-3.5", p.favorito && "fill-primary text-primary")} />{p.favorito ? "Favorito" : "Favoritar"}</button>
                {edita && !p.arquivado_em && <><Acao icone={Pencil} disabled={ocupado} onClick={editarDados}>Editar dados</Acao><Acao icone={PenLine} disabled={ocupado} onClick={editarFluxo}>Editar fluxo</Acao></>}
              </div>
            </div>
            <NumerosDoProcesso id={p.id} medidas={medidas} />
          </header>

          {p.demonstrativo && <p className="text-[13px] text-foreground border-l-2 border-primary pl-3">Exemplo para mostrar como funciona. O conteúdo não foi validado pela WSA.</p>}
          {p.arquivado_em && <Aviso>Processo arquivado em {dataBR(p.arquivado_em)}.</Aviso>}
          {revisaoVencida(p) && <Aviso>A revisão venceu em {dataBR(p.proxima_revisao)}. Confirme se o processo ainda é feito assim.</Aviso>}

          {p.aberta && !p.arquivado_em && (
            <Versoes p={p} edita={edita} aprova={aprova} qual={versao?.id === p.aberta.id ? "aberta" : "vigente"} mudarQual={setQual} devolucao={qual === "aberta" || !p.vigente ? lida?.versao.devolucao ?? null : null} ocupado={ocupado}
              status={(s) => fazer(() => mudarStatus(p.aberta!.id, s))} enviar={() => fazer(enviar, "Enviado para aprovação")} publicar={() => setJanela("publicar")} devolver={() => setJanela("devolver")} />
          )}

          <Abas<Aba> rotulo="Partes do processo" valor={aba} onChange={(a) => irAba(a)} opcoes={[["passos", "Passo a passo"], ["fluxo", "Fluxo"], ["sobre", "Sobre"], ...(veTudo && (p.decisoes.length || aba === "decisoes") ? [["decisoes", "Decisões", decidir || undefined] as const] : []), ...(p.sugestoes.length || aba === "sugestoes" ? [["sugestoes", "Sugestões", (veTudo && novas) || undefined] as const] : [])]} />
          {erro ? <Aviso>{erro}</Aviso> : !lida ? <p className="text-sm text-muted-foreground">Carregando…</p>
            : aba === "fluxo" ? <VerFluxo fluxo={lida.fluxo} p={p} hub={hub} escolhida={params.get("atividade")} escolher={(a) => { if (a) viu([a]); irAba("fluxo", a); }} edita={edita && !p.arquivado_em} editar={editarFluxo} sugerir={sugerir} />
            : aba === "decisoes" ? <Decisoes p={p} hub={hub} incluir={edita && hub.temDecisoes ? () => setJanela("pergunta") : undefined} />
            : aba === "sugestoes" ? <Sugestoes p={p} fluxo={lida.fluxo} hub={hub} verPasso={(a) => irAba("passos", a)} />
            : aba === "sobre" ? <Sobre p={p} v={lida.versao} hub={hub} edita={edita} incluirSub={() => setJanela("sub")} duplicar={() => fazer(async () => { const n = await rpc<string>("ph_duplicar", { p_processo: p.id }); navegar(`/processos/${n}`); }, "Processo duplicado")}
                arquivar={() => fazer(async () => { const { error } = await db.from("ph_processos").update({ arquivado_em: p.arquivado_em ? null : new Date().toISOString() }).eq("id", p.id); if (error) throw error; }, p.arquivado_em ? "Processo restaurado" : "Processo arquivado")} />
            : <Passos fluxo={lida.fluxo} hub={hub} abertos={abertos} abrir={abrirPassos} inicial={params.get("atividade")} ver={(a) => irAba("fluxo", a)} edita={edita && !p.arquivado_em} editar={editarFluxo} sugerir={sugerir} />}
          {lida && sugerir && lida.fluxo.atividades.length > 0 && (aba === "passos" || aba === "fluxo") && <FimDaLeitura versao={lida.versao} hub={hub} sugerir={() => sugerir()} faltaVer={passos.filter((i) => !vistos.has(i)).length} abrirTodos={() => { abrirPassos(passos); if (aba !== "passos") irAba("passos"); }} />}
          {lida && sugerindo !== null && <SugerirMelhoria versao={lida.versao} fluxo={lida.fluxo} passo={sugerindo} aoFechar={() => setSugerindo(null)} aoEnviar={hub.recarregar} />}

          {janela === "dados" && lida && lida.versao.id === p.aberta?.id && <EditarDados p={p} v={lida.versao} hub={hub} aoFechar={() => setJanela("")} aoSalvar={async () => { await hub.recarregar(); await ler(); setJanela(""); }} />}
          {janela === "pergunta" && <Pergunta hub={hub} processo={p.id} aoFechar={() => setJanela("")} />}
          {janela === "sub" && <NovoProcesso hub={hub} aberto inicial={{ pai: p }} aoFechar={() => setJanela("")} aoCriar={(n) => navegar(`/processos/${n}`)} />}
          <Dialog open={janela === "publicar" || janela === "devolver"} onOpenChange={(v) => !v && setJanela("")}>
            <DialogContent><DialogHeader><DialogTitle>{janela === "publicar" ? `Publicar a versão ${p.aberta?.numero}?` : "Devolver para revisão"}</DialogTitle></DialogHeader>
              {janela === "publicar" && <p className="text-[13px] text-muted-foreground">{p.vigente ? `Ela passa a valer no lugar da versão ${p.vigente.numero}, que fica guardada no histórico.` : "Todos com acesso ao painel passam a ver este processo."}{decidir > 0 && <span className="block mt-2 text-foreground">{decidir === 1 ? "Ainda há 1 pergunta em aberto neste processo." : `Ainda há ${decidir} perguntas em aberto neste processo.`} Veja em Decisões.</span>}</p>}
              <label className="block space-y-1"><span className="text-xs text-muted-foreground">{janela === "publicar" ? "O que mudou (opcional)" : "O que precisa mudar"}</span><Textarea autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} /></label>
              <DialogFooter><Button disabled={ocupado || (janela === "devolver" && !texto.trim())} onClick={async () => {
                const publicar = janela === "publicar";
                if (await fazer(() => rpc(publicar ? "ph_publicar" : "ph_devolver", publicar ? { p_versao: p.aberta!.id, p_resumo: texto } : { p_versao: p.aberta!.id, p_motivo: texto }), publicar ? "Processo publicado" : "Devolvido para revisão")) setQual(publicar ? "vigente" : "aberta");
              }}>{janela === "publicar" ? "Publicar" : "Devolver"}</Button></DialogFooter></DialogContent>
          </Dialog>
        </div>
      )}
    </TelaHub>
  );
}

function Versoes({ p, edita, aprova, qual, mudarQual, devolucao, ocupado, status, enviar, publicar, devolver }: {
  p: ProcessoLista; edita: boolean; aprova: boolean; qual: "vigente" | "aberta"; mudarQual: (q: "vigente" | "aberta") => void; devolucao: string | null; ocupado: boolean;
  status: (s: StatusVersao) => void; enviar: () => void; publicar: () => void; devolver: () => void;
}) {
  const a = p.aberta!;
  return (
    <section className="border-y border-border py-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px]">
          {p.vigente ? <Abas rotulo="Versão" valor={qual} onChange={mudarQual} opcoes={[["vigente", `Versão ${p.vigente.numero}, publicada`], ["aberta", `Versão ${a.numero}, em edição`]]} /> : <span className="text-foreground">Versão {a.numero}</span>}
          {edita && a.status !== "aprovacao" ? <Escolha rotulo="Etapa" semVazio valor={a.status} onChange={(s) => status(s as StatusVersao)} opcoes={(["rascunho", "mapeamento", "revisao"] as StatusVersao[]).map((s) => [s, STATUS[s]])} /> : <span className="text-muted-foreground">{STATUS[a.status]}</span>}
        </div>
        <div className="flex flex-wrap gap-x-5">
          {edita && a.status !== "aprovacao" && <Acao icone={Send} disabled={ocupado} onClick={enviar}>Enviar para aprovação</Acao>}
          {edita && !aprova && a.status === "aprovacao" && <Acao icone={Undo2} disabled={ocupado} onClick={() => status("revisao")}>Retirar da aprovação</Acao>}
          {aprova && a.status === "aprovacao" && <><Acao icone={Undo2} disabled={ocupado} onClick={devolver}>Devolver</Acao><Acao icone={Check} disabled={ocupado} onClick={publicar}>Publicar</Acao></>}
        </div>
      </div>
      {devolucao && a.status === "revisao" && <p className="text-[13px] text-foreground border-l-2 border-destructive pl-3">Devolvido: {devolucao}</p>}
    </section>
  );
}

const LINK = "text-[13px] text-muted-foreground hover:text-foreground underline underline-offset-4";
const refs = (hub: Hub) => hub.processos.map(({ id, codigo, nome }) => ({ id, codigo, nome }));
function SemFluxo({ edita, editar }: { edita: boolean; editar: () => void }) {
  return <div className="py-6 text-sm text-muted-foreground">O fluxo ainda não foi desenhado. {edita && <button onClick={editar} className="text-foreground underline underline-offset-4 decoration-primary">Desenhar agora</button>}</div>;
}

/** Leitura em lista: o mesmo conteúdo do fluxo, para quem só quer saber o que fazer. */
function Passos({ fluxo, hub, abertos, abrir, inicial, ver, edita, editar, sugerir }: { fluxo: Fluxo; hub: Hub; abertos: Set<string>; abrir: (ids: string[]) => void; inicial: string | null; ver: (id: string) => void; edita: boolean; editar: () => void; sugerir?: (id: string) => void }) {
  const lista = useRef<HTMLOListElement>(null);
  // Quem chega pela busca já encontra o passo aberto
  useEffect(() => {
    if (!inicial) return;
    abrir([inicial]);
    requestAnimationFrame(() => lista.current?.querySelector(`[data-passo="${CSS.escape(inicial)}"]`)?.scrollIntoView({ block: "center" }));
  }, [inicial, abrir]);
  const ordem = useMemo(() => emOrdem(fluxo).filter((a) => ehPassoDeTrabalho(a) || a.tipo === "decisao"), [fluxo]);
  const nome = (id: string) => { const a = fluxo.atividades.find((x) => x.id === id); return a ? nomeDe(a) : ""; };
  if (!ordem.length) return <SemFluxo edita={edita} editar={editar} />;
  const todos = ordem.filter(ehPassoDeTrabalho).map((a) => a.id), tudoAberto = todos.every((i) => abertos.has(i));
  let n = 0;
  return (
    <div>
      <div className="flex justify-end -mt-2 mb-1"><button type="button" onClick={() => abrir(tudoAberto ? [] : todos)} className={LINK}>{tudoAberto ? "Fechar todos" : "Abrir todos"}</button></div>
      <ol ref={lista} className="border-t border-border/60">{ordem.map((a) => {
        const raia = fluxo.raias.find((r) => r.id === a.raia_id)?.nome;
        if (a.tipo === "decisao") return (
          <li key={a.id} className="grid grid-cols-[32px_1fr] gap-x-3 py-3 border-b border-border/60 text-[13px]"><span aria-hidden className="text-right text-muted-foreground">?</span>
            <div><span className="text-foreground">{nomeDe(a)}</span> <span className="text-muted-foreground">({raia})</span>
              {a.descricao?.trim() && <p className="mt-1 text-foreground whitespace-pre-line max-w-[75ch]">{a.descricao}</p>}
              <ul className="mt-1 text-muted-foreground">{fluxo.conexoes.filter((c) => c.origem === a.id).map((c) => <li key={c.id}>{c.condicao || "Segue"}: {nome(c.destino)}</li>)}</ul></div></li>
        );
        n++; const sim = abertos.has(a.id);
        return (
          <li key={a.id} data-passo={a.id} className="border-b border-border/60">
            <button onClick={() => abrir(sim ? [...abertos].filter((i) => i !== a.id) : [...abertos, a.id])} aria-expanded={sim} className={cn("group w-full grid grid-cols-[32px_1fr] sm:grid-cols-[32px_1fr_260px] items-baseline gap-x-3 py-3 text-left", FOCO, "rounded-none")}>
              <span className="text-right text-sm tabular-nums text-muted-foreground">{n}</span>
              <span className="text-sm text-foreground group-hover:underline underline-offset-4 decoration-border">{nomeDe(a)}{a.tipo !== "atividade" && <span className="text-xs text-muted-foreground"> ({FORMA[a.tipo].toLowerCase()})</span>}</span>
              <span className="col-start-2 sm:col-start-3 text-[13px] text-muted-foreground sm:text-right">{raia}{a.sla && !sim && <span className="block text-xs mt-0.5">{a.sla[0].toUpperCase() + a.sla.slice(1)}</span>}</span>
            </button>
            {sim && <div className="pl-11 pb-5 max-w-[75ch] space-y-3"><LerAtividade a={a} fluxo={fluxo} processos={refs(hub)} /><div className="flex gap-5"><button onClick={() => ver(a.id)} className={LINK}>Ver no fluxo</button>{sugerir && <button onClick={() => sugerir(a.id)} className={LINK}>Sugerir melhoria</button>}</div></div>}
          </li>
        );
      })}</ol>
    </div>
  );
}

function Decisoes({ p, hub, incluir }: { p: ProcessoLista; hub: Hub; incluir?: () => void }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-4"><p className="text-[13px] text-muted-foreground">{emAberto(p) ? "O que ainda precisa de resposta para o processo valer." : "Tudo decidido."}</p>{incluir && <Acao icone={Plus} onClick={incluir}>Nova pergunta</Acao>}</div>
      <ul>{emOrdemDeDecisao(p.decisoes).map((d) => <ItemDecisao key={d.id} d={d} hub={hub} />)}</ul>
    </div>
  );
}

/** O que mudou em cada versão publicada e quem aprovou. */
function Historico({ p }: { p: ProcessoLista }) {
  const [linhas, setLinhas] = useState<LinhaHistorico[]>([]);
  useEffect(() => { let vivo = true; seExistir(rpc<LinhaHistorico[]>("ph_historico", { p_processo: p.id })).then((l) => vivo && setLinhas((l ?? []).filter((x) => x.aprovado_em))).catch(() => undefined); return () => { vivo = false; }; }, [p.id, p.vigente?.id]);
  if (!linhas.length) return null;
  return (
    <section><Titulo>Histórico</Titulo><ul className="mt-2">{linhas.map((x) => (
      <li key={x.id} className="grid sm:grid-cols-[200px_1fr] gap-x-6 gap-y-0.5 py-2.5 border-b border-border/60 text-[13px]">
        <span className="text-foreground">Versão {x.numero}{x.status === "publicado" && <span className="text-muted-foreground"> (a que vale)</span>}</span>
        <span className="text-muted-foreground">{dataBR(x.aprovado_em)}{x.aprovado_por && `, aprovada por ${nomeLegivel(x.aprovado_por)}`}{x.resumo && <span className="block text-foreground">{x.resumo}</span>}</span>
      </li>))}</ul></section>
  );
}

function VerFluxo({ fluxo, p, hub, escolhida, escolher, edita, editar, sugerir }: { fluxo: Fluxo; p: ProcessoLista; hub: Hub; escolhida: string | null; escolher: (id?: string) => void; edita: boolean; editar: () => void; sugerir?: (id: string) => void }) {
  const acoes = useMemo<{ current: AcoesDiagrama | null }>(() => ({ current: null }), []);
  const a = fluxo.atividades.find((x) => x.id === escolhida);
  const sel = useMemo(() => new Set(a ? [a.id] : []), [a]);
  if (!fluxo.atividades.length) return <SemFluxo edita={edita} editar={editar} />;
  return (
    <div className="space-y-2">
      <div className="flex justify-between items-center"><p className="text-[13px] text-muted-foreground">Clique numa atividade para ver como fazer. Arraste para seguir o fluxo.</p><Acao icone={Download} onClick={() => acoes.current && baixarImagem(acoes.current, `${p.codigo} ${p.nome}`)}>Imagem</Acao></div>
      <div data-tela-cheia className="relative flex border border-border h-[68vh] md:h-[78vh] min-h-[420px] bg-background">
        <div className="flex-1 min-w-0"><Diagrama fluxo={fluxo} selecionados={sel} acoes={acoes} aoSelecionar={(s) => escolher([...s].find((id) => fluxo.atividades.some((x) => x.id === id && x.tipo !== "anotacao")))} /></div>
        {a && (
          <aside className="absolute inset-x-0 bottom-0 max-h-[60%] md:static md:max-h-none md:w-[340px] shrink-0 border-t md:border-t-0 md:border-l border-border overflow-y-auto bg-background z-20">
            <div className="sticky top-0 bg-background flex items-start justify-between gap-3 px-4 py-3 border-b border-border"><h2 className="text-sm font-display font-semibold text-foreground">{nomeDe(a)}</h2><button onClick={() => escolher()} aria-label="Fechar painel" className="text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button></div>
            <div className="p-4 space-y-3"><LerAtividade a={a} fluxo={fluxo} processos={refs(hub)} />{sugerir && ehPassoDeTrabalho(a) && <button onClick={() => sugerir(a.id)} className={LINK}>Sugerir melhoria</button>}</div>
          </aside>
        )}
      </div>
    </div>
  );
}

function Sobre({ p, v, hub, edita, incluirSub, duplicar, arquivar }: { p: ProcessoLista; v: Versao; hub: Hub; edita: boolean; incluirSub: () => void; duplicar: () => void; arquivar: () => void }) {
  const { veTudo } = usePermissoes();
  const { toast } = useToast();
  const [rel, setRel] = useState<string[]>([]), [docs, setDocs] = useState<Documento[]>([]);
  const lerRel = useCallback(() => db.from("ph_relacionados").select("*").or(`processo_id.eq.${p.id},relacionado_id.eq.${p.id}`).then(({ data }: any) => setRel((data ?? []).map((r: any) => (r.processo_id === p.id ? r.relacionado_id : r.processo_id)))), [p.id]);
  useEffect(() => { lerRel(); db.from("ph_documentos").select("tipo,titulo,url").eq("versao_id", v.id).order("ordem").then(({ data }: any) => setDocs(data ?? [])); }, [lerRel, v.id]);
  const mudarRel = async (acao: PromiseLike<{ error: any }>) => { const { error } = await acao; if (error) toast({ title: "Não foi possível salvar", description: mensagem(error), variant: "destructive" }); lerRel(); };
  const filhos = hub.processos.filter((x) => x.pai_id === p.id && !x.arquivado_em);
  const ligados = hub.processos.filter((x) => rel.includes(x.id));
  const campos: [string, string | null | undefined][] = [...TEXTOS.map(([k, r]) => [r, v[k] as string | null] as [string, string | null]), ["Sistemas", v.sistemas.join(", ")]];
  const ficha: [string, string][] = ([["Área", p.area?.nome], ["Tema", !p.macro ? "a definir" : p.macro.nome === p.area?.nome ? "" : p.macro.nome], ["Nível", p.nivel === "processo" ? "" : NIVEL[p.nivel]], ["Responsável", p.responsavel?.nome ?? "a definir"], ["Quem cobre uma ausência", p.substituto_id === undefined ? "" : p.substituto?.nome ?? "a definir"],
    ["Criticidade", CRITICIDADE[p.criticidade]], ["Automação", p.automacao === "manual" ? "" : AUTOMACAO[p.automacao]], ["Próxima revisão", dataBR(p.proxima_revisao) || (p.vigente ? "a definir" : "6 meses após publicar")]] as [string, string | undefined][]).filter((x): x is [string, string] => !!x[1]);
  return (
    <div className="space-y-10">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-x-16 gap-y-10">
        <dl className="space-y-5">{campos.some(([, t]) => t) ? campos.filter(([, t]) => t).map(([r, t]) => <div key={r}><dt className="text-xs text-muted-foreground">{r}</dt><dd className="text-sm text-foreground whitespace-pre-line mt-0.5 max-w-[75ch]">{t}</dd></div>) : <p className="text-sm text-muted-foreground">Ainda sem descrição.</p>}</dl>
        <dl className="text-[13px]">{ficha.map(([r, t]) => <div key={r} className="flex justify-between gap-6 py-2 border-b border-border/60"><dt className="text-muted-foreground">{r}</dt><dd className="text-foreground text-right">{t}</dd></div>)}</dl>
      </div>
      {docs.length > 0 && <section><Titulo>Documentos</Titulo><ul className="mt-2">{docs.map((d, i) => <li key={i} className="py-2 border-b border-border/60 text-[13px]"><Externo href={d.url}>{d.titulo}</Externo> <span className="text-xs text-muted-foreground">{TIPO_DOC[d.tipo]}</span></li>)}</ul></section>}
      {filhos.length > 0 && <section><Titulo>Partes deste processo</Titulo><Arvore processos={filhos} status={veTudo} /></section>}
      {(ligados.length > 0 || edita) && (
        <section><div className="flex items-center justify-between"><Titulo>Processos relacionados</Titulo>
          {edita && <Escolha rotulo="Processo" vazio="Relacionar" semVazio valor="" onChange={(x) => x && mudarRel(db.from("ph_relacionados").insert({ processo_id: p.id, relacionado_id: x }))} opcoes={hub.processos.filter((x) => x.id !== p.id && !x.arquivado_em && !rel.includes(x.id)).map((x) => [x.id, `${x.codigo} ${x.nome}`])} />}</div>
          <ul>{ligados.map((x) => <li key={x.id} className="flex justify-between gap-4 py-2 border-b border-border/60 text-[13px]"><Link to={`/processos/${x.id}`} className="text-foreground hover:underline underline-offset-4"><span className="text-muted-foreground tabular-nums mr-3">{x.codigo}</span>{x.nome}</Link>
            {edita && <button aria-label={`Desfazer relação com ${x.nome}`} className="text-muted-foreground hover:text-foreground" onClick={() => mudarRel(db.from("ph_relacionados").delete().or(`and(processo_id.eq.${p.id},relacionado_id.eq.${x.id}),and(processo_id.eq.${x.id},relacionado_id.eq.${p.id})`))}><X className="w-3.5 h-3.5" /></button>}</li>)}</ul></section>
      )}
      {veTudo && <Historico p={p} />}
      {edita && <div className="flex flex-wrap gap-x-6 gap-y-1">{p.nivel !== "procedimento" && !p.arquivado_em && <Acao icone={Plus} onClick={incluirSub}>Incluir uma parte</Acao>}<Acao icone={Copy} onClick={duplicar}>Duplicar processo</Acao><Acao icone={p.arquivado_em ? ArchiveRestore : Archive} onClick={arquivar}>{p.arquivado_em ? "Restaurar" : "Arquivar"}</Acao></div>}
    </div>
  );
}

function EditarDados({ p, v, hub, aoFechar, aoSalvar }: { p: ProcessoLista; v: Versao; hub: Hub; aoFechar: () => void; aoSalvar: () => Promise<void> }) {
  const [d, setD] = useState({ nome: p.nome, area_id: p.area_id, macroprocesso_id: p.macroprocesso_id ?? "", responsavel_id: p.responsavel_id ?? "", substituto_id: p.substituto_id ?? "", criticidade: p.criticidade as string, automacao: p.automacao as string, proxima_revisao: p.proxima_revisao ?? "", tags: p.tags.join(", ") });
  const [t, setT] = useState<Record<string, string>>({ ...Object.fromEntries(TEXTOS.map(([k]) => [k, (v[k] as string) ?? ""])), sistemas: v.sistemas.join(", ") });
  const [docs, setDocs] = useState<Documento[] | null>(null);
  const [erro, setErro] = useState<string | null>(null), [salvando, setSalvando] = useState(false);
  useEffect(() => { db.from("ph_documentos").select("tipo,titulo,url").eq("versao_id", v.id).order("ordem").then(({ data }: any) => setDocs(data ?? [])); }, [v.id]);
  const m = (parte: Partial<typeof d>) => setD((x) => ({ ...x, ...parte }));
  const lista = (s: string) => [...new Set(s.split(",").map((x) => x.trim()).filter(Boolean))];
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault(); setErro(null);
    const validos = (docs ?? []).filter((x) => x.titulo.trim() || x.url.trim());
    if (validos.some((x) => !x.titulo.trim() || !/^https:\/\/\S+$/i.test(x.url.trim()))) return setErro("Cada documento precisa de título e de um link que comece com https://.");
    setSalvando(true);
    try {
      const passos = [
        db.from("ph_processos").update({ ...d, nome: d.nome.trim(), macroprocesso_id: d.macroprocesso_id || null, responsavel_id: d.responsavel_id || null, substituto_id: p.substituto_id === undefined ? undefined : d.substituto_id || null, proxima_revisao: d.proxima_revisao || null, tags: lista(d.tags) }).eq("id", p.id),
        db.from("ph_versoes").update({ ...Object.fromEntries(TEXTOS.map(([k]) => [k, t[k].trim() || null])), sistemas: lista(t.sistemas) }).eq("id", v.id),
      ];
      for (const q of passos) { const { error } = await q; if (error) throw error; }
      if (docs) {
        const r = await db.from("ph_documentos").delete().eq("versao_id", v.id); if (r.error) throw r.error;
        if (validos.length) { const r2 = await db.from("ph_documentos").insert(validos.map((x, ordem) => ({ versao_id: v.id, tipo: x.tipo, titulo: x.titulo.trim(), url: x.url.trim(), ordem }))); if (r2.error) throw r2.error; }
      }
      await aoSalvar();
    } catch (err) { setErro(mensagem(err)); } finally { setSalvando(false); }
  };
  const trocarDoc = (i: number, parte: Partial<Documento>) => setDocs((l) => l!.map((x, j) => (j === i ? { ...x, ...parte } : x)));
  return (
    <Dialog open onOpenChange={(x) => !x && aoFechar()}>
      <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Dados de {p.codigo}</DialogTitle></DialogHeader>
        <form onSubmit={salvar} className="space-y-4">
          <label className="block space-y-1"><span className="text-xs text-muted-foreground">Nome</span><Input required value={d.nome} onChange={(e) => m({ nome: e.target.value })} /></label>
          <div className="grid sm:grid-cols-2 gap-4">
            <Selecao rotulo="Área" valor={d.area_id} onChange={(x) => m({ area_id: x })} opcoes={hub.areas.filter((a) => a.ativa || a.id === d.area_id).map((a) => [a.id, a.nome])} />
            <Selecao rotulo="Tema" valor={d.macroprocesso_id} vazio="A definir" onChange={(x) => m({ macroprocesso_id: x })} grupos={opcoesMacro(hub)} />
            <Selecao rotulo="Responsável" valor={d.responsavel_id} vazio="A definir" onChange={(x) => m({ responsavel_id: x })} opcoes={hub.pessoas.filter((g) => g.ativo || g.id === d.responsavel_id).map((g) => [g.id, g.nome])} />
            {p.substituto_id !== undefined && <Selecao rotulo="Quem cobre uma ausência" valor={d.substituto_id} vazio="A definir" onChange={(x) => m({ substituto_id: x })} opcoes={hub.pessoas.filter((g) => (g.ativo && g.id !== d.responsavel_id) || g.id === d.substituto_id).map((g) => [g.id, g.nome])} />}
            <Selecao rotulo="Criticidade" valor={d.criticidade} onChange={(x) => m({ criticidade: x })} opcoes={Object.entries(CRITICIDADE)} />
            <Selecao rotulo="Automação" valor={d.automacao} onChange={(x) => m({ automacao: x })} opcoes={Object.entries(AUTOMACAO)} />
            <label className="block space-y-1"><span className="text-xs text-muted-foreground">Próxima revisão</span><Input type="date" value={d.proxima_revisao} onChange={(e) => m({ proxima_revisao: e.target.value })} /></label>
          </div>
          <p className="text-xs text-muted-foreground">Os campos acima mudam na hora. Os textos abaixo fazem parte da versão {v.numero} e só valem depois de publicados.</p>
          {TEXTOS.map(([k, r]) => <label key={k} className="block space-y-1"><span className="text-xs text-muted-foreground">{r}</span>{k === "frequencia" || k === "sla" ? <Input value={t[k]} onChange={(e) => setT({ ...t, [k]: e.target.value })} /> : <Textarea rows={2} className="min-h-0" value={t[k]} onChange={(e) => setT({ ...t, [k]: e.target.value })} />}</label>)}
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block space-y-1"><span className="text-xs text-muted-foreground">Sistemas (separe por vírgula)</span><Input value={t.sistemas} onChange={(e) => setT({ ...t, sistemas: e.target.value })} /></label>
            <label className="block space-y-1"><span className="text-xs text-muted-foreground">Tags (separe por vírgula)</span><Input value={d.tags} onChange={(e) => m({ tags: e.target.value })} /></label>
          </div>
          <div><div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">Documentos do processo</span><Acao icone={Plus} disabled={!docs} onClick={() => setDocs([...(docs ?? []), { tipo: "documento", titulo: "", url: "" }])}>Link</Acao></div>
            {docs?.map((x, i) => <div key={i} className="flex items-center gap-2 mb-2"><Input value={x.titulo} placeholder="Título" aria-label="Título" onChange={(e) => trocarDoc(i, { titulo: e.target.value })} /><Input value={x.url} placeholder="https://" aria-label="Link" onChange={(e) => trocarDoc(i, { url: e.target.value })} />
              <Escolha rotulo="Tipo" semVazio valor={x.tipo} onChange={(tp) => trocarDoc(i, { tipo: tp as Documento["tipo"] })} opcoes={Object.entries(TIPO_DOC)} /><button type="button" aria-label="Remover" onClick={() => setDocs(docs.filter((_, j) => j !== i))}><Trash2 className="w-3.5 h-3.5 text-muted-foreground" /></button></div>)}</div>
          {erro && <p role="alert" className="text-[13px] text-destructive dark:text-red-400">{erro}</p>}
          <DialogFooter><Button type="submit" disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
