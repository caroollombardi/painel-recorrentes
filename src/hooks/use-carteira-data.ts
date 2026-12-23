import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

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
const MAX_CHAMADAS = 5;

export function useCarteiraData() {
  const [projetos, setProjetos] = useState<ProjetoCarteira[]>([]);
  const [historico, setHistorico] = useState<DiaCarteira[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [faltaTabela, setFaltaTabela] = useState(false);
  const [atualizando, setAtualizando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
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
      setProjetos(linhas);
      setHistorico(h.error ? [] : [...(h.data ?? [])].reverse());
      setFaltaTabela(false);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar a carteira.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  // Lê o Asana. Se a Vercel parar no meio, continua a mesma rodada até terminar.
  const atualizar = useCallback(async () => {
    setAtualizando("Lendo o Asana…");
    setErro(null);
    let falha: string | null = null;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      let rodada = "";
      let pendentes = 0;
      for (let i = 0; i < MAX_CHAMADAS; i++) {
        const r = await fetch(`/api/sync-carteira${rodada ? `?rodada=${encodeURIComponent(rodada)}` : ""}`, {
          headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
        });
        const texto = await r.text();
        let j: any;
        try { j = JSON.parse(texto); } catch { throw new Error("O servidor demorou demais para responder. Tente de novo em 1 minuto."); }
        if (!r.ok || !j.ok) throw new Error(j.erro || "Não foi possível atualizar.");
        rodada = j.rodada;
        pendentes = j.pendentes;
        if (!pendentes) break;
        setAtualizando(`Lendo o Asana… faltam ${pendentes} projetos`);
      }
      if (pendentes) falha = `Faltou ler ${pendentes} projetos. Clique em atualizar de novo.`;
    } catch (e) {
      falha = e instanceof Error ? e.message : "Não foi possível atualizar.";
    }
    await carregar();
    if (falha) setErro(falha);
    setAtualizando(null);
  }, [carregar]);

  return { projetos, historico, carregando, erro, faltaTabela, atualizando, atualizar };
}
