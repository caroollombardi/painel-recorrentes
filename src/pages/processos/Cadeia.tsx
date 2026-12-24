import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronRight, Pencil, Plus } from "lucide-react";
import { Acao, FOCO, Pagina, Titulo } from "@/components/minimal";
import { Migalhas, NovoProcesso, TelaHub, textoStatus } from "@/components/processos/comum";
import { useHub, usePermissoes, type ProcessoLista } from "@/lib/processos/dados";
import { cn } from "@/lib/utils";
import { CADEIA, cobertura, explicar, PERGUNTAS, type Explicacao } from "@/lib/processos/cadeia-textos";
import { NIVEL, TIPO_MACRO, type Macro, type TipoMacro } from "@/lib/processos/tipos";

/** N1: a cadeia. Clicar num macroprocesso (N2) mostra os processos dele (N3 a N5). */
export default function Cadeia() {
  const hub = useHub();
  const navegar = useNavigate();
  const { edita, veTudo } = usePermissoes();
  const [params, setParams] = useSearchParams();
  const [novo, setNovo] = useState(false);
  const aberto = hub.macros.find((m) => m.id === params.get("macro"));
  const explicacao = aberto && explicar(aberto.nome);
  const ativos = hub.processos.filter((p) => !p.arquivado_em);
  const feito = cobertura(hub.macros, hub.processos);
  const plural = (n: number) => `${n} ${n === 1 ? "processo" : "processos"}`;

  const item = (m: Macro, seta = false) => {
    const n = feito.por(m.id), sel = aberto?.id === m.id;
    return (
      <button key={m.id} onClick={() => setParams(sel ? {} : { macro: m.id })} aria-pressed={sel} title={n ? undefined : "Ainda sem processo escrito"}
        className={cn("group relative text-left min-h-[64px] px-3 py-2.5 border transition-colors", FOCO, "rounded-none", sel ? "border-primary bg-card" : n ? "border-border bg-card hover:border-foreground/40" : "border-border/60 hover:border-foreground/40", seta && "sm:pl-6")}
        style={seta ? { clipPath: "polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%, 12px 50%)", border: 0, background: sel ? "hsl(var(--primary) / 0.18)" : `hsl(var(--foreground) / ${n ? 0.1 : 0.035})` } : undefined}>
        <span className={cn("block text-[13px] leading-snug", n || sel ? "text-foreground" : "text-muted-foreground group-hover:text-foreground")}>{m.nome}</span>
        <span className={n ? "block text-xs text-muted-foreground mt-0.5" : "sr-only"}>{n ? plural(n) : "sem processos"}</span>
      </button>
    );
  };
  const faixa = (t: TipoMacro) => hub.macros.filter((m) => m.tipo === t && m.ativo);

  return (
    <TelaHub hub={hub}>
      <Pagina titulo="Cadeia de valor" caminho={<Migalhas itens={[["Processos", "/processos"], ["Cadeia de valor"]]} />}
        apoio={feito.processos ? `${plural(feito.processos)} em ${feito.escritos} dos ${feito.temas} temas.${feito.escritos < feito.temas ? " Os mais claros ainda não foram escritos." : ""}` : "Ainda não há processos publicados."}
        acoes={edita && <Acao icone={Pencil} onClick={() => navegar("/processos/estrutura")}>Editar estrutura</Acao>}>
        <Explica texto={CADEIA} />
        <div className="space-y-2">
          <Faixa titulo={TIPO_MACRO.estrategico} texto="direcionam a operação"><div className="grid grid-cols-2 lg:grid-cols-5 gap-2">{faixa("estrategico").map((m) => item(m))}</div></Faixa>
          <p aria-hidden className="text-center text-muted-foreground leading-none">↓</p>
          <Faixa titulo={TIPO_MACRO.finalistico} texto="entregam valor ao cliente"><div className="grid grid-cols-2 lg:grid-cols-4 gap-x-1 gap-y-2">{faixa("finalistico").map((m) => item(m, true))}</div></Faixa>
          <p aria-hidden className="text-center text-muted-foreground leading-none">↑</p>
          <Faixa titulo={TIPO_MACRO.suporte} texto="sustentam a operação"><div className="grid grid-cols-2 lg:grid-cols-6 gap-2">{faixa("suporte").map((m) => item(m))}</div></Faixa>
        </div>
        {aberto && (
          <section>
            <div className="flex items-center justify-between gap-4 border-b border-border pb-1">
              <Titulo>{aberto.nome}</Titulo>{edita && <Acao icone={Plus} onClick={() => setNovo(true)}>Novo processo</Acao>}
            </div>
            {aberto.descricao && <p className="text-[13px] text-muted-foreground mt-2">{aberto.descricao}</p>}
            {explicacao && <div className="py-3"><Explica texto={explicacao} /></div>}
            <Arvore processos={ativos.filter((p) => p.macroprocesso_id === aberto.id)} status={veTudo} />
          </section>
        )}
      </Pagina>
      {novo && <NovoProcesso hub={hub} aberto inicial={{ macro: aberto?.id }} aoFechar={() => setNovo(false)} aoCriar={(id) => navegar(`/processos/${id}`)} />}
    </TelaHub>
  );
}
function Explica({ texto }: { texto: Explicacao }) {
  const partes = PERGUNTAS.map((p, i) => [p, texto[i]] as const).filter(([, t]) => t);
  return <dl className={cn("grid grid-cols-1 gap-x-8 gap-y-3 text-[13px]", partes.length > 3 ? "sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.8fr]" : "sm:grid-cols-3")}>{partes.map(([p, t]) => <div key={p}><dt className="text-xs text-muted-foreground">{p}</dt><dd className="text-foreground">{t}</dd></div>)}</dl>;
}
function Faixa({ titulo, texto, children }: { titulo: string; texto: string; children: React.ReactNode }) {
  return <section className="grid grid-cols-1 lg:grid-cols-[130px_1fr] gap-x-6 gap-y-2 items-center py-2"><div><h2 className="text-sm font-display font-semibold text-foreground">{titulo}</h2><p className="text-xs text-muted-foreground">{texto}</p></div>{children}</section>;
}

/** Processos com os subprocessos e procedimentos recuados abaixo de quem fazem parte. */
export function Arvore({ processos, status = false }: { processos: ProcessoLista[]; status?: boolean }) {
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const ids = new Set(processos.map((p) => p.id));
  const filhos = (pai: string | null) => processos.filter((p) => (pai ? p.pai_id === pai : !p.pai_id || !ids.has(p.pai_id)));
  const ramo = (p: ProcessoLista, nivel: number, vistos: Set<string>): React.ReactNode => {
    if (vistos.has(p.id)) return null; // protege contra um ciclo no cadastro
    const f = filhos(p.id), fechado = fechados.has(p.id);
    return (
      <li key={p.id}>
        <div className="flex items-baseline gap-2 py-2 border-b border-border/60 text-[13px]" style={{ paddingLeft: nivel * 24 }}>
          {f.length ? <button aria-label={fechado ? `Abrir ${p.nome}` : `Recolher ${p.nome}`} aria-expanded={!fechado} onClick={() => setFechados((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })}><ChevronRight className={cn("w-3.5 h-3.5 text-muted-foreground transition-transform translate-y-0.5", !fechado && "rotate-90")} /></button> : <span className="w-3.5" />}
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
