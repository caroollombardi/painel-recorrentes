import { useCallback, useEffect, useState } from "react";
import { Check, MessageSquarePlus, Reply, Trash2, Undo2 } from "lucide-react";
import { Acao, FOCO } from "@/components/minimal";
import { Selecao } from "@/components/processos/comum";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { nomeLegivel } from "@/lib/nomes";
import { mensagem, rpc, usePermissoes, type Hub, type ProcessoLista } from "@/lib/processos/dados";
import { ehPassoDeTrabalho, emOrdem, nomeDe } from "@/lib/processos/fluxo";
import { diaLocal } from "@/lib/datas";
import { emLista, separarLeitores } from "@/lib/processos/retorno";
import { STATUS_SUGESTAO, type Fluxo, type Leitor, type Sugestao, type Versao } from "@/lib/processos/tipos";
import { cn } from "@/lib/utils";

/** Fim da página: onde a pessoa termina de ler é onde ela confirma ou sugere. */
export function FimDaLeitura({ versao, hub, sugerir, faltaVer, abrirTodos }: { versao: Versao; hub: Hub; sugerir: () => void; /** Passos que a pessoa ainda não abriu. */ faltaVer: number; abrirTodos: () => void }) {
  const { veTudo } = usePermissoes();
  const { toast } = useToast();
  const publicada = versao.status === "publicado";
  const [gente, setGente] = useState<Leitor[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const ler = useCallback(async () => { if (publicada) try { setGente(await rpc<Leitor[]>("ph_leitores", { p_versao: versao.id })); } catch { setGente([]); } }, [publicada, versao.id]);
  useEffect(() => { setGente(null); ler(); }, [ler]);
  const confirmar = async () => {
    setOcupado(true);
    try { await rpc("ph_confirmar_leitura", { p_versao: versao.id }); await Promise.all([ler(), hub.recarregar()]); }
    catch (e) { toast({ title: "Não foi possível confirmar", description: mensagem(e), variant: "destructive" }); } finally { setOcupado(false); }
  };
  const meu = gente?.find((g) => g.eu)?.lido_em;
  const { leram, faltam } = separarLeitores(gente ?? []);
  return (
    <section aria-label="Leitura e sugestões" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 min-h-9">
        {!publicada ? <p className="text-[13px] text-muted-foreground">No dia a dia é diferente? Conte para nós.</p>
          : !gente ? <span />
          : meu ? <p role="status" className="inline-flex items-center gap-2 text-[13px] text-foreground"><Check aria-hidden className="w-4 h-4 text-primary" />Você leu e entendeu em {diaLocal(meu)}.</p>
          : faltaVer > 0 ? <p className="text-[13px] text-muted-foreground">Para confirmar a leitura, abra {faltaVer === 1 ? "o passo que falta" : `os ${faltaVer} passos que faltam`}. <button type="button" onClick={abrirTodos} className={cn("text-foreground underline underline-offset-4 decoration-primary", FOCO)}>Abrir todos</button></p>
          : <p className="text-[13px] text-muted-foreground max-w-[60ch]">{versao.numero > 1 && versao.resumo ? <><span className="text-foreground">Mudou na versão {versao.numero}:</span> {versao.resumo}</> : "Leu até o fim? Confirme aqui."}</p>}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Acao icone={MessageSquarePlus} onClick={sugerir}>Sugerir melhoria</Acao>
          {publicada && gente && !meu && <Button size="sm" disabled={ocupado || faltaVer > 0} onClick={confirmar}>{ocupado ? "Confirmando…" : "Li e entendi"}</Button>}
        </div>
      </div>
      {publicada && veTudo && gente && gente.length > 0 && (
        <details className="text-[13px]">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground w-fit">Já leram: {leram.length} de {gente.length}</summary>
          <dl className="mt-3 space-y-3 max-w-[75ch]">
            {faltam.length > 0 && <div><dt className="text-xs text-muted-foreground">Faltam</dt><dd className="text-foreground mt-0.5">{emLista(faltam.map((g) => g.nome))}</dd></div>}
            {leram.length > 0 && <div><dt className="text-xs text-muted-foreground">Leram</dt><dd className="text-foreground mt-0.5">{emLista(leram.map((g) => `${g.nome} (${diaLocal(g.lido_em!)})`))}</dd></div>}
          </dl>
        </details>
      )}
    </section>
  );
}

/** Uma pergunta só. Aberta a partir de um passo, já vem com ele escolhido. */
export function SugerirMelhoria({ versao, fluxo, passo, aoFechar, aoEnviar }: { versao: Versao; fluxo: Fluxo; passo: string; aoFechar: () => void; aoEnviar: () => Promise<unknown> }) {
  const { toast } = useToast();
  const [onde, setOnde] = useState(passo), [texto, setTexto] = useState(""), [erro, setErro] = useState<string | null>(null), [enviando, setEnviando] = useState(false);
  const passos = emOrdem(fluxo).filter(ehPassoDeTrabalho).map((a, i) => [a.id, `${i + 1}. ${nomeDe(a)}`] as [string, string]);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault(); setEnviando(true); setErro(null);
    try {
      await rpc("ph_sugerir", { p_versao: versao.id, p_atividade: onde || null, p_texto: texto });
      await aoEnviar(); toast({ title: "Sugestão enviada", description: "A resposta aparece aqui, em Sugestões." }); aoFechar();
    } catch (err) { setErro(mensagem(err)); setEnviando(false); }
  };
  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Sugerir melhoria</DialogTitle></DialogHeader>
        <form onSubmit={enviar} className="space-y-4">
          <Selecao rotulo="Sobre" valor={onde} vazio="O processo inteiro" onChange={setOnde} opcoes={passos} />
          <label className="block space-y-1"><span className="text-xs text-muted-foreground">O que pode melhorar?</span>
            <Textarea autoFocus rows={4} maxLength={2000} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: hoje quem faz isso é o financeiro." /></label>
          {erro && <p role="alert" className="text-[13px] text-destructive dark:text-red-400">{erro}</p>}
          <DialogFooter><Button type="submit" disabled={enviando || texto.trim().length < 3}>{enviando ? "Enviando…" : "Enviar"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Sugestoes({ p, fluxo, hub, verPasso }: { p: ProcessoLista; fluxo: Fluxo; hub: Hub; verPasso: (id: string) => void }) {
  const { veTudo } = usePermissoes();
  const { toast } = useToast();
  const [aberta, setAberta] = useState<Sugestao | null>(null);
  const [resposta, setResposta] = useState(""), [ocupado, setOcupado] = useState(false);
  const fazer = async (nome: string, args: Record<string, unknown>) => {
    setOcupado(true);
    try { await rpc(nome, args); await hub.recarregar(); setAberta(null); setResposta(""); }
    catch (e) { toast({ title: "Não foi possível concluir", description: mensagem(e), variant: "destructive" }); } finally { setOcupado(false); }
  };
  if (!p.sugestoes.length) return <p className="text-sm text-muted-foreground py-6">Nenhuma sugestão por aqui.</p>;
  return (
    <>
      <ul>{p.sugestoes.map((s) => {
        const a = s.atividade_chave ? fluxo.atividades.find((x) => x.chave === s.atividade_chave) : undefined;
        return (
          <li key={s.id} className="py-4 first:pt-0 border-b border-border/60 grid sm:grid-cols-[1fr_auto] gap-x-8 gap-y-2">
            <div className="min-w-0 max-w-[75ch] space-y-1.5">
              <p className="text-xs text-muted-foreground">{s.minha ? "Você" : nomeLegivel(s.autor)}, {diaLocal(s.criado_em)}, sobre {a ? <button onClick={() => verPasso(a.id)} className={cn("text-foreground hover:underline underline-offset-4", FOCO)}>{nomeDe(a)}</button> : s.passo ? `${s.passo} (versão ${s.versao})` : "o processo inteiro"}</p>
              <p className="text-sm text-foreground whitespace-pre-line break-words">{s.texto}</p>
              {s.status !== "nova" && <p className={cn("text-[13px] border-l-2 pl-3 whitespace-pre-line break-words", s.status === "aceita" ? "border-primary" : "border-border")}><span className="font-medium text-foreground">{STATUS_SUGESTAO[s.status]}</span>{s.respondido_em && <span className="text-muted-foreground"> em {diaLocal(s.respondido_em)}</span>}{s.resposta && <span className="block text-foreground">{s.resposta}</span>}</p>}
            </div>
            <div className="flex sm:justify-end items-start gap-x-5">
              {s.status === "nova" && s.minha && <Acao icone={Trash2} disabled={ocupado} onClick={() => fazer("ph_retirar_sugestao", { p_id: s.id })}>Retirar</Acao>}
              {veTudo && (s.status === "nova" ? <Acao icone={Reply} disabled={ocupado} onClick={() => { setAberta(s); setResposta(""); }}>Responder</Acao>
                : <Acao icone={Undo2} disabled={ocupado} onClick={() => fazer("ph_responder_sugestao", { p_id: s.id, p_status: "nova", p_resposta: null })}>Reabrir</Acao>)}
              {!veTudo && s.status === "nova" && <span className="h-8 inline-flex items-center text-[13px] text-muted-foreground">{STATUS_SUGESTAO.nova}</span>}
            </div>
          </li>
        );
      })}</ul>
      <Dialog open={!!aberta} onOpenChange={(v) => !v && setAberta(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Responder sugestão</DialogTitle></DialogHeader>
          <p className="text-[13px] text-foreground whitespace-pre-line break-words border-l-2 border-border pl-3 max-h-40 overflow-y-auto">{aberta?.texto}</p>
          <label className="block space-y-1"><span className="text-xs text-muted-foreground">Resposta (obrigatória se for "Não agora")</span><Textarea autoFocus rows={3} value={resposta} onChange={(e) => setResposta(e.target.value)} /></label>
          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={ocupado || !resposta.trim()} onClick={() => fazer("ph_responder_sugestao", { p_id: aberta!.id, p_status: "recusada", p_resposta: resposta })}>Não agora</Button>
            <Button disabled={ocupado} onClick={() => fazer("ph_responder_sugestao", { p_id: aberta!.id, p_status: "aceita", p_resposta: resposta })}>Aceitar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
