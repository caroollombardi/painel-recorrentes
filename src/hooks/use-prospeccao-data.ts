import { useState, useEffect, useCallback, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { aoAtualizar } from "@/lib/atualizar-tudo";
import { recortarProspeccao } from "@/lib/prospeccao-recorte";

export type Desfecho = "ganho" | "perdido" | "generico" | "vazio" | null;
export type StatusGeral = "em_dia" | "em_espera" | "concluido" | "sem_status";
export type MotivoFonte = "tarefa_funil" | "status_projeto" | "nao_encontrado";
export type Etapa =
  | "Lead recebido" | "Reunião" | "Proposta enviada" | "Negociação"
  | "Ganho" | "Perdido" | "Sem estrutura de funil";

export interface ReuniaoAgendamento {
  origem?: "agendar" | "reuniao";
  taskGid: string;
  taskName: string;
  concluida: boolean;
  concluidaEm: string | null;
  concluidaPor: string | null;
  responsavel: string | null;
  prazo: string | null;
  concluidaNoCadastro: boolean;
  reuniaoTaskGid: string | null;
  reuniaoData: string | null;
  reuniaoDataPor: string | null;
}

export interface ReuniaoAgendada {
  projetoGid: string;
  projeto: string;
  dono: string | null;
  taskGid: string;
  agendadaEm: string;
  agendadaPor: string;
  responsavel: string | null;
  concluidaNoCadastro: boolean;
  reuniaoData: string;
  reuniaoDataPor: string;
  origem?: "agendar" | "reuniao";
}

export interface AgendadaSemData {
  projetoGid: string;
  projeto: string;
  agendadaPor: string;
  taskGid: string;
  temTarefaReuniao: boolean;
}

export interface ReuniaoPendente {
  projetoGid: string;
  projeto: string;
  dono: string | null;
  taskGid: string;
  responsavel: string | null;
  prazo: string | null;
}

export interface PlacarReunioes {
  inicio: string;
  projetosNoPlacar: number;
  reunioesAgendadas: ReuniaoAgendada[];
  reunioesPendentes: ReuniaoPendente[];
  reunioesFuturas?: ReuniaoAgendada[];
  agendadasSemData?: AgendadaSemData[];
  semTarefaAgendamento: { projetoGid: string; projeto: string; dono: string | null }[];
}

export interface ProspeccaoItem {
  gid: string;
  name: string;
  owner: string | null;
  statusGeral: StatusGeral;
  desfecho: Desfecho;
  motivo: string;
  motivoFonte: MotivoFonte;
  etapaAtual: Etapa;
  areaJuridica: string | null;
  origemLead: string | null;
  createdAt: string;
  modifiedAt: string;
  noPlacar?: boolean;
  agendamento?: ReuniaoAgendamento | null;
  /** Datas de conclusão de "Apresentar/Enviar Proposta" e da decisão (ganho ou perda) */
  marcos?: { propostaEm: string | null; decisaoEm: string | null };
  /** Data da última atualização de status do projeto no Asana */
  statusDesde?: string | null;
}

export interface ProspeccaoData {
  generatedAt: string;
  leitura?: { projetos: number; reaproveitados: number; lidosNoAsana: number };
  resumo: {
    total: number;
    emDia: number;
    emEspera: number;
    semStatus: number;
    concluidos: number;
    ganho: number;
    perdido: number;
    generico: number;
    vazio: number;
    emEsperaAntigos: number;
    novosUltimos30Dias: number;
    semMotivo: number;
    taxaSemMotivo: number;
    taxaConversaoClassificados: number | null;
    comEstruturaFunil: number;
    semEstruturaFunil: number;
  };
  funilEtapas: Record<Etapa, number>;
  origemLeadCounts: Record<string, number>;
  areaJuridicaCounts: Record<string, number>;
  porResponsavel: Record<string, { concluidos: number; semMotivo: number; pct: number }>;
  pendentes: { gid: string; name: string; owner: string | null; desfecho: Desfecho; motivoFonte: MotivoFonte }[];
  placar?: PlacarReunioes;
  items: ProspeccaoItem[];
}

// O funil é lido de uma cópia salva no Supabase (mesma tabela do Clientes Recorrentes),
// então a página abre na hora. O servidor atualiza a cópia todo dia e pelo botão Atualizar da tela inicial.
export const PROSPECCAO_SNAPSHOT_KEY = "__prospeccao_snapshot__";

let cache: { data: ProspeccaoData; updatedAt: Date | null } | null = null;

export async function lerSnapshot(): Promise<{ data: ProspeccaoData; updatedAt: Date } | null> {
  const { data, error } = await supabase
    .from("dashboard_data")
    .select("data, updated_at")
    .eq("file_name", PROSPECCAO_SNAPSHOT_KEY)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.data) return null;
  return { data: data.data as unknown as ProspeccaoData, updatedAt: new Date(data.updated_at) };
}

export function useProspeccaoData() {
  const [completo, setData] = useState<ProspeccaoData | null>(cache?.data ?? null);
  const data = useMemo(() => completo && recortarProspeccao(completo), [completo]);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(cache?.updatedAt ?? null);
  const [isLoading, setIsLoading] = useState(!cache);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(!cache);
    setError(null);
    try {
      const snap = await lerSnapshot();
      if (snap) {
        cache = snap;
        setData(snap.data);
        setUpdatedAt(snap.updatedAt);
      } else {
        throw new Error("O funil ainda não foi carregado. Clique em Atualizar na tela inicial.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar o funil de prospecção");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { load(); return aoAtualizar(load); }, [load]);

  return { data, updatedAt, isLoading, error };
}
