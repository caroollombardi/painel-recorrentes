import { supabase } from "@/integrations/supabase/client";

export interface ResultadoRecorrentes {
  mes: string; clientes: number; horas: number; valor: number;
  incompletos: string[]; semProjeto: string[]; semValor: { nome: string; horas: number }[];
}

/** Pede ao servidor para ler o Asana, calcular com o cadastro e gravar. É a mesma rotina que roda todo dia. */
export async function atualizarRecorrentes(): Promise<ResultadoRecorrentes> {
  const { data: { session } } = await supabase.auth.getSession();
  const r = await fetch("/api/asana-recorrentes", { headers: { Authorization: `Bearer ${session?.access_token ?? ""}` } });
  const j = await r.json().catch(() => null);
  if (!j?.ok) throw new Error(j?.erro || "O servidor demorou demais para responder. Tente de novo em 1 minuto.");
  return j;
}
