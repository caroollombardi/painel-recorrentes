import { useState } from "react";
import { Command } from "cmdk";
import { Link } from "react-router-dom";
import { Check, ChevronRight, Search, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// Peças do desenho minimalista do painel. Regras:
// - sem caixas: espaço em branco e linhas finas separam as partes;
// - laranja (primary) só marca o que está selecionado;
// - vermelho (destructive) só marca o que passou do prazo ou do limite;
// - a explicação de um número fica no title, não na tela.

export const FOCO = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-4 focus-visible:ring-offset-background rounded-sm";

/** Título das telas: a letra de destaque do manual da marca. */
export const TITULO = "font-marca italic lining-nums font-normal text-[34px] leading-[1.15] tracking-[-0.01em] text-foreground";

export function Titulo({ children }: { children: React.ReactNode }) {
  return <h2 className="text-sm font-display font-semibold text-foreground">{children}</h2>;
}

export function Acao({ icone: Icone, girando, children, ...props }: {
  icone: typeof X; girando?: boolean; children: React.ReactNode; onClick: () => void; disabled?: boolean;
}) {
  return (
    <button {...props} className={cn("inline-flex items-center gap-1.5 h-8 text-[13px] font-medium text-foreground hover:text-primary disabled:text-muted-foreground disabled:pointer-events-none transition-colors", FOCO)}>
      <Icone className={cn("w-3.5 h-3.5", girando && "animate-spin")} />{children}
    </button>
  );
}

/** Número grande com o nome embaixo. Com `ativo` definido funciona como filtro; só com `onClick`, como atalho; sem nada, é só leitura. */
export function Numero({ rotulo, valor, ajuda, apoio, ativo, alerta, para, onClick }: {
  rotulo: string; valor: number | string; ajuda?: string; apoio?: string; ativo?: boolean; alerta?: boolean; /** Leva para a tela de onde o número vem. */ para?: string; onClick?: () => void;
}) {
  const classe = cn("group block self-start text-left min-w-0", FOCO), dentro = <>
    <span className={cn("block text-[34px] font-display font-semibold tabular-nums leading-none tracking-tight whitespace-nowrap", alerta && valor !== 0 ? "text-destructive dark:text-red-400" : "text-foreground")}>{valor}</span>
    <span className={cn("inline-block text-[13px] mt-2 pb-1 border-b-2 transition-colors",
      ativo ? "text-foreground border-primary" : "text-muted-foreground border-transparent", (onClick || para) && !ativo && "group-hover:text-foreground")}>{rotulo}</span>
    {apoio && <span className="block text-[13px] text-muted-foreground">{apoio}</span>}
  </>;
  if (para) return <Link to={para} title={ajuda} className={classe}>{dentro}</Link>;
  if (onClick) return <button type="button" onClick={onClick} aria-pressed={ativo} title={ajuda} className={classe}>{dentro}</button>;
  return <div title={ajuda} className={classe}>{dentro}</div>;
}

export interface LinhaNumero { valor: number | string | null; texto: React.ReactNode; /** Segunda linha, discreta. */ apoio?: string; /** Fica à direita, discreto. */ lado?: string; para?: string; urgente?: boolean; ajuda?: string }
/** Lista de números com o que cada um significa. Com `para`, a linha leva até lá. Valor nulo: não deu para ler. */
export function Numeros({ itens }: { itens: LinhaNumero[] }) {
  return (
    <ul className="mt-2">{itens.map((i, k) => {
      const dentro = <>
        <span title={i.ajuda} className={cn("w-11 shrink-0 text-right text-base font-semibold tabular-nums", i.valor === null ? "text-muted-foreground" : i.urgente ? VERMELHO : "text-foreground")}>{i.valor ?? "—"}</span>
        <span className={cn("flex-1 min-w-0 text-sm text-foreground", i.para && "group-hover:underline underline-offset-4 decoration-border")}>{i.texto}{i.valor === null && <span className="sr-only"> (não foi possível ler agora)</span>}
          {i.apoio && <span className="block mt-0.5 text-[13px] text-muted-foreground">{i.apoio}</span>}</span>
        {i.lado && <span className="text-xs text-muted-foreground whitespace-nowrap">{i.lado}</span>}
      </>;
      return <li key={k} className="border-b border-border/60">{i.para
        ? <Link to={i.para} className={cn("group flex items-baseline gap-4 py-2.5", FOCO, "rounded-none")}>{dentro}<ChevronRight aria-hidden className="w-3.5 h-3.5 shrink-0 self-center text-muted-foreground" /></Link>
        : <div className="flex items-baseline gap-4 py-2.5 pr-[30px]">{dentro}</div>}</li>;
    })}</ul>
  );
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const COM_BUSCA = 8; // a partir de quantas opções vale digitar para achar

/**
 * Seletor sem caixa. Vazio mostra só o nome do filtro; escolhido, o valor fica em destaque.
 * Listas longas ganham busca. O terceiro item da opção é um número opcional, mostrado à direita.
 */
export function Escolha({ rotulo, valor, vazio = rotulo, padrao, semVazio, opcoes, onChange }: {
  rotulo: string; valor: string; vazio?: string; padrao?: string; semVazio?: boolean;
  opcoes: [string, string, number?][]; onChange: (v: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const texto = valor ? opcoes.find(([id]) => id === valor)?.[1] ?? valor : vazio;
  const busca = opcoes.length > COM_BUSCA;
  const itens: [string, string, number?][] = semVazio ? opcoes : [["", padrao ?? (vazio === rotulo ? "Todos" : vazio)], ...opcoes];
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger aria-label={valor ? `${rotulo}: ${texto}` : rotulo} className={cn("inline-flex items-center gap-1 h-8 text-[13px]", FOCO)}>
        <span className={cn("max-w-[170px] truncate border-b-2 transition-colors", semVazio && valor ? "text-foreground border-transparent" : valor ? "text-foreground font-medium border-primary" : "text-muted-foreground border-transparent hover:text-foreground")}>{texto}</span>
        <ChevronRight aria-hidden className={cn("w-3 h-3 text-muted-foreground transition-transform", aberto ? "-rotate-90" : "rotate-90")} />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className={cn("p-0 rounded-lg shadow-md", busca ? "w-[280px]" : "w-auto min-w-[180px]")}>
        <Command label={rotulo} defaultValue={itens.find(([id]) => id === valor)?.join("|")} className="focus:outline-none"
          filter={(item, q) => {
            const onde = semAcento(item.split("|")[1] ?? "").indexOf(semAcento(q.trim()));
            return onde < 0 ? 0 : onde === 0 ? 1 : 0.5; // quem começa com o que foi digitado vem primeiro
          }}>
          <div className={busca ? "flex items-center gap-2 px-3 border-b border-border" : "sr-only"}>
            <Search aria-hidden className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <Command.Input autoFocus placeholder={`Buscar ${rotulo.toLowerCase()}`} aria-label={`Buscar ${rotulo.toLowerCase()}`}
              className="w-full h-10 bg-transparent text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none" />
          </div>
          <Command.List className="max-h-[300px] overflow-y-auto py-1.5">
            <Command.Empty className="px-3 py-2 text-[13px] text-muted-foreground">Nada encontrado.</Command.Empty>
            {itens.map((o) => (
              <Command.Item key={o[0]} value={o.join("|")} onSelect={() => { onChange(o[0]); setAberto(false); }}
                className={cn("flex items-center gap-3 px-3 py-1.5 text-[13px] cursor-pointer data-[selected=true]:bg-muted", o[0] === valor ? "text-foreground font-medium" : "text-foreground/85")}>
                <span className="flex-1 min-w-0 truncate">{o[1]}</span>
                {o[2] !== undefined && <span className="text-xs tabular-nums font-normal text-muted-foreground">{o[2]}</span>}
                <Check aria-hidden className={cn("w-3.5 h-3.5 text-primary shrink-0", o[0] !== valor && "invisible")} />
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Cabeçalho e largura iguais em todas as telas. */
export function Pagina({ titulo, caminho, apoio, acoes, children }: {
  titulo: string; caminho?: React.ReactNode; apoio?: React.ReactNode; acoes?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <div className="max-w-[1120px] mx-auto pt-4 pb-10 space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          {caminho && <div className="mb-3">{caminho}</div>}
          <h1 className={TITULO}>{titulo}</h1>
          {apoio && <p role="status" className="text-[13px] text-muted-foreground mt-1.5">{apoio}</p>}
        </div>
        {acoes && <div className="flex flex-wrap items-center gap-x-5 gap-y-1">{acoes}</div>}
      </header>
      {children}
    </div>
  );
}

export function Aviso({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="text-sm text-foreground border-l-2 border-destructive pl-3">{children}</p>;
}

/** Abas de texto: a escolhida fica com o traço laranja. */
export function Abas<T extends string>({ rotulo, valor, opcoes, onChange }: {
  rotulo: string; valor: T | ""; opcoes: readonly (readonly [T, string, number?])[]; onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap gap-x-6 gap-y-1">
      {opcoes.map(([id, texto, n]) => (
        <button key={id} type="button" onClick={() => onChange(id)} aria-pressed={valor === id}
          className={cn("text-sm pb-1 border-b-2 transition-colors", FOCO, "rounded-none",
            valor === id ? "font-semibold text-foreground border-primary" : "text-muted-foreground border-transparent hover:text-foreground")}>
          {texto}{n !== undefined && <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">{n}</span>}
        </button>
      ))}
    </div>
  );
}

/** Tabela só com linhas finas. Coluna que começa com ">" fica alinhada à direita. */
export function Tabela({ colunas, rolar, children }: { colunas: string[]; rolar?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("overflow-x-auto", rolar && "max-h-[360px] overflow-y-auto")}>
      <table className={cn("w-full text-[13px]", colunas.length > 3 && "min-w-[640px]")}>
        <thead>
          <tr>{colunas.map((c, i) => (
            <th key={i} className={cn("py-2 pr-4 last:pr-1 font-normal text-xs text-muted-foreground whitespace-nowrap border-b border-border", c[0] === ">" ? "text-right" : "text-left")}>{c.replace(/^>/, "")}</th>
          ))}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export const LINHA = "border-b border-border/60";
export const CEL = "py-2.5 pr-4 last:pr-1 align-top";
export const VERMELHO = "text-destructive dark:text-red-400";

export function Externo({ href, children }: { href: string | null | undefined; children: React.ReactNode }) {
  if (!href || !/^https:\/\//.test(href)) return <span className="text-foreground">{children}</span>;
  return <a href={href} target="_blank" rel="noopener noreferrer" className="text-foreground hover:underline underline-offset-4 decoration-primary">{children}</a>;
}

/** Lista de barras na horizontal. Com `onClick`, cada barra filtra. */
export function BarrasLista({ itens, ativo, onClick }: {
  itens: { id: string; rotulo: string; valor: number; texto?: string; ajuda?: string; alerta?: boolean }[]; ativo?: string | null; onClick?: (id: string) => void;
}) {
  const maior = Math.max(1, ...itens.map((i) => i.valor));
  const Peca = onClick ? "button" : "div";
  return (
    <div>
      {itens.map((i) => (
        <Peca key={i.id} title={i.ajuda} onClick={onClick ? () => onClick(i.id) : undefined} aria-pressed={onClick ? ativo === i.id : undefined}
          className={cn("group w-full grid grid-cols-[minmax(0,150px)_1fr_auto] items-center gap-4 py-1.5 text-left transition-opacity", onClick && FOCO, ativo && ativo !== i.id && "opacity-40")}>
          <span className={cn("text-[13px] text-foreground truncate", onClick && "group-hover:underline underline-offset-4 decoration-border")}>{i.rotulo}</span>
          <span className="flex h-1.5" aria-hidden><span className={i.alerta ? "bg-destructive dark:bg-red-400" : "bg-foreground/20"} style={{ width: `${(i.valor / maior) * 100}%` }} /></span>
          <span className="text-[13px] tabular-nums text-right text-muted-foreground min-w-[28px]">{i.texto ?? i.valor}</span>
        </Peca>
      ))}
    </div>
  );
}

export function Como({ titulo = "Como os números são calculados", children }: { titulo?: string; children: React.ReactNode }) {
  return (
    <details className="text-[13px] text-muted-foreground">
      <summary className="cursor-pointer hover:text-foreground w-fit">{titulo}</summary>
      <ul className="mt-3 space-y-1.5 max-w-[75ch]">{children}</ul>
    </details>
  );
}

export const EIXO = { tickLine: false, axisLine: false, tick: { fontSize: 11, fill: "hsl(var(--muted-foreground))" } } as const;
export const DICA = { fontSize: 12, borderRadius: 8, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" } as const;
export const dataHora = (d: Date | string) => new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
