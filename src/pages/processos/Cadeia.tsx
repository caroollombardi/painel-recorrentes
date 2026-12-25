import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronRight, Pencil, Plus, X } from "lucide-react";
import { Acao, FOCO, Pagina } from "@/components/minimal";
import { Migalhas, NovoProcesso, TelaHub, textoStatus } from "@/components/processos/comum";
import { useHub, usePermissoes, type ProcessoLista } from "@/lib/processos/dados";
import { cn } from "@/lib/utils";
import { CADEIA, cobertura, explicar, PERGUNTAS, type Explicacao } from "@/lib/processos/cadeia-textos";
import { NIVEL, TIPO_MACRO, type Macro, type TipoMacro } from "@/lib/processos/tipos";

const plural = (n: number) => `${n} ${n === 1 ? "processo" : "processos"}`;
const PAPEL: Record<TipoMacro, string> = { estrategico: "direcionam a operação", finalistico: "entregam valor ao cliente", suporte: "sustentam a operação" };

// O contorno é sombra, e não borda: a borda é arredondada pelo navegador e ficava mais fina que as ligações
const corDoElo = (n: number, sel: boolean) => (sel ? "[--c:hsl(var(--primary))] bg-primary text-[#0A0A0A]" : n ? "[--c:hsl(var(--primary))] text-foreground hover:bg-primary/15 group-hover:bg-primary/15" : "[--c:hsl(var(--elo))] text-muted-foreground hover:text-foreground hover:bg-foreground/5 group-hover:text-foreground group-hover:bg-foreground/5");

/** N1: a cadeia. Clicar num tema (N2) abre, logo abaixo dele, os processos (N3 a N5). */
export default function Cadeia() {
  const hub = useHub();
  const navegar = useNavigate();
  const { edita, veTudo } = usePermissoes();
  const [params, setParams] = useSearchParams();
  const [novo, setNovo] = useState(false);
  const aberto = hub.macros.find((m) => m.id === params.get("macro") && m.ativo);
  const feito = cobertura(hub.macros, hub.processos);
  const faixa = (t: TipoMacro) => hub.macros.filter((m) => m.tipo === t && m.ativo);
  const alternar = (m: Macro) => setParams(aberto?.id === m.id ? {} : { macro: m.id }, { replace: true });
  const elos = faixa("finalistico");

  const camada = (t: TipoMacro, conteudo: React.ReactNode) => (
    <section aria-label={TIPO_MACRO[t]}>
      <h2 className="text-[15px] font-medium text-foreground">{TIPO_MACRO[t]} <span className="font-normal text-muted-foreground">{PAPEL[t]}</span></h2>
      {conteudo}
      {aberto?.tipo === t && (
        <Detalhe key={aberto.id} macro={aberto} fechar={() => setParams({}, { replace: true })} novo={edita ? () => setNovo(true) : undefined}>
          <Arvore processos={hub.processos.filter((p) => !p.arquivado_em && p.macroprocesso_id === aberto.id)} status={veTudo} />
        </Detalhe>
      )}
    </section>
  );
  const temas = (t: TipoMacro) => (
    <ul className="mt-3 flex flex-wrap gap-2.5">{faixa(t).map((m) => {
      const n = feito.por(m.id), sel = aberto?.id === m.id;
      return (
        <li key={m.id} className="flex-auto">
          <button onClick={() => alternar(m)} aria-expanded={sel} className={cn("w-full h-10 px-4 flex items-center justify-between gap-3 text-left text-[14px] shadow-[inset_0_0_0_1.5px_var(--c)] transition-colors", FOCO, "rounded-full", corDoElo(n, sel))}>
            {m.nome}<span className={n ? cn("text-[13px] tabular-nums", !sel && "text-muted-foreground") : "sr-only"} title={plural(n)}>{n || "ainda sem processo"}</span>
          </button>
        </li>
      );
    })}</ul>
  );

  return (
    <TelaHub hub={hub}>
      <Pagina titulo="Cadeia de valor" caminho={<Migalhas itens={[["Processos", "/processos"], ["Cadeia de valor"]]} />}
        apoio={feito.processos ? `${plural(feito.processos)} em ${feito.escritos} dos ${feito.temas} temas. Em laranja, os elos que já têm processo.` : "Ainda não há processos publicados."}
        acoes={edita && <Acao icone={Pencil} onClick={() => navegar("/processos/estrutura")}>Editar estrutura</Acao>}>
        <div className="space-y-8 !mt-8">
        {camada("estrategico", temas("estrategico"))}
        {camada("finalistico", (
          <ol className="mt-4 grid grid-cols-1 md:grid-cols-4 xl:grid-cols-8 md:gap-y-10">{elos.map((m, i) => {
            const n = feito.por(m.id), sel = aberto?.id === m.id, seguinte = elos[i + 1];
            return (
              <li key={m.id} className="relative h-[88px] md:h-auto md:max-xl:[&:nth-child(4n)>svg]:hidden">
                <button onClick={() => alternar(m)} aria-expanded={sel} className={cn("group flex items-center md:block w-full text-left", FOCO)}>
                  <span className={cn("relative flex items-center justify-center shrink-0 w-[46px] h-[64px] md:h-[46px] rounded-full font-marca italic text-[21px] transition-colors",
                    sel ? "z-30" : "z-10 shadow-[0_0_0_2px_hsl(var(--background)),inset_0_0_0_3px_var(--c),inset_0_0_0_5px_hsl(var(--background))]", seguinte ? "md:w-[calc(100%-38px)]" : "md:w-full", corDoElo(n, sel))}>{i + 1}</span>
                  <span className="block pl-5 md:pl-0 md:pr-4 md:mt-3.5">
                    <span className={cn("block text-[15px] md:text-[14px] leading-[1.35]", n || sel ? "text-foreground" : "text-muted-foreground group-hover:text-foreground")}>{m.nome}</span>
                    <span className={n ? "block text-[13px] text-muted-foreground mt-1" : "sr-only"}>{n ? plural(n) : "ainda sem processo"}</span>
                  </span>
                </button>
                {seguinte && <Ligacao acesa={n > 0 && feito.por(seguinte.id) > 0} />}
              </li>
            );
          })}</ol>
        ))}
        {camada("suporte", temas("suporte"))}
        {!aberto && <div className="border-t border-border pt-5"><Explica texto={CADEIA} /></div>}
        </div>
      </Pagina>
      {novo && <NovoProcesso hub={hub} aberto inicial={{ macro: aberto?.id }} aoFechar={() => setNovo(false)} aoCriar={(id) => navegar(`/processos/${id}`)} />}
    </TelaHub>
  );
}

// O elo do meio passa por dentro dos dois vizinhos: uma metade por cima deles e a outra por baixo
const DEITADO = { caixa: "0 0 66 22", cima: "M1.5 11A9.5 9.5 0 0 1 11 1.5H55A9.5 9.5 0 0 1 64.5 11", baixo: "M64.5 11A9.5 9.5 0 0 1 55 20.5H11A9.5 9.5 0 0 1 1.5 11", lugar: "hidden md:block left-[calc(100%-52px)] top-[12px] w-[66px] h-[22px]" };
const EM_PE = { caixa: "0 0 22 52", cima: "M11 50.5A9.5 9.5 0 0 1 1.5 41V11A9.5 9.5 0 0 1 11 1.5", baixo: "M11 1.5A9.5 9.5 0 0 1 20.5 11V41A9.5 9.5 0 0 1 11 50.5", lugar: "md:hidden left-[12px] top-[50px] w-[22px] h-[52px]" };
function Ligacao({ acesa }: { acesa: boolean }) {
  const cor = acesa ? "text-primary" : "text-[hsl(var(--elo))]";
  return <>{[DEITADO, EM_PE].flatMap((d, i) => [
    <svg key={`${i}b`} aria-hidden viewBox={d.caixa} fill="none" stroke="currentColor" strokeWidth="3" className={cn("absolute z-0 pointer-events-none", d.lugar, cor)}><path d={d.baixo} /></svg>,
    <svg key={`${i}c`} aria-hidden viewBox={d.caixa} fill="none" stroke="currentColor" strokeWidth="3" className={cn("absolute z-20 pointer-events-none overflow-visible", d.lugar, cor)}><path d={d.cima} stroke="hsl(var(--background))" strokeWidth="7" /><path d={d.cima} /></svg>,
  ])}</>;
}

function Detalhe({ macro, novo, fechar, children }: { macro: Macro; novo?: () => void; fechar: () => void; children: React.ReactNode }) {
  const texto = explicar(macro.nome);
  const caixa = useRef<HTMLDivElement>(null);
  // Nos temas de baixo, o detalhe nasceria fora da tela
  useEffect(() => { caixa.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, []);
  return (
    <div ref={caixa} className="scroll-mb-8 mt-8 border-t-2 border-primary pt-6 grid grid-cols-1 lg:grid-cols-[1fr_1.7fr] gap-x-16 gap-y-6 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 motion-safe:duration-200">
      <div>
        <h3 className="font-marca italic text-[26px] leading-tight text-foreground">{macro.nome}</h3>
        {macro.descricao && <p className="text-[14px] text-muted-foreground mt-2">{macro.descricao}</p>}
        {texto && <div className="mt-4"><Explica texto={texto} coluna /></div>}
      </div>
      <div>
        <div className="flex items-center justify-end gap-x-5">{novo && <Acao icone={Plus} onClick={novo}>Novo processo</Acao>}<Acao icone={X} onClick={fechar}>Fechar</Acao></div>
        {children}
      </div>
    </div>
  );
}
function Explica({ texto, coluna }: { texto: Explicacao; coluna?: boolean }) {
  const partes = PERGUNTAS.map((p, i) => [p, texto[i]] as const).filter(([, t]) => t);
  return <dl className={cn("grid grid-cols-1 gap-x-10 gap-y-4 text-[14px] leading-relaxed", !coluna && "sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.2fr_1.9fr]")}>{partes.map(([p, t]) => <div key={p}><dt className="text-[13px] text-muted-foreground">{p}</dt><dd className="text-foreground">{t}</dd></div>)}</dl>;
}

/** Processos com os subprocessos e procedimentos recuados abaixo de quem fazem parte. */
export function Arvore({ processos, status = false }: { processos: ProcessoLista[]; status?: boolean }) {
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const ids = new Set(processos.map((p) => p.id));
  const filhos = (pai: string | null) => processos.filter((p) => (pai ? p.pai_id === pai : !p.pai_id || !ids.has(p.pai_id)));
  const temPartes = processos.some((p) => p.pai_id && ids.has(p.pai_id));
  const ramo = (p: ProcessoLista, nivel: number, vistos: Set<string>): React.ReactNode => {
    if (vistos.has(p.id)) return null; // protege contra um ciclo no cadastro
    const f = filhos(p.id), fechado = fechados.has(p.id);
    return (
      <li key={p.id}>
        <div className="flex items-baseline gap-2 py-2 border-b border-border/60 text-[13px]" style={{ paddingLeft: nivel * 24 }}>
          {f.length ? <button aria-label={fechado ? `Abrir ${p.nome}` : `Recolher ${p.nome}`} aria-expanded={!fechado} onClick={() => setFechados((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })}><ChevronRight className={cn("w-3.5 h-3.5 text-muted-foreground transition-transform translate-y-0.5", !fechado && "rotate-90")} /></button> : temPartes && <span className="w-3.5" />}
          <span className="w-[62px] shrink-0 text-xs text-muted-foreground tabular-nums">{p.codigo}</span>
          <Link to={`/processos/${p.id}`} className="flex-1 min-w-0 text-foreground hover:underline underline-offset-4">{p.nome}{p.demonstrativo && <span className="text-muted-foreground"> (exemplo)</span>}</Link>
          <span className="hidden sm:inline text-xs text-muted-foreground">{[p.nivel !== "processo" && NIVEL[p.nivel], status && textoStatus(p)].filter(Boolean).join(" · ")}</span>
        </div>
        {f.length > 0 && !fechado && <ul>{f.map((x) => ramo(x, nivel + 1, new Set([...vistos, p.id])))}</ul>}
      </li>
    );
  };
  if (!processos.length) return <p className="text-sm text-muted-foreground py-3">Nenhum processo aqui ainda.</p>;
  return <ul className="mt-1">{filhos(null).map((p) => ramo(p, 0, new Set()))}</ul>;
}
