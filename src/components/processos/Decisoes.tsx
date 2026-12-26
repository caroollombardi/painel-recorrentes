import { useId, useState } from "react";
import { Check } from "lucide-react";
import { FOCO, VERMELHO } from "@/components/minimal";
import { dataBR, hoje, Selecao } from "@/components/processos/comum";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { nomeLegivel } from "@/lib/nomes";
import { mensagem, rpc, usePermissoes, type Hub } from "@/lib/processos/dados";
import { reais } from "@/lib/processos/situacao";
import type { Decisao } from "@/lib/processos/tipos";
import { cn } from "@/lib/utils";

const DISCRETO = cn("text-[13px] text-muted-foreground hover:text-foreground underline underline-offset-4", FOCO);
const PILULA = cn("min-h-8 px-3.5 py-1 text-[13px] text-left transition-colors", FOCO, "rounded-2xl");

// Quem registra várias decisões da mesma pessoa não precisa digitar o nome de novo
const chave = (quem: string) => `wsa_decide:${quem}`;
const lembrar = (quem: string, nome: string) => { try { localStorage.setItem(chave(quem), nome); } catch { /* sem armazenamento, só não lembra */ } };
const lembrado = (quem: string) => { try { return localStorage.getItem(chave(quem)) ?? ""; } catch { return ""; } };

/** Uma pergunta: as respostas prontas, ou o que já foi decidido. */
export function ItemDecisao({ d, hub, comQuem = true }: { d: Decisao; hub: Hub; comQuem?: boolean }) {
  const { edita } = usePermissoes();
  const { toast } = useToast();
  const nomes = useId();
  const [resposta, setResposta] = useState<string | null>(null), [quem, setQuem] = useState("");
  const [ocupado, setOcupado] = useState(false), [editando, setEditando] = useState(false);
  const aberta = d.status === "aberta";
  const fazer = async (nome: string, args: Record<string, unknown>, ok?: string) => {
    setOcupado(true);
    try { await rpc(nome, args); await hub.recarregar(); if (ok) toast({ title: ok }); setResposta(null); }
    catch (e) { toast({ title: "Não foi possível concluir", description: mensagem(e), variant: "destructive" }); } finally { setOcupado(false); }
  };
  const abrir = (r: string) => { setResposta(r); setQuem(lembrado(d.quem)); };
  const registrar = (e: React.FormEvent) => { e.preventDefault(); lembrar(d.quem, quem.trim()); fazer("ph_decidir", { p_id: d.id, p_resposta: resposta, p_decidido_por: quem }, "Decisão registrada"); };
  return (
    <li className="py-5 border-b border-border/60">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className="text-[15px] leading-snug text-foreground max-w-[62ch]">{d.pergunta}</p>
        <p className="text-xs text-muted-foreground">{comQuem && d.quem}{aberta && d.prazo && <span className={d.prazo < hoje() ? VERMELHO : undefined}>{comQuem ? ", até " : "Até "}{dataBR(d.prazo).slice(0, 5)}</span>}</p>
      </div>
      {d.contexto && <p className="mt-1 text-[13px] text-muted-foreground max-w-[75ch]">{d.contexto}</p>}
      {!aberta ? (
        <div className="mt-3 space-y-1.5">
          <p className="flex gap-2 text-sm text-foreground max-w-[75ch]"><Check aria-label="Decidido" className="w-4 h-4 mt-0.5 shrink-0 text-primary" /><span className="whitespace-pre-line">{d.resposta}</span></p>
          <p className="pl-6 text-[13px] text-muted-foreground">{[d.decidido_por && nomeLegivel(d.decidido_por), d.respondido_em && dataBR(d.respondido_em)].filter(Boolean).join(", ")}. {d.status === "aplicada" ? "Já está no texto do processo." : "Falta passar para o texto do processo."}</p>
          <div className="pl-6 flex flex-wrap gap-x-5 gap-y-1">
            {edita && d.status === "decidida" && <button type="button" disabled={ocupado} onClick={() => fazer("ph_situar_decisao", { p_id: d.id, p_status: "aplicada" })} className={DISCRETO}>Já passei para o texto</button>}
            <button type="button" disabled={ocupado} onClick={() => fazer("ph_situar_decisao", { p_id: d.id, p_status: "aberta" }, "A pergunta voltou a ficar em aberto")} className={DISCRETO}>Desfazer</button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Respostas">
          {d.opcoes.map((o) => <button key={o} type="button" aria-pressed={resposta === o} onClick={() => abrir(o)} className={cn(PILULA, resposta === o ? "bg-primary text-[#0A0A0A]" : "text-foreground shadow-[inset_0_0_0_1px_hsl(var(--foreground)/0.35)] hover:shadow-[inset_0_0_0_1.5px_hsl(var(--primary))]")}>{o}</button>)}
          <button type="button" onClick={() => abrir("")} className={cn(PILULA, "text-muted-foreground shadow-[inset_0_0_0_1px_hsl(var(--border))] hover:text-foreground hover:shadow-[inset_0_0_0_1.5px_hsl(var(--primary))]")}>{d.opcoes.length ? "Outra resposta" : "Responder"}</button>
        </div>
      )}
      {aberta && resposta !== null && (
        <form onSubmit={registrar} className="mt-4 max-w-[620px] space-y-3">
          <label className="block space-y-1"><span className="text-xs text-muted-foreground">Decisão</span><Textarea autoFocus required rows={2} className="min-h-0" value={resposta} onChange={(e) => setResposta(e.target.value)} /></label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block space-y-1 flex-1 min-w-[200px]"><span className="text-xs text-muted-foreground">Quem decidiu</span><Input required list={nomes} value={quem} onChange={(e) => setQuem(e.target.value)} placeholder="Nome da pessoa" /></label>
            <datalist id={nomes}>{hub.pessoas.filter((p) => p.ativo).map((p) => <option key={p.id} value={p.nome} />)}</datalist>
            <Button type="submit" size="sm" className="h-9" disabled={ocupado || !resposta.trim() || !quem.trim()}>{ocupado ? "Registrando…" : "Registrar"}</Button>
            <Button type="button" size="sm" variant="ghost" className="h-9" onClick={() => setResposta(null)}>Cancelar</Button>
            {edita && <button type="button" onClick={() => setEditando(true)} className={cn(DISCRETO, "h-9 ml-auto")}>Editar pergunta</button>}
          </div>
        </form>
      )}
      {editando && <Pergunta hub={hub} d={d} aoFechar={() => setEditando(false)} />}
    </li>
  );
}

const ORDEM = { aberta: 0, decidida: 1, aplicada: 2 };
export const emOrdemDeDecisao = (ds: Decisao[]) => ds.map((d, i) => [d, i] as const).sort(([a, i], [b, j]) => ORDEM[a.status] - ORDEM[b.status] || i - j).map(([d]) => d);

/** Cria uma pergunta ou, com `d`, corrige uma que ainda está em aberto. */
export function Pergunta({ hub, d, processo = "", quem = "", aoFechar }: { hub: Hub; d?: Decisao; processo?: string; quem?: string; aoFechar: () => void }) {
  const { toast } = useToast();
  const lista = useId();
  const [f, setF] = useState(d ? { processo: d.processo_id, pergunta: d.pergunta, quem: d.quem, contexto: d.contexto ?? "", opcoes: d.opcoes.join("\n"), prazo: d.prazo ?? "" } : { processo, pergunta: "", quem, contexto: "", opcoes: "", prazo: "" });
  const [erro, setErro] = useState<string | null>(null), [salvando, setSalvando] = useState(false), [apagar, setApagar] = useState(false);
  const m = (parte: Partial<typeof f>) => setF((x) => ({ ...x, ...parte }));
  const quens = [...new Set(["Sócio", ...hub.processos.flatMap((p) => p.decisoes.map((d) => d.quem))])];
  const fazer = async (nome: string, args: Record<string, unknown>, ok: string) => {
    setSalvando(true); setErro(null);
    try { await rpc(nome, args); await hub.recarregar(); toast({ title: ok }); aoFechar(); } catch (err) { setErro(mensagem(err)); setSalvando(false); }
  };
  const salvar = (e: React.FormEvent) => {
    e.preventDefault();
    fazer("ph_perguntar", { p_processo: f.processo, p_pergunta: f.pergunta, p_quem: f.quem, p_contexto: f.contexto, p_opcoes: f.opcoes.split("\n").map((x) => x.trim()).filter(Boolean), p_prazo: f.prazo || null, p_id: d?.id ?? null }, d ? "Pergunta salva" : "Pergunta criada");
  };
  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{d ? "Editar pergunta" : "Nova pergunta"}</DialogTitle></DialogHeader>
        <form onSubmit={salvar} className="space-y-4">
          <Selecao rotulo="Processo" valor={f.processo} vazio="Escolha" onChange={(v) => m({ processo: v })} opcoes={reais(hub.processos).map((p) => [p.id, `${p.codigo} ${p.nome}`])} />
          <label className="block space-y-1"><span className="text-xs text-muted-foreground">O que precisa ser decidido</span><Textarea required rows={2} className="min-h-0" value={f.pergunta} onChange={(e) => m({ pergunta: e.target.value })} /></label>
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block space-y-1"><span className="text-xs text-muted-foreground">Quem decide</span><Input required list={lista} value={f.quem} onChange={(e) => m({ quem: e.target.value })} /></label>
            <datalist id={lista}>{quens.map((q) => <option key={q} value={q} />)}</datalist>
            <label className="block space-y-1"><span className="text-xs text-muted-foreground">Até quando (opcional)</span><Input type="date" value={f.prazo} onChange={(e) => m({ prazo: e.target.value })} /></label>
          </div>
          <label className="block space-y-1"><span className="text-xs text-muted-foreground">Como é hoje (opcional)</span><Input value={f.contexto} onChange={(e) => m({ contexto: e.target.value })} /></label>
          <label className="block space-y-1"><span className="text-xs text-muted-foreground">Respostas prontas, uma por linha (opcional)</span><Textarea rows={2} className="min-h-0" value={f.opcoes} onChange={(e) => m({ opcoes: e.target.value })} /></label>
          {erro && <p role="alert" className="text-[13px] text-destructive dark:text-red-400">{erro}</p>}
          <DialogFooter className="items-center gap-y-3">
            {d && <button type="button" disabled={salvando} onBlur={() => setApagar(false)} onClick={() => (apagar ? fazer("ph_apagar_decisao", { p_id: d.id }, "Pergunta apagada") : setApagar(true))} className={cn(DISCRETO, "sm:mr-auto", apagar && VERMELHO)}>{apagar ? "Apagar mesmo?" : "Apagar pergunta"}</button>}
            <Button type="submit" disabled={salvando || !f.processo || !f.pergunta.trim() || !f.quem.trim()}>{salvando ? "Salvando…" : d ? "Salvar" : "Criar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
