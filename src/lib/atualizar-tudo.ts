import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";

// Botão "Atualizar" da tela inicial: lê o Asana para o sistema inteiro. As mesmas rotinas rodam sozinhas toda manhã.
// O andamento fica fora das telas: dá para navegar enquanto atualiza.

interface Etapa { nome: string; rota: string; /** Rota que lê por partes: diz o que falta e como continuar. */ continua?: (j: any) => string | null }

// Uma de cada vez: duas leituras juntas passam do limite de uso do Asana e voltam pela metade
const ETAPAS: Etapa[] = [
  { nome: "clientes recorrentes", rota: "/api/asana-recorrentes" },
  { nome: "carteira de projetos", rota: "/api/sync-carteira", continua: (j) => (j.pendentes ? `?rodada=${encodeURIComponent(j.rodada)}` : null) },
  { nome: "indicadores de Contratos", rota: "/api/sync-contratos" },
  { nome: "indicadores de Societário", rota: "/api/sync-societario", continua: (j) => (j.pendentes ? "" : null) },
  { nome: "prospecção", rota: "/api/asana-prospeccao" },
  { nome: "registros na junta", rota: "/api/asana-registros" },
  { nome: "mês anterior dos recorrentes", rota: "/api/asana-recorrentes?mes=anterior" },
];
const TOTAL = ETAPAS.length;
const PAUSA_MS = 60_000; // o limite de uso do Asana é contado por minuto
const MAX_PARTES = 6;

export interface EstadoAtualizacao { rodando: boolean; feitas: number; total: number; resultado: { texto: string; erro: boolean } | null }
let estado: EstadoAtualizacao = { rodando: false, feitas: 0, total: TOTAL, resultado: null };
const ouvintes = new Set<() => void>();
const mudar = (parte: Partial<EstadoAtualizacao>) => { estado = { ...estado, ...parte }; ouvintes.forEach((f) => f()); };

export const estadoAtualizacao = () => estado;
export const useAtualizacao = () => useSyncExternalStore((f) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; }, estadoAtualizacao);

const EVENTO = "painelAtualizado";
/** Chama `reler` a cada etapa concluída. Devolve a função que cancela. */
export function aoAtualizar(reler: () => void): () => void {
  window.addEventListener(EVENTO, reler);
  return () => window.removeEventListener(EVENTO, reler);
}

async function rodarEtapa(e: Etapa): Promise<void> {
  let extra = "";
  for (let parte = 0; parte < MAX_PARTES; parte++) {
    // A sessão pode ser renovada no meio: pega o acesso atual a cada chamada
    const { data: { session } } = await supabase.auth.getSession();
    const r = await fetch(e.rota + extra, { headers: { Authorization: `Bearer ${session?.access_token ?? ""}` } });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || j.error || j.ok === false) throw new Error(j?.erro || j?.error || `Erro ${r.status}`);
    const proxima = e.continua?.(j) ?? null;
    if (proxima === null) return;
    extra = proxima;
  }
  throw new Error("Não terminou a tempo");
}

export async function atualizarTudo(): Promise<void> {
  if (estado.rodando) return;
  mudar({ rodando: true, feitas: 0, resultado: null });
  const falhas: string[] = [];
  for (const e of ETAPAS) {
    try {
      await rodarEtapa(e).catch(async (err) => {
        console.warn("[atualizar] nova tentativa:", e.nome, err);
        await new Promise((ok) => setTimeout(ok, PAUSA_MS));
        return rodarEtapa(e);
      });
    } catch (err) { console.error("[atualizar]", e.nome, err); falhas.push(e.nome); }
    mudar({ feitas: estado.feitas + 1 });
    window.dispatchEvent(new Event(EVENTO));
  }
  mudar({
    rodando: false,
    resultado: falhas.length
      ? { erro: true, texto: `Não atualizou: ${falhas.join(", ")}. O resto está em dia. Tente de novo em alguns minutos.` }
      : { erro: false, texto: "Tudo atualizado agora" },
  });
}
