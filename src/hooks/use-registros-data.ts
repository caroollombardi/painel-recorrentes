import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { aoAtualizar } from "@/lib/atualizar-tudo";

export interface Registro {
  key: string;
  projectGid: string;
  projectName: string;
  documento: string;
  responsaveis: string[];
  inicio: string;
  ultimaConclusao: string | null;
  aberto: boolean;
  minutos: number;
  tarefas: number;
  tarefasSemHora: number;
  exigencias: number;
  protocolos: number;
  diasCiclo: number;
  minutosPorResponsavel: Record<string, number>;
  tarefasAbertas: { gid: string; name: string; responsavel: string | null; criadaEm: string }[];
}

export interface RegistrosData {
  generatedAt: string;
  periodoMeses: number;
  tarefasLidas: number;
  registros: Registro[];
}

let cache: RegistrosData | null = null;

/** Lê a cópia que o servidor grava todo dia e quando alguém clica em Atualizar na tela inicial. */
export function useRegistrosData() {
  const [data, setData] = useState<RegistrosData | null>(cache);
  const [isLoading, setIsLoading] = useState(!cache);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await supabase.from("dashboard_data").select("data").eq("file_name", "__registros_snapshot__").maybeSingle();
    if (r.error) setError("Não foi possível carregar os registros. Recarregue a página.");
    else if (!r.data?.data) setError("Os registros ainda não foram lidos. Clique em Atualizar na tela inicial.");
    else {
      cache = r.data.data as unknown as RegistrosData;
      setData(cache);
      setError(null);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => { load(); return aoAtualizar(load); }, [load]);

  return { data, isLoading, error };
}
