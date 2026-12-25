import { useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Abas, Aviso, Pagina, Titulo } from "@/components/minimal";
import { Migalhas, TelaHub } from "@/components/processos/comum";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { db, mensagem, useHub, usePermissoes } from "@/lib/processos/dados";
import { cn } from "@/lib/utils";
import { TIPO_MACRO, type TipoMacro } from "@/lib/processos/tipos";

type Item = { id: string; nome: string; ordem: number; sigla?: string; ativo: boolean };

export default function Estrutura() {
  const hub = useHub();
  const { edita } = usePermissoes();
  const { toast } = useToast();
  const [aba, setAba] = useState<"areas" | "macros">("areas");
  const rodar = async (acao: () => PromiseLike<{ error: any }>) => {
    const { error } = await acao();
    if (error) toast({ title: "Não foi possível salvar", description: error.code === "23505" ? "Já existe um item com esse nome ou sigla." : error.code === "23514" ? "A sigla tem de 2 a 5 letras maiúsculas." : mensagem(error), variant: "destructive" });
    await hub.recarregar();
    return !error;
  };
  return (
    <TelaHub hub={hub}>
      <Pagina titulo="Áreas e macroprocessos" caminho={<Migalhas itens={[["Processos", "/processos"], ["Áreas e macroprocessos"]]} />} apoio="A base da cadeia de valor e dos códigos dos processos">
        {!edita ? <Aviso>Seu perfil não altera a estrutura.</Aviso> : (
          <>
            <Abas<"areas" | "macros"> rotulo="Estrutura" valor={aba} onChange={setAba} opcoes={[["areas", "Áreas"], ["macros", "Macroprocessos"]]} />
            {aba === "areas" ? (
              <Lista tabela="ph_areas" campoAtivo="ativa" comSigla itens={hub.areas.map((a) => ({ ...a, ativo: a.ativa }))} uso={(id) => hub.processos.filter((p) => p.area_id === id).length} rodar={rodar} />
            ) : (["estrategico", "finalistico", "suporte"] as TipoMacro[]).map((t) => (
              <section key={t}><Titulo>{TIPO_MACRO[t]}</Titulo>
                <Lista tabela="ph_macroprocessos" campoAtivo="ativo" extra={{ tipo: t }} itens={hub.macros.filter((m) => m.tipo === t)} uso={(id) => hub.processos.filter((p) => p.macroprocesso_id === id).length} rodar={rodar} /></section>
            ))}
            <p className="text-xs text-muted-foreground">Mudar a sigla vale para os próximos códigos; os processos que já existem mantêm o deles.</p>
          </>
        )}
      </Pagina>
    </TelaHub>
  );
}
function Lista({ tabela, campoAtivo, itens, extra = {}, comSigla, uso, rodar }: { tabela: string; campoAtivo: string; itens: Item[]; extra?: object; comSigla?: boolean; uso: (id: string) => number; rodar: (a: () => PromiseLike<{ error: any }>) => Promise<boolean> }) {
  const [nome, setNome] = useState(""), [sigla, setSigla] = useState("");
  const l = [...itens].sort((a, b) => a.ordem - b.ordem);
  const mudar = (id: string, parte: object) => rodar(() => db.from(tabela).update(parte).eq("id", id));
  const mover = async (i: number, d: number) => { const a = l[i], b = l[i + d]; if (a && b) { await rodar(() => db.from(tabela).update({ ordem: b.ordem === a.ordem ? b.ordem + d : b.ordem }).eq("id", a.id)); await mudar(b.id, { ordem: a.ordem }); } };
  return (
    <div className="mt-2 max-w-2xl">
      {l.map((x, i) => (
        <div key={x.id} className={cn("flex items-center gap-3 border-b border-border/60 py-1.5", !x.ativo && "opacity-60")}>
          <Input key={x.nome} defaultValue={x.nome} aria-label="Nome" className="h-8 flex-1 text-[13px] border-transparent bg-transparent hover:border-input px-1" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== x.nome) mudar(x.id, { nome: v }); else e.target.value = x.nome; }} />
          {comSigla && <Input key={x.sigla} defaultValue={x.sigla} aria-label={`Sigla de ${x.nome}`} maxLength={5} className="h-8 w-20 text-[13px] uppercase border-transparent bg-transparent hover:border-input px-1" onBlur={(e) => { const v = e.target.value.trim().toUpperCase(); if (v && v !== x.sigla) mudar(x.id, { sigla: v }); }} />}
          <span className="w-24 text-xs text-muted-foreground text-right">{uso(x.id) ? `${uso(x.id)} ${uso(x.id) === 1 ? "processo" : "processos"}` : ""}</span>
          <button aria-label={`Subir ${x.nome}`} disabled={!i} onClick={() => mover(i, -1)} className="text-muted-foreground hover:text-foreground disabled:opacity-30"><ArrowUp className="w-3.5 h-3.5" /></button>
          <button aria-label={`Descer ${x.nome}`} disabled={i === l.length - 1} onClick={() => mover(i, 1)} className="text-muted-foreground hover:text-foreground disabled:opacity-30"><ArrowDown className="w-3.5 h-3.5" /></button>
          <button onClick={() => mudar(x.id, { [campoAtivo]: !x.ativo })} className="w-16 text-right text-xs text-muted-foreground hover:text-foreground">{x.ativo ? "Desativar" : "Reativar"}</button>
        </div>
      ))}
      <form className="flex items-center gap-3 pt-2" onSubmit={async (e) => { e.preventDefault(); if (await rodar(() => db.from(tabela).insert({ ...extra, nome: nome.trim(), ordem: Math.max(0, ...l.map((x) => x.ordem)) + 1, ...(comSigla ? { sigla: sigla.trim().toUpperCase() } : {}) }))) { setNome(""); setSigla(""); } }}>
        <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder={comSigla ? "Nova área" : "Novo macroprocesso"} aria-label="Nome do novo item" className="h-8 flex-1 text-[13px]" />
        {comSigla && <Input value={sigla} onChange={(e) => setSigla(e.target.value)} placeholder="Sigla" aria-label="Sigla da nova área" maxLength={5} className="h-8 w-20 text-[13px] uppercase" />}
        <button type="submit" disabled={!nome.trim() || (comSigla && sigla.trim().length < 2)} className="inline-flex items-center gap-1.5 h-8 text-[13px] font-medium text-foreground hover:text-primary disabled:text-muted-foreground"><Plus className="w-3.5 h-3.5" />Incluir</button>
      </form>
    </div>
  );
}
