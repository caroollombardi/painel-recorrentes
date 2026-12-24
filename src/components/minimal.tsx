import { useState } from "react";
import { Command } from "cmdk";
import { Check, ChevronRight, Search, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
