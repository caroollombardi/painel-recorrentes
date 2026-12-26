import { useState } from "react";
import { Link } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { Aviso, FOCO, VERMELHO } from "@/components/minimal";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { dataBR } from "@/lib/datas";
import { mensagem, rpc, type Hub, type ProcessoLista } from "@/lib/processos/dados";
import type { Medida } from "@/lib/processos/medidas";
import { CRITICIDADE, NIVEL, STATUS, TIPO_MACRO } from "@/lib/processos/tipos";
import { cn } from "@/lib/utils";

export const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
export { dataBR };
export const revisaoVencida = (p: ProcessoLista) => !!p.vigente && !!p.proxima_revisao && p.proxima_revisao < hoje();
/** Status para listar: um processo publicado que está sendo editado continua publicado. */
export const statusDe = (p: ProcessoLista) => (p.arquivado_em ? "arquivado" : p.versao?.status ?? "rascunho");
export const textoStatus = (p: ProcessoLista) => STATUS[statusDe(p)] + (p.vigente && p.aberta && !p.arquivado_em ? `, com versão ${p.aberta.numero} ${STATUS[p.aberta.status].toLowerCase()}` : "");

export function Migalhas({ itens }: { itens: [string, string?][] }) {
  return (
    <nav aria-label="Você está em" className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted-foreground">
      {itens.map(([t, para], i) => <span key={i} className="inline-flex items-center gap-1.5">{i > 0 && <span aria-hidden>/</span>}{para ? <Link to={para} className="hover:text-foreground hover:underline underline-offset-4">{t}</Link> : <span className="text-foreground">{t}</span>}</span>)}
    </nav>
  );
}

/** Os números de um processo em uma linha, com o caminho para a tela de onde eles vêm. */
export function NumerosDoProcesso({ id, medidas }: { id: string; medidas: Medida[] }) {
  const dele = medidas.filter((m) => m.processo === id && m.valor !== null);
  if (!dele.length) return null;
  return (
    <p className="flex flex-wrap gap-x-6 gap-y-1 text-[13px]">{dele.map((m) => (
      <Link key={m.texto} to={m.destino} title="Ver de onde vem este número" className={cn("group text-muted-foreground hover:text-foreground", FOCO)}>
        <span className={cn("font-semibold tabular-nums", m.urgente ? VERMELHO : "text-foreground")}>{m.valor}</span> <span className="group-hover:underline underline-offset-4 decoration-border">{m.texto}</span>
      </Link>))}</p>
  );
}

/** Moldura das telas do Process Hub: espera os dados e explica quando as tabelas ainda não existem. */
export function TelaHub({ hub, children }: { hub: Hub; children: React.ReactNode }) {
  return (
    <AppShell>
      {hub.carregando ? <p className="text-sm text-muted-foreground py-16 text-center">Carregando…</p>
        : hub.semTabelas ? <div className="max-w-[1120px] mx-auto pt-4"><Aviso>O Process Hub ainda não tem tabelas no banco. Rode o arquivo <b>supabase/sql/08_process_hub.sql</b> no SQL Editor do Supabase e recarregue esta página.</Aviso></div>
        : hub.erro ? <div className="max-w-[1120px] mx-auto pt-4"><Aviso>{hub.erro}</Aviso></div> : children}
    </AppShell>
  );
}

const SELECT = "w-full h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";
export function Selecao({ rotulo, valor, onChange, vazio, opcoes, grupos }: { rotulo: string; valor: string; onChange: (v: string) => void; vazio?: string; opcoes?: [string, string][]; grupos?: [string, [string, string][]][] }) {
  const op = ([v, t]: [string, string]) => <option key={v} value={v}>{t}</option>;
  return <label className="block space-y-1"><span className="text-xs text-muted-foreground">{rotulo}</span><select value={valor} onChange={(e) => onChange(e.target.value)} className={SELECT}>{vazio !== undefined && <option value="">{vazio}</option>}{opcoes?.map(op)}{grupos?.map(([g, o]) => <optgroup key={g} label={g}>{o.map(op)}</optgroup>)}</select></label>;
}
export const opcoesMacro = (hub: Hub): [string, [string, string][]][] =>
  (["estrategico", "finalistico", "suporte"] as const).map((t) => [TIPO_MACRO[t], hub.macros.filter((m) => m.tipo === t && m.ativo).map((m) => [m.id, m.nome])]);

export function NovoProcesso({ hub, aberto, aoFechar, aoCriar, inicial = {} }: { hub: Hub; aberto: boolean; aoFechar: () => void; aoCriar: (id: string) => void; inicial?: { macro?: string; area?: string; pai?: ProcessoLista } }) {
  const vazio = { nome: "", area: inicial.pai?.area_id ?? inicial.area ?? "", macro: inicial.pai?.macroprocesso_id ?? inicial.macro ?? "", pai: inicial.pai?.id ?? "", nivel: inicial.pai ? (inicial.pai.nivel === "processo" ? "subprocesso" : "procedimento") : "processo", responsavel: "", criticidade: "media" };
  const [f, setF] = useState(vazio);
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  const m = (parte: Partial<typeof f>) => setF((x) => ({ ...x, ...parte }));
  const criar = async (e: React.FormEvent) => {
    e.preventDefault(); setCriando(true); setErro(null);
    try {
      const id = await rpc<string>("ph_criar_processo", { p_nome: f.nome, p_area: f.area, p_macro: f.macro || null, p_pai: f.nivel === "processo" ? null : f.pai || null, p_nivel: f.nivel, p_responsavel: f.responsavel || null, p_criticidade: f.criticidade });
      await hub.recarregar(); aoCriar(id);
    } catch (err) { setErro(mensagem(err)); } finally { setCriando(false); }
  };
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Novo processo</DialogTitle></DialogHeader>
        <form onSubmit={criar} className="space-y-4">
          <label className="block space-y-1"><span className="text-xs text-muted-foreground">Nome</span><Input autoFocus required value={f.nome} onChange={(e) => m({ nome: e.target.value })} placeholder="Ex.: Elaboração de contratos" /></label>
          <div className="grid sm:grid-cols-2 gap-4">
            <Selecao rotulo="Área" valor={f.area} vazio="Escolha" onChange={(v) => m({ area: v })} opcoes={hub.areas.filter((a) => a.ativa).map((a) => [a.id, a.nome])} />
            <Selecao rotulo="Tema" valor={f.macro} vazio="Definir depois" onChange={(v) => m({ macro: v })} grupos={opcoesMacro(hub)} />
            <Selecao rotulo="Nível" valor={f.nivel} onChange={(v) => m({ nivel: v })} opcoes={Object.entries(NIVEL)} />
            {f.nivel !== "processo" && <Selecao rotulo="Faz parte de" valor={f.pai} vazio="Escolha" onChange={(v) => m({ pai: v })} opcoes={hub.processos.filter((p) => !p.arquivado_em && p.nivel !== "procedimento" && (f.nivel === "procedimento" || p.nivel === "processo")).map((p) => [p.id, `${p.codigo} ${p.nome}`])} />}
            <Selecao rotulo="Responsável" valor={f.responsavel} vazio="Definir depois" onChange={(v) => m({ responsavel: v })} opcoes={hub.pessoas.filter((p) => p.ativo).map((p) => [p.id, p.nome])} />
            <Selecao rotulo="Criticidade" valor={f.criticidade} onChange={(v) => m({ criticidade: v })} opcoes={Object.entries(CRITICIDADE)} />
          </div>
          <p className="text-xs text-muted-foreground">O código sai sozinho, pela sigla da área.</p>
          {erro && <p role="alert" className="text-[13px] text-destructive dark:text-red-400">{erro}</p>}
          <DialogFooter><Button type="submit" disabled={criando || !f.nome.trim() || !f.area || (f.nivel !== "processo" && !f.pai)}>{criando ? "Criando…" : "Criar"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
