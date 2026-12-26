import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/**
 * Fundo das telas de entrada, na ideia do Banco de Cláusulas: papel quadriculado miúdo e bem claro, que é apoio e não protagonista.
 * São duas malhas, a segunda com metade da célula. As linhas coincidem, então de um lado para o outro elas não mudam de lugar:
 * vão ficando mais juntas e mais fracas, sem emenda. No computador, da esquerda para a direita; no celular, de cima para baixo.
 */
const MALHAS: [divisor: number, tinta: number, faixa: string][] = [
  [1, 0.046, "#000 0%, #000 20%, transparent 64%"],
  [2, 0.016, "transparent 6%, #000 42%, rgb(0 0 0 / .5) 64%, transparent 100%"],
];

/** `ancora` define `--celula` e, em `--px` e `--py`, onde cai um cruzamento da malha (`--c` é a célula de cada camada). */
export function Quadriculado({ ancora }: { ancora: string }) {
  return (
    <div aria-hidden className="absolute inset-0 pointer-events-none">
      {MALHAS.map(([divisor, tinta, faixa]) => {
        const linha = (sentido: string) => `linear-gradient(${sentido}, hsl(var(--foreground) / ${tinta}) 1px, transparent 1px)`;
        const mascara = `linear-gradient(var(--sentido), ${faixa})`;
        return (
          <i key={divisor} className={cn("absolute inset-0 [--sentido:to_bottom] lg:[--sentido:to_right]", ancora)}
            style={{
              "--c": `calc(var(--celula) / ${divisor})`, backgroundImage: `${linha("to right")}, ${linha("to bottom")}`, backgroundSize: "var(--c) var(--c)",
              backgroundPosition: "var(--px) var(--py)", maskImage: mascara, WebkitMaskImage: mascara,
            } as CSSProperties} />
        );
      })}
    </div>
  );
}
