import { supabase } from "@/integrations/supabase/client";

// Valor-hora de cada pessoa, lido do cadastro (Configurações > Equipe). Usado só na importação por planilha:
// a atualização pelo Asana calcula no servidor, com a mesma tabela.
let valores = new Map<string, number>();

const chave = (nome: string) => nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

export async function carregarValoresHora(): Promise<void> {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const { data, error } = await (supabase as any).from("equipe").select("nome, apelidos, equipe_taxas(valor_hora, vigencia_inicio, vigencia_fim)");
  if (error || !data?.length) throw new Error("Não foi possível ler os valores-hora do cadastro.");
  const novo = new Map<string, number>();
  for (const p of data) {
    const v = (p.equipe_taxas ?? []).find((t: any) => t.vigencia_inicio <= hoje && (!t.vigencia_fim || t.vigencia_fim >= hoje));
    if (v) for (const n of [p.nome, ...(p.apelidos ?? [])]) novo.set(chave(n), Number(v.valor_hora));
  }
  valores = novo;
}

export const getLawyerHourlyRate = (nome: string): number => valores.get(chave(nome ?? "")) ?? 0;
