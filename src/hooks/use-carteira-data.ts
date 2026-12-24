import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { aoAtualizar } from "@/lib/atualizar-tudo";

export type Situacao = "atrasado" | "em_dia" | "aguardando" | "sem_data" | "sem_tarefa" | "em_espera";

export interface ProjetoCarteira {
  projeto_gid: string;
  cliente: string;
  demanda: string;
  url: string | null;
  contrato: string | null;
  area: string | null;
  continuo: boolean;
  fora_portfolio: boolean;
  dono: string | null;
  dono_saiu: boolean;
  situacao: Situacao;
  pendentes: number;
  atrasadas: number;
  atraso_desde: string | null;
  proxima: string | null;
  proxima_data: string | null;
  com_quem: string | null;
  com_quem_saiu: boolean;
  criado_em: string | null;
  sincronizado_em: string;
  /** Dia da última tarefa concluída; sem nenhuma, o da criação do projeto. */
  avanco_em: string | null;
}

export interface DiaCarteira {
  dia: string;
  abertos: number;
  atrasados: number;
  sem_dono: number;
  parados: number;
  atualizado_em: string;
}

const POR_PAGINA = 1000; // o Supabase devolve no máximo 1000 linhas por consulta

export function useCarteiraData() {
  const [projetos, setProjetos] = useState<ProjetoCarteira[]>([]);
  const [historico, setHistorico] = useState<DiaCarteira[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [faltaTabela, setFaltaTabela] = useState(false);

  const carregar = useCallback(async (): Promise<void> => {
    const db = supabase as any; // tabelas novas ainda não estão nos tipos gerados
    try {
      const linhas: ProjetoCarteira[] = [];
      for (let de = 0; ; de += POR_PAGINA) {
        const { data, error } = await db.from("carteira_projetos").select("*").order("projeto_gid").range(de, de + POR_PAGINA - 1);
        if (error) {
          setFaltaTabela(/carteira_projetos/.test(error.message) && /not find|does not exist/i.test(error.message));
          throw new Error(error.message);
        }
        linhas.push(...(data ?? []));
        if ((data ?? []).length < POR_PAGINA) break;
      }
      const h = await db.from("carteira_historico").select("dia,abertos,atrasados,sem_dono,parados,atualizado_em")
        .order("dia", { ascending: false }).limit(180);
      const av = await db.from("dashboard_data").select("data").eq("file_name", "__carteira_avancos__").maybeSingle();
      const avancos = (av.data?.data ?? null) as Record<string, string | null> | null;
      // Sem a leitura dos avanços, fica nulo: melhor não mostrar do que chutar
      setProjetos(linhas.map((p) => ({ ...p, avanco_em: avancos && p.projeto_gid in avancos ? avancos[p.projeto_gid] ?? p.criado_em : null })));
      setHistorico(h.error ? [] : [...(h.data ?? [])].reverse());
      setFaltaTabela(false);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar a carteira.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { carregar(); return aoAtualizar(carregar); }, [carregar]);

  return { projetos, historico, carregando, erro, faltaTabela };
}
