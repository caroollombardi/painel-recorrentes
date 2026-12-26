import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, Copy, FileDown, Plus } from "lucide-react";
import { Abas, Acao, Aviso, Pagina } from "@/components/minimal";
import { dataBR, Migalhas, NumerosDoProcesso, TelaHub } from "@/components/processos/comum";
import { ItemDecisao, Pergunta } from "@/components/processos/Decisoes";
import { useToast } from "@/hooks/use-toast";
import type { DashboardData } from "@/lib/data-parser";
import { mensagem, useHub, usePermissoes } from "@/lib/processos/dados";
import { useMedidas } from "@/lib/processos/medidas";
import { emTexto, porProcesso, porQuem, reais } from "@/lib/processos/situacao";

const FEITAS = "decididas";

/** O que ainda segura os processos, com quem decide. Cada resposta fica registrada com nome e data. */
export default function Decisoes({ mensais }: { mensais: DashboardData | null }) {
  const hub = useHub();
  const { edita, veTudo } = usePermissoes();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const [nova, setNova] = useState(false), [copiado, setCopiado] = useState(false), [gerando, setGerando] = useState(false);
  const { medidas } = useMedidas(mensais, veTudo); // quem decide vê também como o processo está indo
  const processos = useMemo(() => reais(hub.processos), [hub.processos]);
  const todas = useMemo(() => hub.decisoes.filter((d) => processos.some((p) => p.id === d.processo_id)), [hub.decisoes, processos]);
  const abertas = todas.filter((d) => d.status === "aberta"), feitas = todas.filter((d) => d.status !== "aberta");
  const quens = porQuem(todas), filtro = params.get("quem") ?? "";
  const vendo = filtro === FEITAS ? [...feitas].sort((a, b) => (b.respondido_em ?? "").localeCompare(a.respondido_em ?? "")) : abertas.filter((d) => !filtro || d.quem === filtro);
  const grupos = porProcesso(vendo, processos);

  const copiar = async () => {
    try { await navigator.clipboard.writeText(emTexto(grupos, dataBR)); setCopiado(true); setTimeout(() => setCopiado(false), 2500); }
    catch { toast({ title: "Não foi possível copiar", description: "Use o PDF.", variant: "destructive" }); }
  };
  const pdf = async () => {
    setGerando(true);
    try { await (await import("@/lib/processos/pdf")).pdfDecisoes(grupos, filtro); }
    catch (e) { toast({ title: "Não foi possível gerar o PDF", description: mensagem(e), variant: "destructive" }); } finally { setGerando(false); }
  };

  return (
    <TelaHub hub={hub}>
      <Pagina titulo="Decisões" caminho={<Migalhas itens={[["Processos", "/processos"], ["Decisões"]]} />}
        apoio={!veTudo || !hub.temDecisoes ? undefined : abertas.length ? `${abertas.length === 1 ? "1 pergunta ainda segura" : `${abertas.length} perguntas ainda seguram`} ${new Set(abertas.map((d) => d.processo_id)).size === 1 ? "1 processo" : `${new Set(abertas.map((d) => d.processo_id)).size} processos`}` : "Nenhuma pergunta em aberto"}
        acoes={veTudo && hub.temDecisoes && <>
          {grupos.length > 0 && filtro !== FEITAS && <><Acao icone={copiado ? Check : Copy} onClick={copiar}>{copiado ? "Copiado" : "Copiar"}</Acao><Acao icone={FileDown} disabled={gerando} onClick={pdf}>{gerando ? "Gerando" : "PDF"}</Acao></>}
          {edita && <Acao icone={Plus} onClick={() => setNova(true)}>Nova pergunta</Acao>}
        </>}>
        {!veTudo ? <Aviso>Seu perfil não acompanha as decisões dos processos.</Aviso>
          : !hub.temDecisoes ? <Aviso>As decisões ainda não existem no banco. Rode o arquivo delas no SQL Editor do Supabase e recarregue esta página.</Aviso>
          : <>
            <Abas rotulo="Quem decide" valor={filtro} onChange={(q) => setParams(q ? { quem: q } : {}, { replace: true })}
              opcoes={[["", "Todas", abertas.length], ...quens.map((q) => [q.quem, q.quem, q.n] as const), ...(feitas.length || filtro === FEITAS ? [[FEITAS, "Decididas", feitas.length] as const] : [])]} />
            {!grupos.length && <p role="status" className="text-sm text-muted-foreground py-6">{filtro === FEITAS ? "Nenhuma decisão registrada ainda." : "Nada esperando decisão aqui."}</p>}
            {grupos.map(({ p, itens }) => (
              <section key={p.id} aria-label={p.nome}>
                <h2 className="text-sm font-display font-semibold text-foreground"><Link to={`/processos/${p.id}`} className="hover:underline underline-offset-4 decoration-primary">{p.nome}</Link> <span className="font-normal text-xs text-muted-foreground tabular-nums whitespace-nowrap ml-1.5">{p.codigo}</span></h2>
                <div className="mt-1"><NumerosDoProcesso id={p.id} medidas={medidas} /></div>
                <ul>{itens.map((d) => <ItemDecisao key={d.id} d={d} hub={hub} comQuem={!filtro || filtro === FEITAS} />)}</ul>
              </section>
            ))}
          </>}
      </Pagina>
      {nova && <Pergunta hub={hub} quem={filtro === FEITAS ? "" : filtro} aoFechar={() => setNova(false)} />}
    </TelaHub>
  );
}
