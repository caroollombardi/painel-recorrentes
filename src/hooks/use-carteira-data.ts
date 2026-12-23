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

/** O que mudou entre duas leituras, para o botão Atualizar dizer o que fez. */
export function resumirMudancas(antes: ProjetoCarteira[], depois: ProjetoCarteira[]): string {
  const total = `${depois.length} ${depois.length === 1 ? "projeto" : "projetos"} em aberto, contando os contínuos`;
  if (!antes.length) return `Atualizado: ${total}.`;
  const velho = new Map(antes.map((p) => [p.projeto_gid, p]));
  const novo = new Set(depois.map((p) => p.projeto_gid));
  const n = (q: number, um: string, varios: string) => (q ? `${q} ${q === 1 ? um : varios}` : "");
  const marca = (p: ProjetoCarteira) => [p.situacao, p.proxima, p.proxima_data, p.com_quem, p.dono, p.dono_saiu, p.pendentes].join("|");
  const partes = [
    n(depois.filter((p) => !velho.has(p.projeto_gid)).length, "projeto novo", "projetos novos"),
    n(antes.filter((p) => !novo.has(p.projeto_gid)).length, "encerrado", "encerrados"),
    n(depois.filter((p) => velho.has(p.projeto_gid) && marca(velho.get(p.projeto_gid)!) !== marca(p)).length, "projeto com mudança", "projetos com mudança"),
  ].filter(Boolean);
  return `Atualizado: ${total}. ${partes.length ? `Desde a leitura anterior: ${partes.join(", ")}.` : "Nada mudou no Asana desde a leitura anterior."}`;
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
  const [resultado, setResultado] = useState<string | null>(null);

  const carregar = useCallback(async (): Promise<ProjetoCarteira[] | null> => {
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
      return linhas;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar a carteira.");
      return null;
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  // Lê o Asana. Se a Vercel parar no meio, continua a mesma rodada até terminar.
  const atualizar = useCallback(async () => {
    setAtualizando("Lendo o Asana…");
    setErro(null);
    setResultado(null);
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
    const lidos = await carregar();
    if (falha) setErro(falha);
    else if (lidos) setResultado(resumirMudancas(projetos, lidos));
    setAtualizando(null);
  }, [carregar, projetos]);

  return { projetos, historico, carregando, erro, faltaTabela, atualizando, resultado, atualizar };
}
