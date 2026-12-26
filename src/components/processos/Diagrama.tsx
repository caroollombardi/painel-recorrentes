import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background, BaseEdge, ConnectionMode, EdgeLabelRenderer, getSmoothStepPath, Handle, MarkerType, MiniMap, NodeResizer, Panel, Position, ReactFlow, ReactFlowProvider,
  applyNodeChanges, getNodesBounds, useReactFlow, useStore, type Connection, type Edge, type EdgeProps, type Node, type NodeChange, type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Bot, Clock, Maximize2, Minus, Plus, Scan, Workflow } from "lucide-react";
import { cn } from "@/lib/utils";
import { absoluto, CABECA, comprimento, emOrdem, encaixar, inicioDaRaia, menorTamanho, nomeDe, raiaNoPonto, raiasEmOrdem } from "@/lib/processos/fluxo";
import type { Atividade, Conexao, Fluxo, Lado, Raia, TipoForma } from "@/lib/processos/tipos";

const LADOS: [Lado, Position][] = [["c", Position.Top], ["d", Position.Right], ["b", Position.Bottom], ["e", Position.Left]];
const TRACO = "hsl(var(--foreground) / 0.55)";

type NoRaia = Node<{ raia: Raia; horizontal: boolean; edita: boolean; minimo: number; aoRedimensionar?: (t: number) => void }, "raia">;
type NoForma = Node<{ a: Atividade; edita: boolean; problema: boolean; rotuloAcima: boolean; aoRedimensionar?: (id: string, w: number, h: number, x: number, y: number) => void }, "forma">;

const FormaRaia = memo(({ data: { raia, horizontal, edita, minimo, aoRedimensionar }, selected, width, height }: NodeProps<NoRaia>) => (
  <div className={cn("h-full w-full border bg-card", selected ? "border-primary" : "border-border")} style={{ width, height }}>
    <div className={cn("absolute flex items-center justify-center text-center text-[13px] font-semibold text-foreground overflow-hidden bg-muted", horizontal ? "inset-y-0 left-0 border-r px-1" : "inset-x-0 top-0 border-b px-2", selected ? "border-primary" : "border-border")}
      style={horizontal ? { width: CABECA, writingMode: "vertical-rl", transform: "rotate(180deg)", borderRightWidth: 0, borderLeftWidth: 1 } : { height: CABECA }}>
      <span className="line-clamp-2">{raia.nome || "Sem nome"}</span>
    </div>
    {edita && (
      <NodeResizer isVisible={selected} minWidth={horizontal ? width : minimo} maxWidth={horizontal ? width : 900} minHeight={horizontal ? minimo : height} maxHeight={horizontal ? 900 : height}
        lineClassName="!border-primary" handleClassName="!bg-primary !border-0" onResizeEnd={(_, p) => aoRedimensionar?.(Math.round(horizontal ? p.height : p.width))} />
    )}
  </div>
));

const Forma = memo(({ id, data: { a, edita, problema, rotuloAcima, aoRedimensionar }, selected }: NodeProps<NoForma>) => {
  const borda = selected ? "border-primary" : problema ? "border-destructive" : "border-foreground/50";
  const caixa = a.tipo === "atividade" || a.tipo === "subprocesso" || a.tipo === "anotacao";
  const losango = a.tipo === "decisao" || a.tipo === "paralelo";
  return (
    <div className="relative w-full h-full" title={a.tipo === "anotacao" ? undefined : nomeDe(a)}>
      {edita && caixa && (
        <NodeResizer isVisible={selected} minWidth={90} minHeight={40} lineClassName="!border-primary" handleClassName="!bg-primary !border-0"
          onResizeEnd={(_, p) => aoRedimensionar?.(id, Math.round(p.width), Math.round(p.height), Math.round(p.x), Math.round(p.y))} />
      )}
      {caixa && a.tipo !== "anotacao" && (
        <div className={cn("w-full h-full flex items-center justify-center rounded-md border bg-background px-2 text-center", borda, selected && "ring-1 ring-primary", a.tipo === "subprocesso" && "border-2")}>
          <span className={cn("text-xs leading-snug line-clamp-3", a.nome ? "text-foreground" : "text-muted-foreground italic")}>{nomeDe(a)}</span>
          {a.tipo === "subprocesso" && <Workflow className="absolute bottom-1 right-1 w-3 h-3 text-muted-foreground" />}
          {a.execucao === "automatizada" && <Bot className="absolute top-1 right-1 w-3 h-3 text-muted-foreground" aria-label="Automatizada" />}
        </div>
      )}
      {a.tipo === "anotacao" && <div className={cn("w-full h-full border-l-2 pl-2 text-xs leading-snug text-muted-foreground whitespace-pre-line overflow-hidden", selected ? "border-primary" : "border-foreground/40")}>{a.nome || "Escreva a anotação"}</div>}
      {losango && <div className={cn("absolute inset-[15%] rotate-45 border bg-background", borda)} />}
      {losango && <span className="absolute inset-0 flex items-center justify-center text-base leading-none text-foreground/70">{a.tipo === "decisao" ? "?" : "+"}</span>}
      {(a.tipo === "inicio" || a.tipo === "fim" || a.tipo === "espera") && (
        <div className={cn("w-full h-full rounded-full bg-background flex items-center justify-center", a.tipo === "fim" ? "border-4" : "border-2", borda)}>
          {a.tipo === "espera" && <Clock className="w-4 h-4 text-foreground/70" />}
        </div>
      )}
      {!caixa && a.nome && <span className={cn("absolute left-1/2 -translate-x-1/2 w-[130px] text-center text-[11px] leading-tight text-foreground line-clamp-2 pointer-events-none", rotuloAcima ? "bottom-full mb-1" : "top-full mt-1")}>{a.nome}</span>}
      {a.tipo !== "anotacao" && LADOS.map(([l, p]) => (
        <Handle key={l} id={l} type="source" position={p} isConnectable={edita} className={cn("!w-px !h-px !min-w-0 !min-h-0 !bg-transparent !border-0 transition-opacity after:absolute after:-inset-[5px] after:rounded-full after:bg-primary", edita ? cn(selected ? "opacity-100" : "opacity-0 hover:opacity-100") : "!opacity-0 !pointer-events-none")} />
      ))}
    </div>
  );
});

function Seta({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, label, selected, style }: EdgeProps) {
  const [d, x, y] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 6 });
  return (
    <>
      <BaseEdge path={d} markerEnd={markerEnd} interactionWidth={18} style={style} />
      {label && (
        <EdgeLabelRenderer>
          <span className={cn("absolute px-1.5 py-0.5 text-[11px] bg-card rounded-sm pointer-events-none max-w-[140px] text-center leading-tight", selected ? "text-primary" : "text-foreground")}
            style={{ transform: `translate(-50%,-50%) translate(${x}px,${y}px)`, zIndex: 5 }}>{label}</span>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
const TIPOS_NO = { raia: FormaRaia, forma: Forma }, TIPOS_SETA = { seta: Seta };

export interface AcoesDiagrama { centralizar: () => void; focar: (id: string) => void; elemento: () => HTMLElement | null; limites: () => { x: number; y: number; width: number; height: number }; meio: () => { x: number; y: number } }
interface Props {
  fluxo: Fluxo; edita?: boolean; selecionados: Set<string>; comProblema?: Set<string>;
  aoSelecionar: (ids: Set<string>) => void;
  aoMudar?: (f: Fluxo) => void;
  /** Atividades soltas em outra raia: a troca de responsável só acontece depois de confirmada. */
  aoTrocarRaia?: (trocas: { id: string; para: string; x: number; y: number }[], semTroca: Fluxo) => void;
  aoSoltarForma?: (tipo: TipoForma, p: { x: number; y: number }) => void;
  acoes?: React.MutableRefObject<AcoesDiagrama | null>;
}

/** Espaço em volta do fluxo; embaixo ficam os botões de zoom. */
const EM_VOLTA = 20, EMBAIXO = 60, FOLGA = { x: `${EM_VOLTA}px`, top: `${EM_VOLTA}px`, bottom: `${EMBAIXO}px` } as const;
/** Abaixo deste zoom a letra das atividades fica pequena demais para ler. */
const LEGIVEL = 0.9;

/** Ao arrastar o fluxo, o nome das raias sairia da tela. Ele fica preso na borda, para sempre se saber de quem é o passo. */
function NomesPresos({ f, horizontal }: { f: Fluxo; horizontal: boolean }) {
  const [x, y, z] = useStore((s) => s.transform), W = useStore((s) => s.width), H = useStore((s) => s.height);
  if ((horizontal ? x : y) >= 0) return null; // a faixa com os nomes ainda está na tela
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden pointer-events-none z-[4]">{raiasEmOrdem(f).map((r) => {
      const inicio = inicioDaRaia(f, r.id) * z + (horizontal ? y : x), de = Math.max(0, inicio), ate = Math.min(horizontal ? H : W, inicio + r.tamanho * z);
      return ate - de > 28 && (
        <div key={r.id} className="absolute flex items-center justify-center text-center bg-muted border-border text-[11px] font-semibold leading-tight text-foreground overflow-hidden px-1"
          style={horizontal ? { left: 0, top: de, height: ate - de, width: 34, writingMode: "vertical-rl", transform: "rotate(180deg)", borderLeftWidth: 1, borderTopWidth: 1 } : { top: 0, left: de, width: ate - de, height: 34, borderBottomWidth: 1, borderRightWidth: 1 }}>
          <span className="line-clamp-2">{r.nome}</span>
        </div>
      );
    })}</div>
  );
}

export function Diagrama(p: Props) { return <ReactFlowProvider><Interno {...p} /></ReactFlowProvider>; }

function Interno({ fluxo: f, edita = false, selecionados, comProblema, aoSelecionar, aoMudar, aoTrocarRaia, aoSoltarForma, acoes }: Props) {
  const rf = useReactFlow();
  const caixa = useRef<HTMLDivElement>(null);
  const horizontal = f.orientacao === "horizontal";
  const atual = useRef({ f, aoMudar }); atual.current = { f, aoMudar };
  const [guias, setGuias] = useState<{ x?: number; y?: number }>({});

  const redimRaia = useCallback((id: string) => (t: number) => { const { f, aoMudar } = atual.current; aoMudar?.({ ...f, raias: f.raias.map((r) => (r.id === id ? { ...r, tamanho: Math.min(900, Math.max(t, menorTamanho(f, id))) } : r)) }); }, []);
  const redimForma = useCallback((id: string, largura: number, altura: number, x: number, y: number) => {
    const { f, aoMudar } = atual.current;
    const a = { ...f.atividades.find((q) => q.id === id)!, largura, altura, x, y }, raia = f.raias.find((r) => r.id === a.raia_id)!;
    const preciso = (horizontal ? altura : largura) + 20;
    const g = { ...f, raias: f.raias.map((r) => (r.id === raia.id ? { ...r, tamanho: Math.max(r.tamanho, preciso) } : r)) };
    const nova = encaixar(g, a, g.raias.find((r) => r.id === raia.id)!, absoluto(g, a));
    aoMudar?.({ ...g, atividades: g.atividades.map((q) => (q.id === id ? nova : q)) });
  }, [horizontal]);

  const doModelo = useMemo<Node[]>(() => {
    const total = comprimento(f);
    // O nome de círculos e losangos fica do lado por onde não passa seta
    const usaLado = (id: string, l: Lado) => f.conexoes.some((c) => (c.origem === id && c.origem_lado === l) || (c.destino === id && c.destino_lado === l));
    return [
      ...raiasEmOrdem(f).map((raia): NoRaia => {
        const o = inicioDaRaia(f, raia.id), [width, height] = horizontal ? [total, raia.tamanho] : [raia.tamanho, total];
        return { id: raia.id, type: "raia", position: horizontal ? { x: 0, y: o } : { x: o, y: 0 }, width, height, draggable: false, connectable: false, selectable: edita, focusable: edita, zIndex: 0,
          selected: selecionados.has(raia.id), data: { raia, horizontal, edita, minimo: menorTamanho(f, raia.id), aoRedimensionar: redimRaia(raia.id) } };
      }),
      ...f.atividades.map((a): NoForma => ({
        id: a.id, type: "forma", parentId: a.raia_id, position: { x: a.x, y: a.y }, width: a.largura, height: a.altura, zIndex: 10, selected: selecionados.has(a.id),
        ariaLabel: `${nomeDe(a)}, ${f.raias.find((r) => r.id === a.raia_id)?.nome ?? ""}`, data: { a, edita, problema: !!comProblema?.has(a.id), rotuloAcima: usaLado(a.id, "b") && !usaLado(a.id, "c"), aoRedimensionar: redimForma },
      })),
    ];
  }, [f, horizontal, edita, selecionados, comProblema, redimRaia, redimForma]);
  const [nos, setNos] = useState<Node[]>(doModelo);
  useEffect(() => setNos(doModelo), [doModelo]);

  const setas = useMemo<Edge[]>(() => f.conexoes.map((c) => {
    const sel = selecionados.has(c.id), cor = sel ? "hsl(var(--primary))" : TRACO;
    return { id: c.id, type: "seta", source: c.origem, target: c.destino, sourceHandle: c.origem_lado, targetHandle: c.destino_lado, label: c.condicao ?? undefined, selected: sel, selectable: edita, focusable: edita,
      style: { stroke: cor, strokeWidth: sel ? 2 : 1.25 }, markerEnd: { type: MarkerType.ArrowClosed, color: cor, width: 16, height: 16 } };
  }), [f.conexoes, selecionados, edita]);

  const mudaram = (ms: NodeChange[]) => {
    // A seleção é nossa (vale também para setas); o resto é o arrasto em andamento
    setNos((n) => applyNodeChanges(ms.filter((m) => m.type !== "select" && m.type !== "remove"), n));
  };
  const clicou = (id: string, e: React.MouseEvent) => {
    const novo = new Set(edita && (e.shiftKey || e.ctrlKey || e.metaKey) ? selecionados : []);
    if (novo.has(id)) novo.delete(id); else novo.add(id);
    aoSelecionar(novo);
  };
  const conectar = (c: Connection) => {
    if (!c.source || !c.target || c.source === c.target || f.conexoes.some((x) => x.origem === c.source && x.destino === c.target)) return;
    const nova: Conexao = { id: crypto.randomUUID(), origem: c.source, destino: c.target, origem_lado: (c.sourceHandle ?? "d") as Lado, destino_lado: (c.targetHandle ?? "e") as Lado, condicao: null };
    aoMudar?.({ ...f, conexoes: [...f.conexoes, nova] });
    aoSelecionar(new Set([nova.id]));
  };

  // Alinhamento: perto do centro de outra forma, mostra a guia e encaixa ao soltar
  const alinhar = (no: Node) => {
    const a = f.atividades.find((x) => x.id === no.id)!, base = absoluto(f, { raia_id: a.raia_id, ...no.position });
    const cx = base.x + a.largura / 2, cy = base.y + a.altura / 2;
    let gx: number | undefined, gy: number | undefined;
    for (const o of f.atividades) {
      if (o.id === a.id || o.tipo === "anotacao") continue;
      const b = absoluto(f, o), ox = b.x + o.largura / 2, oy = b.y + o.altura / 2;
      if (Math.abs(ox - cx) < 7) gx = ox; if (Math.abs(oy - cy) < 7) gy = oy;
    }
    return { a, x: gx !== undefined ? gx - a.largura / 2 : base.x, y: gy !== undefined ? gy - a.altura / 2 : base.y, guias: { x: gx, y: gy } };
  };
  const soltou = (_: unknown, principal: Node, todos: Node[]) => {
    setGuias({});
    const trocas: { id: string; para: string; x: number; y: number }[] = [], novas = new Map<string, Atividade>();
    for (const n of todos.length ? todos : [principal]) {
      if (n.type !== "forma") continue;
      const { a, x, y } = todos.length > 1 ? { a: f.atividades.find((q) => q.id === n.id)!, ...absoluto(f, { raia_id: f.atividades.find((q) => q.id === n.id)!.raia_id, ...n.position }) } : alinhar(n);
      const de = f.raias.find((r) => r.id === a.raia_id)!, para = raiaNoPonto(f, x + a.largura / 2, y + a.altura / 2) ?? de;
      if (para.id !== de.id) trocas.push({ id: a.id, para: para.id, x, y }); else novas.set(a.id, encaixar(f, a, de, { x, y }));
    }
    const semTroca = { ...f, atividades: f.atividades.map((a) => novas.get(a.id) ?? a) };
    if (trocas.length) { setNos(doModelo); aoTrocarRaia?.(trocas, semTroca); }
    else if (semTroca.atividades.some((a, i) => a.x !== f.atividades[i].x || a.y !== f.atividades[i].y)) aoMudar?.(semTroca); else setNos(doModelo);
  };

  useEffect(() => {
    if (!acoes) return;
    acoes.current = {
      centralizar: () => { rf.fitView({ padding: FOLGA, duration: 200 }); },
      focar: (id) => { rf.fitView({ nodes: [{ id }], maxZoom: 1, duration: 300 }); },
      elemento: () => caixa.current?.querySelector<HTMLElement>(".react-flow__viewport") ?? null,
      limites: () => getNodesBounds(rf.getNodes().filter((n) => n.type === "raia")),
      meio: () => { const r = caixa.current!.getBoundingClientRect(); return rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); },
    };
  });
  const compr = comprimento(f), larg = f.raias.reduce((n, r) => n + r.tamanho, 0), [w, h] = horizontal ? [compr, larg] : [larg, compr];
  // Fluxo que não cabe com letra legível abre no começo dele, ou no passo escolhido, em vez de abrir inteiro e minúsculo
  const abrir = () => {
    const { width: W, height: H } = caixa.current!.getBoundingClientRect(), livreX = W - EM_VOLTA * 2, livreY = H - EM_VOLTA - EMBAIXO;
    const escolhido = f.atividades.find((a) => selecionados.has(a.id)), alvo = escolhido ?? f.atividades.find((a) => a.tipo === "inicio") ?? f.atividades[0];
    const inteiro = Math.min(livreX / w, livreY / h);
    if (!alvo || inteiro >= LEGIVEL) { rf.fitView({ padding: FOLGA, maxZoom: Math.max(1, LEGIVEL) }); return; }
    const zoom = Math.min(1, Math.max(LEGIVEL, livreY / h)), p = absoluto(f, alvo);
    // Com muitas raias, o segundo passo pode estar bem longe do primeiro: enquadra os primeiros que cabem juntos
    let [de, ate] = horizontal ? [p.y, p.y + alvo.altura] : [p.x, p.x + alvo.largura];
    for (const a of escolhido ? [] : emOrdem(f).filter((q) => q.tipo !== "anotacao").slice(0, 4)) {
      const q = absoluto(f, a), [i, j] = horizontal ? [q.y, q.y + a.altura] : [q.x, q.x + a.largura], [d, t] = [Math.min(de, i), Math.max(ate, j)];
      if ((t - d) * zoom > (horizontal ? livreY : livreX)) break;
      [de, ate] = [d, t];
    }
    const meio = (de + ate) / 2;
    // Mantém o alvo no meio, sem sobrar vazio de um lado enquanto há fluxo escondido do outro
    const eixo = (centro: number, tamanho: number, livre: number) => (tamanho * zoom <= livre ? EM_VOLTA : Math.min(EM_VOLTA, Math.max(EM_VOLTA + livre - tamanho * zoom, EM_VOLTA + livre / 2 - centro * zoom)));
    rf.setViewport({ x: eixo(horizontal ? p.x + alvo.largura / 2 : meio, w, livreX), y: eixo(horizontal ? meio : p.y + alvo.altura / 2, h, livreY), zoom });
  };
  // Na leitura, o painel do passo ocupa parte da tela: o passo escolhido não pode ficar escondido atrás dele
  const escolhida = !edita && selecionados.size === 1 ? [...selecionados][0] : null;
  useEffect(() => {
    const a = escolhida && atual.current.f.atividades.find((q) => q.id === escolhida);
    if (!a) return;
    const t = setTimeout(() => {
      const c = caixa.current?.getBoundingClientRect(), painel = caixa.current?.closest("[data-tela-cheia]")?.querySelector("aside")?.getBoundingClientRect();
      if (!c?.width) return;
      const livreY = painel && painel.width >= c.width ? painel.top - c.top : c.height, z = rf.getZoom(), p = absoluto(atual.current.f, a), cx = p.x + a.largura / 2, cy = p.y + a.altura / 2;
      const s = rf.flowToScreenPosition({ x: cx, y: cy }), mx = (a.largura / 2) * z + 8, my = (a.altura / 2) * z + 8;
      if (s.x - mx < c.left || s.x + mx > c.right || s.y - my < c.top || s.y + my > c.top + livreY) rf.setViewport({ x: c.width / 2 - cx * z, y: livreY / 2 - cy * z, zoom: z }, { duration: 200 });
    }, 80);
    return () => clearTimeout(t);
  }, [escolhida, rf]);
  // O mapinha só ajuda quando uma parte do fluxo está fora da tela
  const temMais = useStore((s) => { const [x, y, z] = s.transform; return x < -1 || y < -1 || x + w * z > s.width + 1 || y + h * z > s.height + 1; });
  const ver = rf.flowToScreenPosition({ x: guias.x ?? 0, y: guias.y ?? 0 }), r = caixa.current?.getBoundingClientRect();
  const BOTAO = "w-8 h-8 flex items-center justify-center text-foreground hover:text-primary";

  return (
    <div ref={caixa} className="relative w-full h-full bg-background" onDragOver={(e) => { if (edita) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
      onDrop={(e) => { const t = e.dataTransfer.getData("forma") as TipoForma; if (edita && t) { e.preventDefault(); aoSoltarForma?.(t, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY })); } }}>
      <ReactFlow nodes={nos} edges={setas} nodeTypes={TIPOS_NO} edgeTypes={TIPOS_SETA} onNodesChange={mudaram}
        onNodeClick={(e, n) => clicou(n.id, e)} onEdgeClick={(e, s) => edita && clicou(s.id, e)} onPaneClick={() => aoSelecionar(new Set())}
        onSelectionChange={({ nodes }) => { if (edita && nodes.length > 1) aoSelecionar(new Set(nodes.filter((n) => n.type === "forma").map((n) => n.id))); }}
        onConnect={conectar} onNodeDrag={(_, n, t) => setGuias(t.length > 1 || n.type !== "forma" ? {} : alinhar(n).guias)} onNodeDragStop={soltou}
        onNodesDelete={undefined} deleteKeyCode={null} connectionMode={ConnectionMode.Loose} nodesDraggable={edita} nodesConnectable={edita} elementsSelectable
        snapToGrid={edita} snapGrid={[5, 5]} minZoom={0.15} maxZoom={2} onInit={abrir} proOptions={{ hideAttribution: false }} zoomOnDoubleClick={false} panOnScroll={false}
        onKeyDown={(e) => { const id = (e.target as HTMLElement).closest?.("[data-id]")?.getAttribute("data-id"); if ((e.key === "Enter" || e.key === " ") && id) { e.preventDefault(); aoSelecionar(new Set([id])); } }}>
        <Background gap={20} size={1} color="hsl(var(--foreground) / 0.12)" />
        {temMais && <MiniMap pannable zoomable className="!bg-card !border !border-border !m-3 hidden sm:block" style={{ width: 150, height: 90 }} maskColor="hsl(var(--foreground) / 0.08)"
          nodeColor={(n) => (n.type === "raia" ? "hsl(var(--muted))" : selecionados.has(n.id) ? "hsl(var(--primary))" : "hsl(var(--foreground) / 0.35)")} />}
        <NomesPresos f={f} horizontal={horizontal} />
        <Panel position="bottom-left" className="!m-3 flex border border-border bg-card rounded-md">
          <button type="button" className={BOTAO} aria-label="Diminuir zoom" title="Diminuir zoom" onClick={() => rf.zoomOut({ duration: 150 })}><Minus className="w-4 h-4" /></button>
          <button type="button" className={BOTAO} aria-label="Aumentar zoom" title="Aumentar zoom" onClick={() => rf.zoomIn({ duration: 150 })}><Plus className="w-4 h-4" /></button>
          <button type="button" className={BOTAO} aria-label="Ver tudo" title="Ver tudo" onClick={() => rf.fitView({ padding: FOLGA, duration: 200 })}><Scan className="w-4 h-4" /></button>
          <button type="button" className={BOTAO} aria-label="Tela cheia" title="Tela cheia" onClick={() => {
            const alvo = caixa.current?.closest<HTMLElement>("[data-tela-cheia]") ?? caixa.current; if (document.fullscreenElement) document.exitFullscreen(); else alvo?.requestFullscreen?.();
          }}><Maximize2 className="w-4 h-4" /></button>
        </Panel>
      </ReactFlow>
      {r && guias.x !== undefined && <span className="absolute inset-y-0 w-px bg-primary pointer-events-none" style={{ left: ver.x - r.left }} />}
      {r && guias.y !== undefined && <span className="absolute inset-x-0 h-px bg-primary pointer-events-none" style={{ top: ver.y - r.top }} />}
    </div>
  );
}

/** Gera um PNG do desenho inteiro, com fundo branco, qualquer que seja o zoom. */
export async function baixarImagem(acoes: AcoesDiagrama, nome: string) {
  const { toPng } = await import("html-to-image");
  const el = acoes.elemento(), b = acoes.limites();
  if (!el) return;
  const m = 24, largura = Math.ceil(b.width + m * 2), altura = Math.ceil(b.height + m * 2);
  const url = await toPng(el, { width: largura, height: altura, pixelRatio: Math.min(2, 8000 / Math.max(largura, altura)), backgroundColor: getComputedStyle(document.body).backgroundColor,
    style: { width: `${largura}px`, height: `${altura}px`, transform: `translate(${m - b.x}px, ${m - b.y}px) scale(1)` } });
  Object.assign(document.createElement("a"), { href: url, download: `${nome}.png` }).click();
}
