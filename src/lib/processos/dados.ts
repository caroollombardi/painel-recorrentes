import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { docValido } from "./fluxo";
import { CAMPOS_TEXTO, type Area, type Atividade, type Fluxo, type Macro, type PessoaRef, type Processo, type StatusVersao, type Versao, type VersaoResumo } from "./tipos";

export const db = supabase as any; // tabelas ph_ ainda fora dos tipos gerados

/** Mensagem do banco sem o código técnico na frente. */
export const mensagem = (e: unknown) => (e as { message?: string })?.message?.replace(/^CONFLITO: /, "") || "Não foi possível concluir. Tente de novo.";
const faltaTabela = (e: any) => ["42P01", "PGRST205", "PGRST202"].includes(e?.code);
export async function rpc<T = void>(nome: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(nome, args);
  if (error) throw error;
  return data as T;
}
async function ler<T>(q: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as T;
}

/** O mesmo que o banco aplica em ph_papel(): aqui serve só para mostrar ou não os botões. */
export function usePermissoes() {
  const { isAdmin, hasRole } = useAuth();
  const edita = isAdmin || hasRole("gestao");
  const aprova = isAdmin || hasRole("socio");
  return { edita, aprova, veTudo: edita || aprova };
}

export interface ProcessoLista extends Processo { area?: Area; macro?: Macro; responsavel?: PessoaRef; vigente?: VersaoResumo; aberta?: VersaoResumo; /** A versão que a lista mostra: a publicada ou, sem ela, a que está aberta. */ versao?: VersaoResumo; automatizavel: boolean; favorito: boolean }

export function useHub() {
  const { user } = useAuth();
  const cliente = useQueryClient();
  const q = useQuery({
    queryKey: ["ph", user?.id], staleTime: 60_000, retry: (n, e) => !faltaTabela(e) && n < 2,
    queryFn: async () => {
      const [areas, macros, processos, versoes, pessoas, favoritos, auto] = await Promise.all([
        ler<Area[]>(db.from("ph_areas").select("*").order("ordem")),
        ler<Macro[]>(db.from("ph_macroprocessos").select("*").order("ordem")),
        ler<Processo[]>(db.from("ph_processos").select("*").order("codigo").limit(5000)),
        ler<VersaoResumo[]>(db.from("ph_versoes").select("id,processo_id,numero,status,atualizado_em").neq("status", "arquivado").limit(10000)),
        rpc<PessoaRef[]>("ph_pessoas"),
        ler<{ processo_id: string }[]>(db.from("ph_favoritos").select("processo_id")),
        ler<{ versao_id: string }[]>(db.from("ph_atividades").select("versao_id").not("automacao", "is", null).limit(10000)),
      ]);
      return { areas, macros, processos, versoes, pessoas: [...(pessoas ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), favoritos: new Set(favoritos.map((f) => f.processo_id)), auto: new Set(auto.map((a) => a.versao_id)) };
    },
  });
  const processos = useMemo<ProcessoLista[]>(() => {
    if (!q.data) return [];
    const { areas, macros, versoes, pessoas, favoritos, auto } = q.data;
    const por = <T extends { id: string }>(l: T[]) => new Map(l.map((x) => [x.id, x]));
    const a = por(areas), m = por(macros), g = por(pessoas);
    const vig = new Map<string, VersaoResumo>(), aberta = new Map<string, VersaoResumo>();
    for (const v of versoes) (v.status === "publicado" ? vig : aberta).set(v.processo_id, v);
    return q.data.processos.map((p) => {
      const versao = vig.get(p.id) ?? aberta.get(p.id);
      return { ...p, area: a.get(p.area_id), macro: m.get(p.macroprocesso_id ?? ""), responsavel: g.get(p.responsavel_id ?? ""), vigente: vig.get(p.id), aberta: aberta.get(p.id), versao, automatizavel: !!versao && auto.has(versao.id), favorito: favoritos.has(p.id) };
    });
  }, [q.data]);
  const recarregar = useCallback(() => cliente.invalidateQueries({ queryKey: ["ph"] }), [cliente]);
  return {
    areas: q.data?.areas ?? [], macros: q.data?.macros ?? [], pessoas: q.data?.pessoas ?? [], processos, carregando: q.isLoading,
    semTabelas: faltaTabela(q.error), erro: q.error ? mensagem(q.error) : null, recarregar,
  };
}
export type Hub = ReturnType<typeof useHub>;

export async function alternarFavorito(p: ProcessoLista) {
  const r = p.favorito ? await db.from("ph_favoritos").delete().eq("processo_id", p.id) : await db.from("ph_favoritos").insert({ processo_id: p.id });
  if (r.error) throw r.error;
}

export async function lerVersao(id: string): Promise<{ versao: Versao; fluxo: Fluxo }> {
  const [v, raias, ativ, con] = await Promise.all([
    ler<Versao[]>(db.from("ph_versoes").select("*").eq("id", id)),
    ler<any[]>(db.from("ph_raias").select("id,nome,tipo,ordem,tamanho").eq("versao_id", id).order("ordem")),
    ler<any[]>(db.from("ph_atividades").select("*,ph_checklist(texto,ordem),ph_documentos(tipo,titulo,url,ordem)").eq("versao_id", id)),
    ler<any[]>(db.from("ph_conexoes").select("id,origem,destino,origem_lado,destino_lado,condicao").eq("versao_id", id)),
  ]);
  if (!v[0]) throw new Error("Versão não encontrada.");
  const porOrdem = (a: any, b: any) => a.ordem - b.ordem;
  const atividades: Atividade[] = ativ.map(({ ph_checklist: chk, ph_documentos: docs, versao_id: _v, ...a }) => ({
    ...a, checklist: [...(chk ?? [])].sort(porOrdem).map((c) => c.texto), documentos: [...(docs ?? [])].sort(porOrdem).map(({ tipo, titulo, url }) => ({ tipo, titulo, url })),
  }));
  return { versao: v[0], fluxo: { orientacao: v[0].orientacao, raias, atividades, conexoes: con } };
}

/** Grava o desenho inteiro. Devolve a nova marca de leitura, usada na próxima gravação. */
export function gravarFluxo(versaoId: string, lido: string, f: Fluxo): Promise<string> {
  return rpc<string>("ph_salvar_fluxo", {
    p_versao: versaoId, p_lido: lido, p_orientacao: f.orientacao, p_raias: f.raias, p_conexoes: f.conexoes,
    p_atividades: f.atividades.map((a) => ({
      ...a, ...Object.fromEntries(CAMPOS_TEXTO.map((c) => [c, a[c]?.trim() || null])),
      checklist: a.checklist.map((t) => t.trim()).filter(Boolean),
      documentos: a.documentos.filter(docValido).map((d) => ({ ...d, titulo: d.titulo.trim(), url: d.url.trim() })),
    })),
  });
}
export async function mudarStatus(versaoId: string, status: StatusVersao) {
  const { data, error } = await db.from("ph_versoes").update({ status }).eq("id", versaoId).select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("Seu perfil não pode mudar esta versão.");
}
