import { useEffect, useState } from "react";
import { db } from "@/lib/processos/dados";

interface Linha { valor_mensal: number | string; multiplicador_credito: number | string; clientes: { ativo: boolean } | null }

/**
 * Como estavam os contratos mensais no último dia do mês anterior ao informado (mês de 0 a 11). Só é possível porque
 * cliente_contratos guarda vigência: dá para perguntar ao banco "o que valia naquela data" em vez de assumir que nada mudou.
 */
export function useContratosAntesDe(ano: number, mes: number) {
  const [antes, setAntes] = useState<{ contratos: number; credito: number } | null>(null);
  useEffect(() => {
    let vivo = true;
    const data = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
    db.from("cliente_contratos").select("valor_mensal, multiplicador_credito, vigencia_inicio, vigencia_fim, clientes!inner(ativo)")
      .lte("vigencia_inicio", data).or(`vigencia_fim.is.null,vigencia_fim.gte.${data}`)
      .then(({ data: linhas, error }: { data: Linha[] | null; error: unknown }) => {
        if (!vivo || error || !linhas) return;
        const validos = linhas.filter((l) => l.clientes?.ativo);
        setAntes({ contratos: validos.length, credito: validos.reduce((t, l) => t + Number(l.valor_mensal) * Number(l.multiplicador_credito), 0) });
      });
    return () => { vivo = false; };
  }, [ano, mes]);
  return antes;
}
