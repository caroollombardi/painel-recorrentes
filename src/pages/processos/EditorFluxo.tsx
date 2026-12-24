import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Download, ListChecks, Plus, Redo2, RefreshCw, Rows3, Trash2, Undo2, X } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Acao, Aviso, Escolha, FOCO } from "@/components/minimal";
import { baixarImagem, Diagrama, type AcoesDiagrama } from "@/components/processos/Diagrama";
import { EditarAtividade } from "@/components/processos/PainelAtividade";
import { cn } from "@/lib/utils";
import { absoluto, encaixar, inicioDaRaia, menorTamanho, moverRaia, nomeDe, novaAtividade, raiaNoPonto, raiasEmOrdem, semAtividades, validar, virar } from "@/lib/processos/fluxo";
import { gravarFluxo, lerVersao, mensagem, useHub, usePermissoes } from "@/lib/processos/dados";
import { FORMA, STATUS, TIPO_RAIA, type Atividade, type Fluxo, type Raia, type TipoForma } from "@/lib/processos/tipos";

const FORMAS: TipoForma[] = ["inicio", "atividade", "decisao", "paralelo", "espera", "subprocesso", "anotacao", "fim"];
const ESPERA_SALVAR = 1500, LIMITE_DESFAZER = 100;

export default function EditorFluxo() {
  const { id } = useParams();
  const navegar = useNavigate();
  const hub = useHub();
  const { edita } = usePermissoes();
  const processo = hub.processos.find((p) => p.id === id);
  const versao = processo?.aberta;

  const [fluxo, setFluxo] = useState<Fluxo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [estado, setEstado] = useState<"salvo" | "pendente" | "salvando" | "erro">("salvo");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [conferir, setConferir] = useState(false);
  const [troca, setTroca] = useState<{ itens: { id: string; para: string; x: number; y: number }[]; base: Fluxo } | null>(null);
  const [apagarRaia, setApagarRaia] = useState<Raia | null>(null);
  const acoes = useRef<AcoesDiagrama | null>(null);

  // ---- Histórico ----
  const atual = useRef<Fluxo | null>(null);
  atual.current = fluxo;
  const passado = useRef<Fluxo[]>([]), futuro = useRef<Fluxo[]>([]), ultimo = useRef({ campo: "", quando: 0 });
  const mudar = useCallback((novo: Fluxo, campo = "") => {
    // Digitar no mesmo campo vira um passo só no desfazer
    const antes = atual.current, junta = campo && ultimo.current.campo === campo && Date.now() - ultimo.current.quando < 1200;
    if (antes && !junta) passado.current = [...passado.current, antes].slice(-LIMITE_DESFAZER);
    ultimo.current = { campo, quando: Date.now() };
    futuro.current = []; atual.current = novo;
    setFluxo(novo);
    setEstado("pendente");
  }, []);
  const voltar = (de: typeof passado, para: typeof futuro) => {
    const alvo = de.current.at(-1);
    if (!alvo || !fluxo) return;
    de.current = de.current.slice(0, -1); para.current = [...para.current, fluxo];
    ultimo.current = { campo: "", quando: 0 };
    setFluxo(alvo); setEstado("pendente"); setSel(new Set());
  };

  // ---- Leitura e gravação ----
  const lido = useRef(""), gravando = useRef<Promise<void> | null>(null), pendente = useRef(false);
  useEffect(() => { pendente.current = estado === "pendente" || estado === "erro"; }, [estado]);
  const versaoId = versao?.id;
  useEffect(() => {
    if (!versaoId) return;
    let vivo = true;
    lerVersao(versaoId).then((r) => { if (vivo) { lido.current = r.versao.atualizado_em; setFluxo(r.fluxo); } }).catch((e) => vivo && setErro(mensagem(e)));
    return () => { vivo = false; };
  }, [versaoId]);

  const salvar = useCallback(async () => {
    if (gravando.current) await gravando.current;
    const f = atual.current;
    if (!f || !versaoId || !pendente.current) return;
    setEstado("salvando"); pendente.current = false;
    gravando.current = gravarFluxo(versaoId, lido.current, f)
      .then((marca) => { lido.current = marca; setErro(null); setEstado((s) => (s === "salvando" ? "salvo" : s)); })
      .catch((e) => { pendente.current = true; setErro(mensagem(e)); setEstado("erro"); })
      .finally(() => { gravando.current = null; });
    await gravando.current;
  }, [versaoId]);
  useEffect(() => {
    if (estado !== "pendente") return;
    const t = setTimeout(salvar, ESPERA_SALVAR);
    return () => clearTimeout(t);
  }, [estado, fluxo, salvar]);
  useEffect(() => {
    const avisa = (e: BeforeUnloadEvent) => { if (pendente.current || gravando.current) e.preventDefault(); };
    window.addEventListener("beforeunload", avisa);
    return () => { window.removeEventListener("beforeunload", avisa); salvar(); };
  }, [salvar]);
  const sair = async () => { await salvar(); if (!pendente.current) { hub.recarregar(); navegar(`/processos/${id}?aba=fluxo`); } };

  // ---- Edição ----
  const raias = fluxo ? raiasEmOrdem(fluxo) : [];
  const unico = sel.size === 1 ? [...sel][0] : null;
  const atividade = fluxo?.atividades.find((a) => a.id === unico), conexao = fluxo?.conexoes.find((c) => c.id === unico), raia = fluxo?.raias.find((r) => r.id === unico);
  const problemas = useMemo(() => (fluxo ? validar(fluxo) : []), [fluxo]);
  const comProblema = useMemo(() => new Set(conferir ? problemas.flatMap((p) => (p.alvo && p.nivel === "erro" ? [p.alvo] : [])) : []), [problemas, conferir]);
  const erros = problemas.filter((p) => p.nivel === "erro").length;

  const incluir = (tipo: TipoForma, p: { x: number; y: number }) => {
    if (!fluxo) return;
    let f = fluxo;
    if (!f.raias.length) f = comRaia(f);
    const r = raiaNoPonto(f, p.x, p.y) ?? raiasEmOrdem(f)[0];
    const nova = novaAtividade(tipo, r.id);
    mudar({ ...f, atividades: [...f.atividades, encaixar(f, nova, r, { x: p.x - nova.largura / 2, y: p.y - nova.altura / 2 })] });
    setSel(new Set([nova.id]));
  };
  /** Pela paleta, sem arrastar: entra depois da atividade selecionada e já liga nela. */
  const incluirDepois = (tipo: TipoForma) => {
    if (!fluxo) return;
    const antes = atividade ?? undefined;
    if (!antes || antes.tipo === "anotacao") {
      if (raia) { const o = inicioDaRaia(fluxo, raia.id) + raia.tamanho / 2, m = acoes.current?.meio() ?? { x: 300, y: 300 }; return incluir(tipo, fluxo.orientacao === "horizontal" ? { x: m.x, y: o } : { x: o, y: m.y }); }
      return incluir(tipo, acoes.current?.meio() ?? { x: 300, y: 80 });
    }
    const h = fluxo.orientacao === "horizontal", r = fluxo.raias.find((x) => x.id === antes.raia_id)!, abs = absoluto(fluxo, antes);
    const nova = novaAtividade(tipo, r.id), cx = abs.x + antes.largura / 2, cy = abs.y + antes.altura / 2;
    const pos = h ? { x: abs.x + antes.largura + 50, y: cy - nova.altura / 2 } : { x: cx - nova.largura / 2, y: abs.y + antes.altura + 45 };
    const liga = tipo !== "anotacao" && antes.tipo !== "fim" && tipo !== "inicio";
    mudar({
      ...fluxo, atividades: [...fluxo.atividades, encaixar(fluxo, nova, r, pos)],
      conexoes: liga ? [...fluxo.conexoes, { id: crypto.randomUUID(), origem: antes.id, destino: nova.id, origem_lado: h ? "d" : "b", destino_lado: h ? "e" : "c", condicao: null }] : fluxo.conexoes,
    });
    setSel(new Set([nova.id]));
  };
  const comRaia = (f: Fluxo): Fluxo => ({ ...f, raias: [...f.raias, { id: crypto.randomUUID(), nome: `Raia ${f.raias.length + 1}`, tipo: "cargo", ordem: Math.max(0, ...f.raias.map((r) => r.ordem)) + 1, tamanho: f.orientacao === "horizontal" ? 150 : 220 }] });
  const apagar = () => {
    if (!fluxo || !sel.size) return;
    if (raia) return fluxo.atividades.some((a) => a.raia_id === raia.id) ? setApagarRaia(raia) : tirarRaia(raia);
    mudar(semAtividades(fluxo, sel)); setSel(new Set());
  };
  const tirarRaia = (r: Raia) => {
    if (!fluxo) return;
    const f = semAtividades(fluxo, new Set(fluxo.atividades.filter((a) => a.raia_id === r.id).map((a) => a.id)));
    mudar({ ...f, raias: f.raias.filter((x) => x.id !== r.id) }); setSel(new Set()); setApagarRaia(null);
  };
  const duplicar = () => {
    if (!fluxo) return;
    const copias = fluxo.atividades.filter((a) => sel.has(a.id)).map((a) => {
      const r = fluxo.raias.find((x) => x.id === a.raia_id)!, p = absoluto(fluxo, a);
      return encaixar(fluxo, { ...a, id: crypto.randomUUID(), chave: crypto.randomUUID() }, r, { x: p.x + 30, y: p.y + 30 });
    });
    if (!copias.length) return;
    mudar({ ...fluxo, atividades: [...fluxo.atividades, ...copias] }); setSel(new Set(copias.map((c) => c.id)));
  };
  const mudarAtividade = (parte: Partial<Atividade>, campo: string) => fluxo && atividade && mudar({ ...fluxo, atividades: fluxo.atividades.map((a) => (a.id === atividade.id ? { ...a, ...parte } : a)) }, `${atividade.id}:${campo}`);
  const pedirTroca = (para: string) => {
    if (!fluxo || !atividade || para === atividade.raia_id) return;
    const o = inicioDaRaia(fluxo, para), p = absoluto(fluxo, atividade);
    setTroca({ base: fluxo, itens: [{ id: atividade.id, para, ...(fluxo.orientacao === "horizontal" ? { x: p.x, y: o + atividade.y } : { x: o + atividade.x, y: p.y }) }] });
  };
  const confirmarTroca = () => {
    if (!troca) return;
    const { base, itens } = troca;
    mudar({ ...base, atividades: base.atividades.map((a) => { const t = itens.find((i) => i.id === a.id); return t ? encaixar(base, a, base.raias.find((r) => r.id === t.para)!, t) : a; }) });
    setTroca(null);
  };

  // ---- Teclado ----
  const teclas = useRef<(e: KeyboardEvent) => void>(() => {});
  teclas.current = (e) => {
    const cmd = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (cmd && k === "s") { e.preventDefault(); salvar(); return; }
    if ((e.target as HTMLElement).closest("input,textarea,[contenteditable],[role=dialog],[role=alertdialog]")) return;
    if (cmd && k === "z") { e.preventDefault(); if (e.shiftKey) voltar(futuro, passado); else voltar(passado, futuro); }
    else if (cmd && k === "y") { e.preventDefault(); voltar(futuro, passado); }
    else if (cmd && k === "d") { e.preventDefault(); duplicar(); }
    else if (k === "delete" || k === "backspace") { e.preventDefault(); apagar(); }
    else if (k === "escape") setSel(new Set());
  };
  useEffect(() => { const f = (e: KeyboardEvent) => teclas.current(e); window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, []);

  // ---- Tela ----
  const casca = (filho: React.ReactNode) => <div className="fixed inset-0 bg-background p-10 text-sm text-muted-foreground">{filho}</div>;
  if (hub.carregando || (versao && !fluxo && !erro)) return casca("Carregando…");
  if (!processo || !edita || !versao) return casca(<div className="space-y-4"><Aviso>{hub.erro ?? (!processo ? "Processo não encontrado." : !edita ? "Seu perfil não edita processos." : "Este processo não tem versão em edição. Abra uma na página do processo.")}</Aviso><Acao icone={ArrowLeft} onClick={() => navegar(processo ? `/processos/${id}` : "/processos")}>Voltar</Acao></div>);
  if (!fluxo) return casca(<Aviso>{erro}</Aviso>);
  const outros = hub.processos.filter((p) => p.id !== id && !p.arquivado_em);

  return (
    <div data-tela-cheia className="fixed inset-0 z-40 bg-background flex flex-col">
      <header className="shrink-0 flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 border-b border-border">
        <button onClick={sair} className={cn("flex items-center gap-2 min-w-0 text-left", FOCO)} aria-label="Voltar ao processo">
          <ArrowLeft className="w-4 h-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0"><span className="block text-sm font-semibold text-foreground truncate max-w-[340px]">{processo.nome}</span>
            <span className="block text-xs text-muted-foreground">{processo.codigo} · versão {versao.numero}, {STATUS[versao.status].toLowerCase()}{processo.demonstrativo && " · exemplo"}</span></span>
        </button>
        <span role="status" className={cn("text-xs", estado === "erro" ? "text-destructive dark:text-red-400" : "text-muted-foreground")}>
          {estado === "salvo" ? "Tudo salvo" : estado === "erro" ? erro : "Salvando…"}{estado === "erro" && <button onClick={() => { pendente.current = true; salvar(); }} className="ml-2 underline underline-offset-4">Tentar de novo</button>}
        </span>
        <div className="flex flex-wrap items-center gap-x-4 ml-auto">
          <Acao icone={Undo2} onClick={() => voltar(passado, futuro)} disabled={!passado.current.length}>Desfazer</Acao>
          <Acao icone={Redo2} onClick={() => voltar(futuro, passado)} disabled={!futuro.current.length}>Refazer</Acao>
          <Acao icone={Copy} onClick={duplicar} disabled={!fluxo.atividades.some((a) => sel.has(a.id))}>Duplicar</Acao>
          <Acao icone={Trash2} onClick={apagar} disabled={!sel.size}>Apagar</Acao>
          <Acao icone={RefreshCw} onClick={() => { mudar(virar(fluxo)); setTimeout(() => acoes.current?.centralizar(), 60); }}>{fluxo.orientacao === "horizontal" ? "Raias em pé" : "Raias deitadas"}</Acao>
          <Acao icone={Download} onClick={() => { setSel(new Set()); setTimeout(() => acoes.current && baixarImagem(acoes.current, `${processo.codigo} ${processo.nome}`), 80); }}>Imagem</Acao>
          <Acao icone={ListChecks} onClick={() => { setConferir(!conferir); setSel(new Set()); }}>{erros ? `Conferir (${erros})` : "Conferir"}</Acao>
        </div>
      </header>

      <p className="md:hidden p-6 text-sm text-muted-foreground">O desenho do fluxo é feito no computador. No celular, dá para consultar o processo.</p>
      <div className="hidden md:flex flex-1 min-h-0">
        <aside className="w-[132px] shrink-0 border-r border-border p-3 overflow-y-auto">
          <p className="text-xs text-muted-foreground mb-2">Arraste para a raia</p>
          <div className="space-y-1">
            {FORMAS.map((t) => (
              <button key={t} draggable onDragStart={(e) => { e.dataTransfer.setData("forma", t); e.dataTransfer.effectAllowed = "copy"; }} onClick={() => incluirDepois(t)}
                title="Arraste, ou clique para incluir depois da atividade selecionada" className={cn("w-full flex items-center gap-2 h-8 text-[13px] text-foreground hover:text-primary cursor-grab active:cursor-grabbing", FOCO)}>
                <Miniatura tipo={t} />{FORMA[t]}
              </button>
            ))}
          </div>
          <div className="mt-4 pt-3 border-t border-border"><Acao icone={Rows3} onClick={() => { const f = comRaia(fluxo); mudar(f); setSel(new Set([f.raias.at(-1)!.id])); }}>Nova raia</Acao></div>
        </aside>

        <div className="flex-1 min-w-0 relative">
          <Diagrama fluxo={fluxo} edita selecionados={sel} comProblema={comProblema} aoSelecionar={(s) => { setSel(s); if (s.size) setConferir(false); }} aoMudar={mudar}
            aoTrocarRaia={(itens, base) => setTroca({ itens, base })} aoSoltarForma={incluir} acoes={acoes} />
          {!fluxo.raias.length && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="pointer-events-auto text-center space-y-2 bg-background p-6">
                <p className="text-sm text-foreground">Comece pelas raias: uma para cada responsável.</p>
                <Acao icone={Plus} onClick={() => mudar(comRaia(comRaia(fluxo)))}>Criar duas raias</Acao>
              </div>
            </div>
          )}
        </div>

        {(conferir || atividade || conexao || raia) && (
          <aside className="w-[340px] shrink-0 border-l border-border overflow-y-auto">
            <div className="sticky top-0 z-10 bg-background flex items-center justify-between px-4 py-2 border-b border-border">
              <h2 className="text-sm font-display font-semibold text-foreground">{conferir ? "Conferência" : raia ? "Raia" : conexao ? "Seta" : FORMA[atividade!.tipo]}</h2>
              <button onClick={() => { setSel(new Set()); setConferir(false); }} aria-label="Fechar painel" className="text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4">
              {conferir ? (!problemas.length ? <p className="text-[13px] text-foreground">Nenhum problema. O fluxo pode ir para aprovação.</p> : (
                <>
                  <p className="text-[13px] text-muted-foreground mb-2">{erros ? "Em vermelho, o que impede enviar para aprovação." : "Só avisos: já dá para enviar para aprovação."}</p>
                  <ul>{problemas.map((p, i) => (
                    <li key={i} className="border-b border-border/60"><button disabled={!p.alvo} onClick={() => { if (!p.alvo) return; setConferir(false); setSel(new Set([p.alvo])); if (fluxo.atividades.some((a) => a.id === p.alvo)) acoes.current?.focar(p.alvo); }}
                      className={cn("w-full text-left py-2 text-[13px] enabled:hover:underline underline-offset-4", p.nivel === "erro" ? "text-destructive dark:text-red-400" : "text-foreground")}>{p.texto}</button></li>
                  ))}</ul>
                </>
              )) : atividade ? <EditarAtividade key={atividade.id} a={atividade} fluxo={fluxo} processos={outros} mudar={mudarAtividade} trocarRaia={pedirTroca} apagar={apagar} />
                : conexao ? (
                  <div className="space-y-4">
                    <label className="block space-y-1"><span className="text-xs text-muted-foreground">Condição (ex.: Sim, Não, Urgente)</span>
                      <Input autoFocus value={conexao.condicao ?? ""} className="h-8 text-[13px]" onChange={(e) => mudar({ ...fluxo, conexoes: fluxo.conexoes.map((c) => (c.id === conexao.id ? { ...c, condicao: e.target.value || null } : c)) }, conexao.id)} /></label>
                    <Acao icone={Trash2} onClick={apagar}>Apagar</Acao>
                  </div>
                ) : raia && (
                  <div className="space-y-4">
                    <label className="block space-y-1"><span className="text-xs text-muted-foreground">Quem responde</span>
                      <Input value={raia.nome} className="h-8 text-[13px]" onChange={(e) => mudar({ ...fluxo, raias: fluxo.raias.map((r) => (r.id === raia.id ? { ...r, nome: e.target.value } : r)) }, raia.id)} /></label>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">Tipo
                      <Escolha rotulo="Tipo" semVazio valor={raia.tipo} onChange={(v) => mudar({ ...fluxo, raias: fluxo.raias.map((r) => (r.id === raia.id ? { ...r, tipo: v as Raia["tipo"] } : r)) })} opcoes={Object.entries(TIPO_RAIA) as [string, string][]} /></div>
                    <label className="flex items-center justify-between text-xs text-muted-foreground">Largura da raia
                      <Input type="number" step={10} min={menorTamanho(fluxo, raia.id)} max={900} value={raia.tamanho} className="h-8 w-20 text-[13px] text-right"
                        onChange={(e) => { const t = Number(e.target.value); if (t >= menorTamanho(fluxo, raia.id) && t <= 900) mudar({ ...fluxo, raias: fluxo.raias.map((r) => (r.id === raia.id ? { ...r, tamanho: t } : r)) }, `${raia.id}t`); }} /></label>
                    <div className="flex gap-4">
                      <Acao icone={ArrowUp} disabled={raias[0].id === raia.id} onClick={() => mudar(moverRaia(fluxo, raia.id, -1))}>{fluxo.orientacao === "horizontal" ? "Subir" : "Para a esquerda"}</Acao>
                      <Acao icone={ArrowDown} disabled={raias.at(-1)!.id === raia.id} onClick={() => mudar(moverRaia(fluxo, raia.id, 1))}>{fluxo.orientacao === "horizontal" ? "Descer" : "Para a direita"}</Acao>
                    </div>
                    <Acao icone={Trash2} onClick={apagar}>Apagar raia</Acao>
                  </div>
                )}
            </div>
          </aside>
        )}
      </div>

      <Confirma aberto={!!troca} titulo="Mudar o responsável?" acao="Mudar responsável" aoFechar={() => setTroca(null)} aoConfirmar={confirmarTroca}>
        {troca?.itens.map((t) => { const a = troca.base.atividades.find((x) => x.id === t.id)!, n = (r: string) => troca.base.raias.find((x) => x.id === r)?.nome || "Sem nome"; return <span key={t.id} className="block">"{nomeDe(a)}" passa de {n(a.raia_id)} para {n(t.para)}.</span>; })}
      </Confirma>
      <Confirma aberto={!!apagarRaia} titulo="Apagar a raia?" acao="Apagar raia" aoFechar={() => setApagarRaia(null)} aoConfirmar={() => apagarRaia && tirarRaia(apagarRaia)}>
        A raia "{apagarRaia?.nome}" tem {fluxo.atividades.filter((a) => a.raia_id === apagarRaia?.id).length} itens, que serão apagados junto. Para mantê-los, mova-os antes para outra raia.
      </Confirma>
    </div>
  );
}

function Confirma({ aberto, titulo, acao, aoFechar, aoConfirmar, children }: { aberto: boolean; titulo: string; acao: string; aoFechar: () => void; aoConfirmar: () => void; children: React.ReactNode }) {
  return (
    <AlertDialog open={aberto} onOpenChange={(v) => !v && aoFechar()}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{titulo}</AlertDialogTitle><AlertDialogDescription asChild><div>{children}</div></AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={aoConfirmar}>{acao}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  );
}
function Miniatura({ tipo }: { tipo: TipoForma }) {
  const b = "border-foreground/60 shrink-0";
  if (tipo === "decisao" || tipo === "paralelo") return <span aria-hidden className="w-5 flex justify-center"><span className={cn("w-3 h-3 rotate-45 border flex items-center justify-center", b)}>{tipo === "paralelo" && <span className="-rotate-45 text-[9px] leading-none">+</span>}</span></span>;
  if (tipo === "inicio" || tipo === "fim" || tipo === "espera") return <span aria-hidden className="w-5 flex justify-center"><span className={cn("w-3.5 h-3.5 rounded-full", tipo === "fim" ? "border-[3px]" : tipo === "espera" ? "border border-dashed" : "border", b)} /></span>;
  if (tipo === "anotacao") return <span aria-hidden className={cn("w-5 h-3.5 border-l-2", b)} />;
  return <span aria-hidden className={cn("w-5 h-3.5 rounded-[3px]", tipo === "subprocesso" ? "border-2" : "border", b)} />;
}
