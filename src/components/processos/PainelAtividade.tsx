import { useState } from "react";
import { Check, Copy, Plus, Trash2, X } from "lucide-react";
import { Link } from "react-router-dom";
import { Acao, Escolha, Externo } from "@/components/minimal";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { docValido, modeloEmHtml, partesDoModelo } from "@/lib/processos/fluxo";
import { FORMA, TIPO_DOC, type Atividade, type CampoTexto, type Fluxo } from "@/lib/processos/tipos";

const GRUPOS: { titulo: string; campos: [CampoTexto, string, ("linha" | "texto")?][] }[] = [
  { titulo: "Entradas, saídas e prazo", campos: [["entradas", "Entradas"], ["saidas", "Saídas"], ["sla", "Prazo (SLA)", "linha"]] },
  { titulo: "Qualidade e regras", campos: [["criterios", "Critérios de qualidade"], ["regras", "Regras de negócio"], ["excecoes", "Exceções"]] },
  { titulo: "Riscos e controles", campos: [["riscos", "Riscos"], ["controles", "Controles"]] },
  { titulo: "Sistemas, indicadores e automação", campos: [["sistemas", "Sistemas utilizados", "linha"], ["indicadores", "Indicadores relacionados"], ["automacao", "Oportunidade de automação"]] },
];
// Consulta de vez em quando: ficam recolhidos para o passo caber na tela
const DE_APOIO: CampoTexto[] = ["entradas", "saidas", "controles", "sistemas", "indicadores"];
export interface ProcessoRef { id: string; codigo: string; nome: string }

function Texto({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  if (!valor?.trim()) return null;
  return <div><dt className="text-xs text-muted-foreground">{rotulo}</dt><dd className="text-[13px] text-foreground whitespace-pre-line mt-0.5">{valor}</dd></div>;
}

async function copiar(texto: string) {
  try { await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([texto], { type: "text/plain" }), "text/html": new Blob([modeloEmHtml(texto)], { type: "text/html" }) })]); }
  catch { await navigator.clipboard.writeText(texto); }
}
/** Texto pronto do escritório. Fica recolhido para não pesar a leitura. */
function Modelo({ valor }: { valor: string | null | undefined }) {
  const [aviso, setAviso] = useState<{ i: number; ok: boolean } | null>(null);
  const partes = partesDoModelo(valor);
  if (!partes.length) return null;
  const aoCopiar = async (i: number) => { try { await copiar(partes[i].texto); setAviso({ i, ok: true }); } catch { setAviso({ i, ok: false }); } setTimeout(() => setAviso(null), 2500); };
  return (
    <details className="group/modelo">
      <summary className="cursor-pointer text-[13px] font-medium text-foreground hover:text-primary w-fit">Modelo para copiar</summary>
      <div className="mt-2 border-l-2 border-primary pl-3 space-y-4">
        {partes.map((x, i) => (
          <div key={i}>
            <div className="flex items-center justify-between gap-3"><span className="text-xs text-muted-foreground">{x.titulo}</span>
              <Acao icone={aviso?.i === i && aviso.ok ? Check : Copy} onClick={() => aoCopiar(i)}>{aviso?.i !== i ? "Copiar" : aviso.ok ? "Copiado" : "Não copiou"}</Acao></div>
            <p className="text-[13px] text-foreground whitespace-pre-line break-words">{x.texto}</p>
          </div>
        ))}
      </div>
    </details>
  );
}

/** Leitura: só aparece o que foi preenchido. */
export function LerAtividade({ a, fluxo, processos }: { a: Atividade; fluxo: Fluxo; processos: ProcessoRef[] }) {
  const ref = processos.find((p) => p.id === a.processo_ref);
  const campos = GRUPOS.flatMap((g) => g.campos).filter(([c]) => c !== "sla");
  const apoio = campos.filter(([c]) => DE_APOIO.includes(c) && a[c]?.trim());
  const vazio = !a.descricao && !a.instrucoes && !a.modelo && !a.checklist.length && !a.documentos.length && !ref && GRUPOS.every((g) => g.campos.every(([c]) => !a[c]));
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-muted-foreground">
        {[...new Set([fluxo.raias.find((r) => r.id === a.raia_id)?.nome, a.cargo, a.aprovador && `aprova: ${a.aprovador}`, a.sla && `prazo: ${a.sla}`, a.execucao === "automatizada" && "automatizada"])].filter(Boolean).join(" · ")}
      </p>
      {vazio && <p className="text-[13px] text-muted-foreground">Ainda sem instruções.</p>}
      <dl className="space-y-4">
        <Texto rotulo="Descrição" valor={a.descricao} />
        <Texto rotulo="Como fazer" valor={a.instrucoes} />
        {a.modelo?.trim() && <div><dt className="sr-only">Modelo</dt><dd><Modelo valor={a.modelo} /></dd></div>}
        {a.checklist.length > 0 && <div><dt className="text-xs text-muted-foreground">Conferir</dt><dd><ul className="mt-1 space-y-1">{a.checklist.map((t, i) => <li key={i} className="flex gap-2 text-[13px]"><span aria-hidden className="mt-[3px] w-3 h-3 border border-foreground/40 rounded-[2px] shrink-0" />{t}</li>)}</ul></dd></div>}
        {a.documentos.length > 0 && <div><dt className="text-xs text-muted-foreground">Documentos</dt><dd><ul className="mt-1 space-y-1">{a.documentos.map((d, i) => <li key={i} className="text-[13px]"><Externo href={d.url}>{d.titulo}</Externo> <span className="text-xs text-muted-foreground">{TIPO_DOC[d.tipo]}</span></li>)}</ul></dd></div>}
        {ref && <div><dt className="text-xs text-muted-foreground">Processo ligado</dt><dd className="text-[13px]"><Link to={`/processos/${ref.id}`} className="text-foreground hover:underline underline-offset-4">{ref.codigo} {ref.nome}</Link></dd></div>}
        {campos.filter(([c]) => !DE_APOIO.includes(c)).map(([c, r]) => <Texto key={c} rotulo={r} valor={a[c]} />)}
      </dl>
      {apoio.length > 0 && (
        <details>
          <summary className="cursor-pointer text-[13px] text-muted-foreground hover:text-foreground w-fit">Mais detalhes</summary>
          <dl className="space-y-4 mt-3">{apoio.map(([c, r]) => <Texto key={c} rotulo={r} valor={a[c]} />)}</dl>
        </details>
      )}
    </div>
  );
}

const CAMPO = "text-[13px] bg-transparent";
export function EditarAtividade({ a, fluxo, processos, mudar, trocarRaia, apagar }: {
  a: Atividade; fluxo: Fluxo; processos: ProcessoRef[]; mudar: (parte: Partial<Atividade>, campo: string) => void; trocarRaia: (raia: string) => void; apagar: () => void;
}) {
  const campo = (c: CampoTexto | "nome", rotulo: string, tipo: "linha" | "texto" = "texto", linhas = 2) => (
    <label key={c} className="block space-y-1">
      <span className="text-xs text-muted-foreground">{rotulo}</span>
      {tipo === "linha" ? <Input value={a[c] ?? ""} onChange={(e) => mudar({ [c]: e.target.value }, c)} className={`h-8 ${CAMPO}`} />
        : <Textarea value={a[c] ?? ""} rows={linhas} onChange={(e) => mudar({ [c]: e.target.value }, c)} className={`min-h-0 ${CAMPO}`} />}
    </label>
  );
  if (a.tipo === "anotacao") return <div className="space-y-4">{campo("nome", "Texto da anotação", "texto", 5)}<Acao icone={Trash2} onClick={apagar}>Apagar</Acao></div>;
  const trabalho = a.tipo === "atividade" || a.tipo === "subprocesso" || a.tipo === "espera";
  return (
    <div className="space-y-4">
      {campo("nome", a.tipo === "decisao" ? "Pergunta da decisão" : `Nome (${FORMA[a.tipo].toLowerCase()})`)}
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">Quem responde (raia)
        <Escolha rotulo="Raia" semVazio valor={a.raia_id} onChange={trocarRaia} opcoes={fluxo.raias.map((r) => [r.id, r.nome || "Sem nome"])} />
      </div>
      {trabalho && (
        <>
          <div className="grid grid-cols-2 gap-3">{campo("cargo", "Cargo", "linha")}{campo("aprovador", "Quem aprova", "linha")}</div>
          {campo("descricao", "Descrição")}
          {campo("instrucoes", "Como fazer", "texto", 5)}
          {campo("modelo", "Modelo para copiar", "texto", 5)}
          {a.modelo?.trim() && <p className="text-xs text-muted-foreground !mt-1">Para separar assunto e texto, use uma linha com ---. Comece cada parte com o título e dois-pontos.</p>}
          <Lista titulo="Conferir (checklist)" adicionar="Item" itens={a.checklist} novo={() => mudar({ checklist: [...a.checklist, ""] }, "chk+")}>
            {a.checklist.map((t, i) => (
              <Linha key={i} remover={() => mudar({ checklist: a.checklist.filter((_, j) => j !== i) }, "chk-")}>
                <Input value={t} autoFocus={!t} onChange={(e) => mudar({ checklist: a.checklist.map((x, j) => (j === i ? e.target.value : x)) }, `chk${i}`)} aria-label={`Item ${i + 1}`} className={`h-8 ${CAMPO}`} />
              </Linha>
            ))}
          </Lista>
          <Lista titulo="Documentos e links" adicionar="Link" itens={a.documentos} novo={() => mudar({ documentos: [...a.documentos, { tipo: "documento", titulo: "", url: "" }] }, "doc+")}>
            {a.documentos.map((d, i) => {
              const trocar = (parte: object) => mudar({ documentos: a.documentos.map((x, j) => (j === i ? { ...x, ...parte } : x)) }, `doc${i}`);
              return (
                <Linha key={i} remover={() => mudar({ documentos: a.documentos.filter((_, j) => j !== i) }, "doc-")}>
                  <div className="flex-1 space-y-1 pb-2">
                    <div className="flex gap-2 items-center"><Input value={d.titulo} placeholder="Título" aria-label="Título" onChange={(e) => trocar({ titulo: e.target.value })} className={`h-8 ${CAMPO}`} />
                      <Escolha rotulo="Tipo" semVazio valor={d.tipo} onChange={(v) => trocar({ tipo: v })} opcoes={Object.entries(TIPO_DOC) as [string, string][]} /></div>
                    <Input value={d.url} placeholder="https://" aria-label="Link" onChange={(e) => trocar({ url: e.target.value })} className={`h-8 ${CAMPO}`} />
                    {(d.titulo || d.url) && !docValido(d) && <p className="text-xs text-destructive dark:text-red-400">Precisa de título e de um link que comece com https://. Até lá, não é gravado.</p>}
                  </div>
                </Linha>
              );
            })}
          </Lista>
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">Processo ligado
            <Escolha rotulo="Processo" valor={a.processo_ref ?? ""} vazio="Nenhum" onChange={(v) => mudar({ processo_ref: v || null }, "ref")} opcoes={processos.map((p) => [p.id, `${p.codigo} ${p.nome}`])} />
          </div>
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">Execução
            <Escolha rotulo="Execução" semVazio valor={a.execucao} onChange={(v) => mudar({ execucao: v as Atividade["execucao"] }, "exec")} opcoes={[["manual", "Manual"], ["automatizada", "Automatizada"]]} />
          </div>
          {GRUPOS.map((g) => (
            <details key={g.titulo} open={g.campos.some(([c]) => a[c]) || undefined}>
              <summary className="cursor-pointer text-[13px] text-foreground py-1">{g.titulo}</summary>
              <div className="space-y-3 pt-2 pb-1">{g.campos.map(([c, r, t]) => campo(c, r, t))}</div>
            </details>
          ))}
        </>
      )}
      <Acao icone={Trash2} onClick={apagar}>Apagar</Acao>
    </div>
  );
}
function Lista({ titulo, adicionar, itens, novo, children }: { titulo: string; adicionar: string; itens: unknown[]; novo: () => void; children: React.ReactNode }) {
  return <div><div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">{titulo}</span><Acao icone={Plus} onClick={novo}>{adicionar}</Acao></div>{itens.length > 0 && <div className="space-y-1.5">{children}</div>}</div>;
}
function Linha({ remover, children }: { remover: () => void; children: React.ReactNode }) {
  return <div className="flex items-start gap-1">{children}<button type="button" onClick={remover} aria-label="Remover" className="w-7 h-8 flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0"><X className="w-3.5 h-3.5" /></button></div>;
}
