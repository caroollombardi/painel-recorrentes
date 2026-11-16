import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { PopAnexo } from "@/components/indicadores/PopAnexo";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

// Indicadores da área de Societário. Os números vêm de vw_societario_projetos e
// societario_documentos (Supabase), alimentadas por /api/sync-societario a partir do Asana.
// Visão anual: o número grande é o do ano; as barras mostram a evolução mês a mês.

const META_KICKOFF = 5;       // dias úteis da abertura do projeto ao kickoff
const META_CRONOGRAMA = 2;    // dias úteis do kickoff ao cronograma macro
const LIMITE_PARADO = 10;     // dias úteis sem movimentação
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

interface Projeto {
  projeto_gid: string;
  projeto_nome: string | null;
  url: string | null;
  aberto_em: string;
  kickoff_em: string | null;
  cronograma_em: string | null;
  primeira_entrega_em: string | null;
  ultima_entrega_em: string | null;
  entregas: number;
  assinatura_em: string | null;
  encerrado_em: string | null;
  encerrado: boolean;
  pausado: boolean;
  ultima_movimentacao_em: string | null;
  fups: number;
  ultimo_fup_em: string | null;
  du_abertura_kickoff: number | null;
  du_kickoff_cronograma: number | null;
  du_kickoff_primeira_entrega: number | null;
  dc_kickoff_encerramento: number | null;
  du_sem_movimentacao: number | null;
}

interface Documento {
  id: string;
  projeto_nome: string | null;
  documento: string;
  produzido_em: string;
  esqueleto_validado: boolean;
  exigido: boolean;
  url: string | null;
}

const fmtData = (iso?: string | null) => (iso ? iso.split("-").reverse().slice(0, 2).join("/") : "—");
const dias = (v?: number | null) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
const pct = (v?: number | null) => (v == null ? "—" : `${Math.round(v)}%`);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const media = (xs: (number | null | undefined)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const anoDe = (iso?: string | null) => (iso ? Number(iso.slice(0, 4)) : null);
const mesDe = (iso?: string | null) => (iso ? Number(iso.slice(5, 7)) - 1 : -1);
const nome = (p: { projeto_nome: string | null }) => p.projeto_nome ?? "Projeto sem nome";

function Barras({ valores, fmt, max, mesAtual }: {
  valores: (number | null)[]; fmt: (v: number) => string; max?: number; mesAtual: number;
}) {
  const teto = max ?? Math.max(1, ...valores.map((v) => v ?? 0));
  return (
    <div className="flex items-end gap-1 h-20 mt-4" aria-hidden>
      {valores.map((v, i) => (
        <div key={i} className="flex-1 h-full flex flex-col justify-end items-center gap-1">
          <span className="text-[9px] tabular-nums text-muted-foreground">{v == null ? "" : fmt(v)}</span>
          <div
            className={cn("w-full rounded-t-sm", i === mesAtual ? "bg-primary" : "bg-muted")}
            style={{ height: `${v == null ? 0 : Math.max(4, (v / teto) * 100)}%` }}
          />
          <span className="text-[9px] text-muted-foreground">{MESES[i].slice(0, 1).toUpperCase()}</span>
        </div>
      ))}
    </div>
  );
}

function Indicador({ codigo, nome, valor, detalhe, nota, alerta, children }: {
  codigo: string; nome: string; valor: string; detalhe: string; nota?: string | null; alerta?: boolean; children?: React.ReactNode;
}) {
  return (
    <section className="bg-card p-5 flex flex-col">
      <div className="flex items-baseline gap-2">
        <span className="text-[11px] font-semibold text-primary">{codigo}</span>
        <h3 className="text-sm font-medium text-foreground">{nome}</h3>
      </div>
      <p className={cn("text-[34px] font-display font-semibold tabular-nums leading-none tracking-tight mt-3", alerta && "text-destructive")}>
        {valor}
      </p>
      <p className="text-[13px] text-muted-foreground mt-1.5">{detalhe}</p>
      {children}
      {nota && <p className="text-xs text-muted-foreground mt-3 leading-relaxed">{nota}</p>}
    </section>
  );
}

function Lista<T>({ titulo, vazio, itens, rotulo, url, detalhe, chave }: {
  titulo: string; vazio: string; itens: T[]; rotulo: (d: T) => string; url: (d: T) => string | null;
  detalhe: (d: T) => string; chave: (d: T) => string;
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium text-foreground">{titulo}</h3>
      {itens.length === 0 ? (
        <p className="text-sm text-muted-foreground">{vazio}</p>
      ) : (
        <ul className="border-t border-border">
          {itens.map((d) => (
            <li key={chave(d)} className="py-2.5 border-b border-border">
              {url(d) ? (
                <a href={url(d)!} target="_blank" rel="noreferrer"
                  className="text-sm text-foreground hover:underline inline-flex items-center gap-1">
                  {rotulo(d)}<ExternalLink className="w-3 h-3 text-muted-foreground" />
                </a>
              ) : <span className="text-sm text-foreground">{rotulo(d)}</span>}
              <p className="text-xs text-muted-foreground mt-0.5">{detalhe(d)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function IndicadoresSocietario({ versao = 0 }: { versao?: number }) {
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear());
  const [projetos, setProjetos] = useState<Projeto[]>([]);
  const [documentos, setDocumentos] = useState<Documento[]>([]);
  const [estado, setEstado] = useState<"carregando" | "ok" | string>("carregando");
  const [verTodos, setVerTodos] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      setEstado("carregando");
      const db = supabase as any; // tabelas novas ainda não estão nos tipos gerados
      const [p, d] = await Promise.all([
        db.from("vw_societario_projetos").select("*"),
        db.from("societario_documentos").select("id,projeto_nome,documento,produzido_em,esqueleto_validado,exigido,url"),
      ]);
      if (!vivo) return;
      const erro = p.error || d.error;
      if (erro) { setEstado(`erro: ${erro.message}`); return; }
      setProjetos(p.data ?? []);
      setDocumentos(d.data ?? []);
      setEstado("ok");
    })();
    return () => { vivo = false; };
  }, [versao]);

  const anos = useMemo(() => {
    const s = new Set<number>([hoje.getFullYear()]);
    for (const p of projetos) [p.kickoff_em, p.primeira_entrega_em, p.encerrado_em].forEach((d) => { const a = anoDe(d); if (a) s.add(a); });
    return [...s].sort((a, b) => b - a);
  }, [projetos]);

  const mesAtual = ano === hoje.getFullYear() ? hoje.getMonth() : -1;

  // Agrupa um indicador por mês dentro do ano escolhido
  const porMes = <T,>(itens: T[], data: (x: T) => string | null, valor: (xs: T[]) => number | null) =>
    Array.from({ length: 12 }, (_, m) => {
      const doMes = itens.filter((x) => anoDe(data(x)) === ano && mesDe(data(x)) === m);
      return doMes.length ? valor(doMes) : null;
    });

  const c = useMemo(() => {
    const comKickoff = projetos.filter((p) => anoDe(p.kickoff_em) === ano);
    const comEntrega = projetos.filter((p) => anoDe(p.primeira_entrega_em) === ano && p.du_kickoff_primeira_entrega != null);
    const encerrados = projetos.filter((p) => anoDe(p.encerrado_em) === ano && p.dc_kickoff_encerramento != null);
    const docs = documentos.filter((d) => d.exigido && anoDe(d.produzido_em) === ano);
    const comCronograma = comKickoff.filter((p) => p.du_kickoff_cronograma != null);
    const parados = projetos
      .filter((p) => !p.encerrado && p.kickoff_em && (p.du_sem_movimentacao ?? 0) > LIMITE_PARADO)
      .sort((a, b) => (b.du_sem_movimentacao ?? 0) - (a.du_sem_movimentacao ?? 0));
    const pctEsq = (xs: Documento[]) => (xs.length ? (100 * xs.filter((d) => d.esqueleto_validado).length) / xs.length : null);
    return {
      comKickoff, comEntrega, encerrados, docs, comCronograma,
      parados: parados.filter((p) => !p.pausado),
      pausados: parados.filter((p) => p.pausado),
      s1: media(comKickoff.map((p) => p.du_abertura_kickoff)),
      s1Meta: comKickoff.filter((p) => (p.du_abertura_kickoff ?? 99) <= META_KICKOFF).length,
      s1Mes: porMes(comKickoff, (p) => p.kickoff_em, (xs) => media(xs.map((p) => p.du_abertura_kickoff))),
      s2: media(comCronograma.map((p) => p.du_kickoff_cronograma)),
      s2Meta: comCronograma.filter((p) => (p.du_kickoff_cronograma ?? 99) <= META_CRONOGRAMA).length,
      s2Mes: porMes(comCronograma, (p) => p.kickoff_em, (xs) => media(xs.map((p) => p.du_kickoff_cronograma))),
      s3: media(comEntrega.map((p) => p.du_kickoff_primeira_entrega)),
      s3Mes: porMes(comEntrega, (p) => p.primeira_entrega_em, (xs) => media(xs.map((p) => p.du_kickoff_primeira_entrega))),
      s4: pctEsq(docs),
      s4Mes: porMes(docs, (d) => d.produzido_em, pctEsq),
      s5: media(encerrados.map((p) => p.dc_kickoff_encerramento)),
      s5Mes: porMes(encerrados, (p) => p.encerrado_em, (xs) => media(xs.map((p) => p.dc_kickoff_encerramento))),
      semEsqueleto: docs.filter((d) => !d.esqueleto_validado).sort((a, b) => b.produzido_em.localeCompare(a.produzido_em)),
    };
  }, [projetos, documentos, ano]);

  const doAno = projetos
    .filter((p) => anoDe(p.kickoff_em) === ano || (!p.encerrado && p.kickoff_em && anoDe(p.kickoff_em)! < ano))
    .sort((a, b) => (b.kickoff_em ?? "").localeCompare(a.kickoff_em ?? ""));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-semibold text-foreground">Societário</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Fluxo de cliente novo: do kickoff ao encerramento. Marcos lidos do nome das tarefas no Asana.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PopAnexo area="societario" titulo="Fluxo de Societário" />
          <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
            <SelectTrigger className="w-[100px]" aria-label="Ano"><SelectValue /></SelectTrigger>
            <SelectContent>
              {anos.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {estado === "carregando" && <p className="text-sm text-muted-foreground">Carregando indicadores…</p>}
      {estado.startsWith("erro") && (
        <p className="text-sm text-destructive">
          Não foi possível ler os indicadores ({estado.slice(6)}). Confira se o SQL 03_indicadores_societario.sql foi aplicado no Supabase.
        </p>
      )}

      {estado === "ok" && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-px bg-border border border-border rounded-lg overflow-hidden">
            <Indicador codigo="S1" nome="Abertura → kickoff" valor={c.s1 == null ? "—" : `${dias(c.s1)} d`}
              detalhe={c.comKickoff.length
                ? `dias úteis em média · ${c.s1Meta} de ${plural(c.comKickoff.length, "projeto", "projetos")} dentro da meta de ${META_KICKOFF}`
                : "Nenhum kickoff no ano"}
              nota="Da abertura do projeto no Asana (assinatura do contrato) até a reunião de kickoff.">
              <Barras valores={c.s1Mes} fmt={dias} mesAtual={mesAtual} />
            </Indicador>

            <Indicador codigo="S2" nome="Kickoff → cronograma macro" valor={c.s2 == null ? "—" : `${dias(c.s2)} d`}
              detalhe={c.comCronograma.length
                ? `dias úteis em média · ${c.s2Meta} de ${c.comCronograma.length} dentro da meta de ${META_CRONOGRAMA}`
                : "Nenhum cronograma registrado no ano"}
              nota={c.comKickoff.length > c.comCronograma.length
                ? `${plural(c.comKickoff.length - c.comCronograma.length, "projeto com kickoff no ano não tem", "projetos com kickoff no ano não têm")} tarefa de cronograma no Asana.`
                : null}>
              <Barras valores={c.s2Mes} fmt={dias} mesAtual={mesAtual} />
            </Indicador>

            <Indicador codigo="S3" nome="Kickoff → 1ª entrega" valor={c.s3 == null ? "—" : `${dias(c.s3)} d`}
              detalhe={c.comEntrega.length
                ? `dias úteis em média · ${plural(c.comEntrega.length, "projeto", "projetos")} com 1ª minuta entregue no ano`
                : "Nenhuma primeira entrega no ano"}>
              <Barras valores={c.s3Mes} fmt={dias} mesAtual={mesAtual} />
            </Indicador>

            <Indicador codigo="S4" nome="Minutas com esqueleto validado" valor={pct(c.s4)}
              detalhe={c.docs.length
                ? `${c.docs.length - c.semEsqueleto.length} de ${plural(c.docs.length, "documento", "documentos")} produzidos no ano`
                : "Nenhum documento produzido no ano"}
              nota="Contrato social, alteração contratual, acordo de sócios, CCVQ, opção de compra/vesting e mútuo. Documentos anteriores a 15/07/2026 ficam fora.">
              <Barras valores={c.s4Mes} fmt={pct} max={100} mesAtual={mesAtual} />
            </Indicador>

            <Indicador codigo="S5" nome="Kickoff → encerramento" valor={c.s5 == null ? "—" : `${dias(c.s5)} d`}
              detalhe={c.encerrados.length
                ? `dias corridos em média · ${plural(c.encerrados.length, "projeto encerrado", "projetos encerrados")} no ano`
                : "Nenhum projeto encerrado no ano"}
              nota="Encerramento = tarefa de fechamento concluída ou projeto concluído no Asana.">
              <Barras valores={c.s5Mes} fmt={dias} mesAtual={mesAtual} />
            </Indicador>

            <Indicador codigo="S6" nome="Projetos parados hoje" valor={String(c.parados.length)} alerta={c.parados.length > 0}
              detalhe={`em andamento, sem tarefa concluída há mais de ${LIMITE_PARADO} dias úteis`}
              nota={c.pausados.length
                ? `${plural(c.pausados.length, "projeto marcado", "projetos marcados")} como "em espera" no Asana não entra${c.pausados.length === 1 ? "" : "m"} na conta.`
                : "Projeto pausado pelo cliente: marque o status \"Em espera\" no Asana para separá-lo."} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Lista<Projeto>
              titulo="Projetos parados há mais de 10 dias úteis"
              vazio="Nenhum projeto parado."
              itens={[...c.parados, ...c.pausados]}
              chave={(p) => p.projeto_gid}
              rotulo={nome}
              url={(p) => p.url}
              detalhe={(p) => [
                p.pausado ? "em espera" : `${p.du_sem_movimentacao} dias úteis sem movimentação`,
                `última tarefa concluída em ${fmtData(p.ultima_movimentacao_em)}`,
                p.fups ? `${plural(p.fups, "FUP", "FUPs")}, último em ${fmtData(p.ultimo_fup_em)}` : "nenhum FUP",
              ].join(" · ")}
            />
            <Lista<Documento>
              titulo={`Minutas sem esqueleto validado em ${ano}`}
              vazio="Todas as minutas do ano tiveram esqueleto validado."
              itens={c.semEsqueleto}
              chave={(d) => d.id}
              rotulo={(d) => `${d.documento} · ${d.projeto_nome ?? ""}`}
              url={(d) => d.url}
              detalhe={(d) => `produzido em ${fmtData(d.produzido_em)}`}
            />
          </div>

          <section className="border border-border rounded-lg">
            <button type="button" onClick={() => setVerTodos((v) => !v)}
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-foreground">
              Marcos por projeto ({doAno.length})
              <ChevronDown className={cn("w-4 h-4 transition-transform", verTodos && "rotate-180")} />
            </button>
            {verTodos && (
              <div className="overflow-x-auto border-t border-border">
                <table className="w-full text-xs">
                  <thead className="text-muted-foreground">
                    <tr className="text-left">
                      {["Projeto", "Abertura", "Kickoff", "Cronograma", "1ª entrega", "Assinatura", "Encerramento", "Sem movimentação"].map((h) => (
                        <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {doAno.map((p) => (
                      <tr key={p.projeto_gid} className="border-t border-border">
                        <td className="px-3 py-2">
                          {p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="hover:underline">{nome(p)}</a> : nome(p)}
                        </td>
                        <td className="px-3 py-2 tabular-nums">{fmtData(p.aberto_em)}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtData(p.kickoff_em)}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtData(p.cronograma_em)}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtData(p.primeira_entrega_em)}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtData(p.assinatura_em)}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtData(p.encerrado_em)}</td>
                        <td className="px-3 py-2 tabular-nums">
                          {p.encerrado ? "—" : p.pausado ? "em espera" : `${p.du_sem_movimentacao ?? "—"} d úteis`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
