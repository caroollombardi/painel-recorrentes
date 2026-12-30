import { useQuery } from "@tanstack/react-query";
import type { LinhaNumero } from "@/components/minimal";
import { supabase } from "@/integrations/supabase/client";
import { dataBR, hojeSP } from "@/lib/datas";

// Cópia de segurança do painel. Quem faz é o servidor (api/copia.ts), toda madrugada, depois de ligada; aqui as telas leem como foi.

export interface EstadoDaCopia {
  /** Nunca ligada: vazio. Desligada por alguém: false. */ ligada?: boolean;
  url?: string; dono?: string; quando?: string; bytes?: number; fora?: string[];
  encolheram?: { tabela: string; antes: number; agora: number }[];
  erro?: { quando: string; texto: string } | null;
}
export interface CopiaGuardada { em: string; bytes: number; url: string | null }

const dia = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
/** "hoje, às 03:12", "ontem, às 03:12" ou "24/12, às 03:12" */
export function quandoFoi(iso: string, hoje = hojeSP()): string {
  const d = dia(new Date(iso)), ontem = dia(new Date(Date.parse(`${hoje}T12:00:00Z`) - 864e5));
  return `${d === hoje ? "hoje" : d === ontem ? "ontem" : dataBR(d).slice(0, 5)}, às ${hora(iso)}`;
}
export const tamanho = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`);

const NOMES: Record<string, string> = {
  alert_settings: "Limites gerais", carteira_historico: "Histórico da Carteira", cliente_alertas: "Limites por cliente", cliente_contratos: "Contratos dos clientes", clientes: "Clientes",
  contratos_ajustes: "Ajustes de Contratos", contratos_sla_regras: "Prazos de Contratos", dashboard_data: "Leituras do Asana", equipe: "Equipe", equipe_taxas: "Valor-hora do time", feriados: "Feriados",
  monthly_snapshots: "Meses fechados dos recorrentes", profiles: "Usuários", user_roles: "Acessos dos usuários",
  ph_areas: "Áreas", ph_atividades: "Atividades dos processos", ph_auditoria: "Histórico dos processos", ph_checklist: "Checklists dos processos", ph_conexoes: "Setas dos fluxos", ph_decisoes: "Decisões",
  ph_documentos: "Documentos dos processos", ph_leituras: "Leituras dos processos", ph_macroprocessos: "Temas dos processos", ph_processos: "Processos", ph_raias: "Raias dos fluxos", ph_sugestoes: "Sugestões", ph_versoes: "Versões dos processos",
};
export const nomeDaTabela = (t: string) => NOMES[t] ?? t;

const ATRASO = 36 * 36e5; // a da madrugada roda todo dia: passou de um dia e meio, falhou
/** O que a tela inicial precisa dizer a quem administra. Com tudo em dia, nada. */
export function avisosDaCopia(e: EstadoDaCopia | undefined, agora = Date.now()): LinhaNumero[] {
  if (!e) return [];
  const para = "/settings?aba=copia", n = e.encolheram?.length ?? 0;
  if (!e.ligada) return e.ligada === undefined ? [{ valor: "Sem", texto: "cópia de segurança do painel: falta ligar", para }] : []; // quem desligou já sabe
  return [
    ...(!e.quando || agora - Date.parse(e.quando) > ATRASO ? [{ valor: "Sem", texto: e.quando ? `cópia de segurança desde ${dataBR(dia(new Date(e.quando))).slice(0, 5)}` : "cópia de segurança do painel", para, urgente: true }] : []),
    ...(n ? [{ valor: n, texto: n === 1 ? "tabela do painel perdeu linhas" : "tabelas do painel perderam linhas", para, urgente: true, ajuda: "Mais de um terço das linhas sumiu desde a cópia de segurança anterior" }] : []),
  ];
}

export const useCopia = (ligado: boolean) => useQuery({
  queryKey: ["copia"], enabled: ligado, staleTime: 5 * 6e4,
  queryFn: async (): Promise<EstadoDaCopia> => {
    const { data, error } = await supabase.from("dashboard_data").select("data").eq("file_name", "__copia__").maybeSingle();
    if (error) throw error;
    return (data?.data ?? {}) as EstadoDaCopia;
  },
});

export type AcaoDaCopia = "ligar" | "desligar" | "copiar" | "aceitar";
export async function chamarCopia(acao?: AcaoDaCopia): Promise<{ copias?: CopiaGuardada[]; /** Desligada: de quem seria a tarefa, ou por que não dá. */ guardaria?: string; aviso?: string }> {
  const { data: { session } } = await supabase.auth.getSession();
  const r = await fetch(acao ? "/api/copia" : "/api/copia?lista=1", {
    method: acao ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` }, body: acao ? JSON.stringify({ acao }) : undefined,
  });
  const j = await r.json().catch(() => null);
  if (!j?.ok) throw new Error(j?.erro || "Não foi possível concluir. Tente de novo.");
  return j;
}
