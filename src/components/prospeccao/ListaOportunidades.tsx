import { X } from "lucide-react";
import { Acao, CEL, Externo, LINHA, Tabela, Titulo, VERMELHO } from "@/components/minimal";
import { cn } from "@/lib/utils";
import type { ProspeccaoItem, StatusGeral } from "@/hooks/use-prospeccao-data";

const STATUS_LABEL: Record<StatusGeral, string> = {
  em_dia: "Em dia",
  em_espera: "Em espera",
  concluido: "Concluído",
  sem_status: "Sem status",
};

function dataCurta(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

function diasDesde(iso: string | null | undefined) {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}

/**
 * Lista as oportunidades de uma barra clicada num gráfico do funil.
 * `mostrarMotivo` troca a coluna de última movimentação pelo motivo registrado (encerramentos).
 */
export function ListaOportunidades({
  titulo,
  itens,
  mostrarMotivo = false,
  onFechar,
}: {
  titulo: string;
  itens: ProspeccaoItem[];
  mostrarMotivo?: boolean;
  onFechar: () => void;
}) {
  const ordenados = [...itens].sort((a, b) => {
    const dono = (a.owner ?? "").localeCompare(b.owner ?? "");
    return dono !== 0 ? dono : new Date(a.modifiedAt).getTime() - new Date(b.modifiedAt).getTime();
  });

  return (
    <section className="mt-6">
      <div className="flex items-center justify-between gap-4">
        <Titulo>{titulo} <span className="font-normal text-muted-foreground">{itens.length}</span></Titulo>
        <Acao icone={X} onClick={onFechar}>Fechar</Acao>
      </div>
      <Tabela rolar colunas={["Projeto", "Status", "Criado em", mostrarMotivo ? "Motivo" : "Última movimentação"]}>
        {ordenados.map((i) => {
          const parado = diasDesde(i.modifiedAt);
          return (
            <tr key={i.gid} className={LINHA}>
              <td className={CEL}><Externo href={`https://app.asana.com/0/${i.gid}`}>{i.name}</Externo><span className="block text-xs text-muted-foreground">{i.owner ?? "Sem responsável"}</span></td>
              <td className={cn(CEL, "text-muted-foreground whitespace-nowrap")}>{STATUS_LABEL[i.statusGeral]}</td>
              <td className={cn(CEL, "text-muted-foreground tabular-nums whitespace-nowrap")}>{dataCurta(i.createdAt)}</td>
              {mostrarMotivo
                ? <td className={cn(CEL, "text-muted-foreground max-w-[320px]")}><span className="line-clamp-2" title={i.motivo || undefined}>{i.motivo || "-"}</span></td>
                : <td className={cn(CEL, "tabular-nums whitespace-nowrap", parado !== null && parado > 14 && i.statusGeral === "em_dia" ? VERMELHO : "text-muted-foreground")}>{dataCurta(i.modifiedAt)}{parado !== null && ` (${parado} dias)`}</td>}
            </tr>
          );
        })}
      </Tabela>
    </section>
  );
}
