import { ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";

// Peças do desenho minimalista do painel. Regras:
// - sem caixas: espaço em branco e linhas finas separam as partes;
// - laranja (primary) só marca o que está selecionado;
// - vermelho (destructive) só marca o que passou do prazo ou do limite;
// - a explicação de um número fica no title, não na tela.

export const FOCO = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-4 focus-visible:ring-offset-background rounded-sm";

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
export function Numero({ rotulo, valor, ajuda, apoio, ativo, alerta, onClick }: {
  rotulo: string; valor: number | string; ajuda?: string; apoio?: string; ativo?: boolean; alerta?: boolean; onClick?: () => void;
}) {
  const Peca = onClick ? "button" : "div";
  return (
    <Peca onClick={onClick} aria-pressed={onClick ? ativo : undefined} title={ajuda} className={cn("group self-start text-left min-w-0", FOCO)}>
      <span className={cn("block text-[34px] font-display font-semibold tabular-nums leading-none tracking-tight whitespace-nowrap", alerta && valor !== 0 ? "text-destructive dark:text-red-400" : "text-foreground")}>{valor}</span>
      <span className={cn("inline-block text-[13px] mt-2 pb-1 border-b-2 transition-colors",
        ativo ? "text-foreground border-primary" : "text-muted-foreground border-transparent", onClick && !ativo && "group-hover:text-foreground")}>{rotulo}</span>
      {apoio && <span className="block text-[13px] text-muted-foreground">{apoio}</span>}
    </Peca>
  );
}

/** Seletor sem caixa. Vazio mostra só o nome do filtro; escolhido, o valor fica em destaque. */
export function Escolha({ rotulo, valor, vazio = rotulo, padrao, opcoes, onChange }: {
  rotulo: string; valor: string; vazio?: string; padrao?: string; opcoes: [string, string][]; onChange: (v: string) => void;
}) {
  const texto = valor ? opcoes.find(([id]) => id === valor)?.[1] ?? valor : vazio;
  return (
    <label className="relative inline-flex items-center gap-1 h-8 text-[13px] cursor-pointer rounded-sm focus-within:ring-2 focus-within:ring-primary/50 focus-within:ring-offset-4 focus-within:ring-offset-background">
      <span aria-hidden className={cn("max-w-[150px] truncate border-b-2", valor ? "text-foreground font-medium border-primary" : "text-muted-foreground border-transparent")}>{texto}</span>
      <ChevronRight aria-hidden className="w-3 h-3 rotate-90 text-muted-foreground" />
      <select value={valor} onChange={(e) => onChange(e.target.value)} aria-label={rotulo} className="absolute inset-0 w-full opacity-0 cursor-pointer text-foreground bg-card">
        <option value="">{padrao ?? (valor ? "Todos" : vazio)}</option>
        {opcoes.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
      </select>
    </label>
  );
}
