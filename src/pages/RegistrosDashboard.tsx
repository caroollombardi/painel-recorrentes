import { useEffect, useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, LabelList } from "recharts";
import { Abas, Aviso, BarrasLista, CEL, Como, DICA, EIXO, Escolha, Externo, LINHA, Numero, Tabela, Titulo, VERMELHO } from "@/components/minimal";
import { cn } from "@/lib/utils";
import { useRegistrosData, type Registro } from "@/hooks/use-registros-data";

// Baseline fixado no diagnóstico da Fundação de IA (registros iniciados de mai a out/2026)
const BASELINE_INICIO = "2026-05-01";
const BASELINE_FIM = "2026-11-01";
const META_REDUCAO = 0.3;

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function mediana(valores: number[]): number | null {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

function fmtHoras(min: number | null): string {
  if (min === null) return "-";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

function mesDe(iso: string): string {
  return iso.slice(0, 7);
}

function rotuloMes(ym: string): string {
  const [y, m] = ym.split("-");
  return `${MESES[Number(m) - 1]}/${y.slice(2)}`;
}

function concluidosComHora(regs: Registro[]): Registro[] {
  return regs.filter((r) => !r.aberto && r.minutos > 0);
}

type Serie = "horas" | "medianaHoras" | "comExigencia";
const asana = (caminho: string) => `https://app.asana.com/0/${caminho}`;

/** Aba "Registros na junta" de Indicadores. `aoLer` leva a hora da leitura para o topo da página. */
export default function RegistrosDashboard({ aoLer }: { aoLer: (quando: string | null) => void }) {
  const { data, isLoading, error } = useRegistrosData();
  useEffect(() => aoLer(data?.generatedAt ?? null), [data, aoLer]);
  const [serie, setSerie] = useState<Serie>("horas");
  const [periodo, setPeriodo] = useState<string>("6");
  const [documento, setDocumento] = useState<string>("todos");

  const documentos = useMemo(() => {
    if (!data) return [];
    const tipos = new Set(data.registros.map((r) => (r.documento.includes("ACS") ? "ACS" : r.documento)));
    return [...tipos].sort();
  }, [data]);

  const filtraDocumento = (r: Registro) =>
    documento === "todos" || (documento === "ACS" ? r.documento.includes("ACS") : r.documento === documento);

  const noPeriodo = useMemo(() => {
    if (!data) return [];
    const corte = new Date();
    corte.setMonth(corte.getMonth() - Number(periodo));
    return data.registros.filter((r) => new Date(r.inicio) >= corte && filtraDocumento(r));
  }, [data, periodo, documento]);

  const baseline = useMemo(() => {
    if (!data) return null;
    const base = data.registros.filter(
      (r) => r.inicio >= BASELINE_INICIO && r.inicio < BASELINE_FIM && filtraDocumento(r),
    );
    return mediana(concluidosComHora(base).map((r) => r.minutos));
  }, [data, documento]);
  const meta = baseline !== null ? baseline * (1 - META_REDUCAO) : null;

  const ind = useMemo(() => {
    const concluidos = noPeriodo.filter((r) => !r.aberto);
    const comHora = concluidosComHora(noPeriodo);
    const minutosTotais = noPeriodo.reduce((s, r) => s + r.minutos, 0);
    const comExigencia = concluidos.filter((r) => r.exigencias > 0).length;
    const tarefas = noPeriodo.reduce((s, r) => s + r.tarefas, 0);
    const semHora = noPeriodo.reduce((s, r) => s + r.tarefasSemHora, 0);
    return {
      total: noPeriodo.length,
      concluidos: concluidos.length,
      abertos: noPeriodo.length - concluidos.length,
      minutosTotais,
      minutosPorMes: minutosTotais / Number(periodo),
      medianaMin: mediana(comHora.map((r) => r.minutos)),
      medianaDias: mediana(concluidos.map((r) => r.diasCiclo)),
      pctExigencia: concluidos.length ? Math.round((comExigencia / concluidos.length) * 100) : 0,
      exigencias: noPeriodo.reduce((s, r) => s + r.exigencias, 0),
      maisDeUmProtocolo: noPeriodo.filter((r) => r.protocolos > 1).length,
      pctSemHora: tarefas ? Math.round((semHora / tarefas) * 100) : 0,
    };
  }, [noPeriodo, periodo]);

  const porMes = useMemo(() => {
    const mapa = new Map<string, { mes: string; horas: number; comExigencia: number; semExigencia: number; medianaMin: number[] }>();
    for (const r of noPeriodo) {
      const k = mesDe(r.inicio);
      if (!mapa.has(k)) mapa.set(k, { mes: k, horas: 0, comExigencia: 0, semExigencia: 0, medianaMin: [] });
      const m = mapa.get(k)!;
      m.horas += r.minutos / 60;
      if (r.exigencias > 0) m.comExigencia += 1;
      else m.semExigencia += 1;
      if (!r.aberto && r.minutos > 0) m.medianaMin.push(r.minutos);
    }
    return [...mapa.values()]
      .sort((a, b) => a.mes.localeCompare(b.mes))
      .map((m) => ({
        mes: rotuloMes(m.mes),
        horas: Math.round(m.horas * 10) / 10,
        comExigencia: m.comExigencia,
        medianaHoras: m.medianaMin.length ? Math.round(((mediana(m.medianaMin) ?? 0) / 60) * 10) / 10 : null,
      }));
  }, [noPeriodo]);

  const porResponsavel = useMemo(() => {
    const mapa: Record<string, { minutos: number; registros: number }> = {};
    for (const r of noPeriodo) {
      for (const [nome, min] of Object.entries(r.minutosPorResponsavel)) {
        if (!mapa[nome]) mapa[nome] = { minutos: 0, registros: 0 };
        mapa[nome].minutos += min;
        mapa[nome].registros += 1;
      }
    }
    return Object.entries(mapa)
      .map(([nome, v]) => ({ nome, ...v }))
      .filter((r) => r.minutos > 0)
      .sort((a, b) => b.minutos - a.minutos);
  }, [noPeriodo]);

  const filaAberta = useMemo(() => {
    if (!data) return [];
    return data.registros
      .filter((r) => r.aberto && filtraDocumento(r))
      .sort((a, b) => b.diasCiclo - a.diasCiclo);
  }, [data, documento]);

  const maisCustosos = useMemo(
    () => [...noPeriodo].sort((a, b) => b.minutos - a.minutos).slice(0, 10),
    [noPeriodo],
  );

  const horas = (m: number | null) => Math.round(((m ?? 0) / 60) * 10) / 10;
  const antigos = filaAberta.filter((r) => r.diasCiclo > 30).length;

  return (
    <div className="space-y-10">
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] text-muted-foreground">Atos registrados na Junta Comercial, do primeiro protocolo à conclusão</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Escolha rotulo="Período" semVazio valor={periodo} onChange={setPeriodo} opcoes={[["3", "Últimos 3 meses"], ["6", "Últimos 6 meses"], ["12", "Últimos 12 meses"]]} />
            <Escolha rotulo="Documento" valor={documento === "todos" ? "" : documento} onChange={(v) => setDocumento(v || "todos")} opcoes={documentos.map((d) => [d, d])} />
          </div>
        </div>
      )}
        {isLoading ? <p className="text-sm text-muted-foreground py-16 text-center">Carregando…</p>
          : error && !data ? <Aviso>{error}</Aviso>
          : !data ? null : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-8 gap-y-6">
              <Numero rotulo="Em aberto agora" valor={filaAberta.length} apoio={antigos ? `${antigos} há mais de 30 dias` : undefined} />
              <Numero rotulo="Registros no período" valor={ind.total} apoio={`${ind.concluidos} concluídos`} />
              <Numero rotulo="Horas por registro" valor={fmtHoras(ind.medianaMin)} ajuda="Mediana dos registros concluídos"
                apoio={meta !== null ? `meta ${fmtHoras(meta)}` : undefined} />
              <Numero rotulo="Com exigência" valor={`${ind.pctExigencia}%`} ajuda={`${ind.exigencias} tarefas de exigência. ${ind.maisDeUmProtocolo} registros com mais de um protocolo`} />
              <Numero rotulo="Dias até concluir" valor={ind.medianaDias ?? "-"} ajuda="Mediana, da primeira tarefa de registro à última concluída" />
            </div>

            <section>
              <Titulo>Em aberto <span className="font-normal text-muted-foreground">do mais antigo para o mais recente</span></Titulo>
              <div className="mt-2">
                {!filaAberta.length ? <p className="text-sm text-muted-foreground py-3">Nenhum registro em aberto.</p> : (
                  <Tabela rolar colunas={["Projeto", "Próxima tarefa", "Com quem", ">Horas", ">Exigências", ">Dias"]}>
                    {filaAberta.map((r) => (
                      <tr key={r.key} className={LINHA}>
                        <td className={CEL}><Externo href={asana(r.projectGid)}>{r.projectName}</Externo><span className="block text-xs text-muted-foreground">{r.documento}</span></td>
                        <td className={cn(CEL, "max-w-[280px]")}>{r.tarefasAbertas[0] && <Externo href={asana(`0/${r.tarefasAbertas[0].gid}`)}>{r.tarefasAbertas[0].name}</Externo>}</td>
                        <td className={cn(CEL, "text-muted-foreground")}>{r.responsaveis.join(", ") || "Sem responsável"}</td>
                        <td className={cn(CEL, "text-right tabular-nums text-muted-foreground whitespace-nowrap")}>{fmtHoras(r.minutos)}</td>
                        <td className={cn(CEL, "text-right tabular-nums text-muted-foreground")}>{r.exigencias || ""}</td>
                        <td className={cn(CEL, "text-right tabular-nums", r.diasCiclo > 30 ? VERMELHO : "text-muted-foreground")}>{r.diasCiclo}</td>
                      </tr>
                    ))}
                  </Tabela>
                )}
              </div>
            </section>

            <section>
              <Titulo>Mês a mês</Titulo>
              <div className="mt-4">
                <Abas<Serie> rotulo="Série do gráfico" valor={serie} onChange={setSerie}
                  opcoes={[["horas", "Horas"], ["medianaHoras", "Horas por registro"], ["comExigencia", "Com exigência"]]} />
              </div>
              <div className="h-[190px] mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={porMes} margin={{ left: 0, right: 8, top: 18 }}>
                    <XAxis dataKey="mes" {...EIXO} />
                    <YAxis hide />
                    <Tooltip cursor={{ fill: "hsl(var(--muted))" }} separator="" contentStyle={DICA}
                      formatter={(v: number) => [serie === "comExigencia" ? `${v} ${v === 1 ? "registro" : "registros"}` : `${v.toLocaleString("pt-BR")}h`, ""]} />
                    {serie === "medianaHoras" && meta !== null && (
                      <ReferenceLine y={horas(meta)} stroke="hsl(var(--muted-foreground))" strokeDasharray="3 3" label={{ value: `meta ${fmtHoras(meta)}`, position: "insideTopRight", fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                    )}
                    <Bar dataKey={serie} fill="hsl(var(--foreground) / 0.2)" maxBarSize={36} isAnimationActive={false}>
                      <LabelList dataKey={serie} position="top" formatter={(v: number | null) => v?.toLocaleString("pt-BR") ?? ""} style={{ fontSize: 11, fill: "hsl(var(--foreground))" }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-x-16 gap-y-10 items-start">
              <section className="min-w-0">
                <Titulo>Mais consumiram horas</Titulo>
                <div className="mt-2">
                  <Tabela colunas={["Projeto", ">Horas", ">Exigências"]}>
                    {maisCustosos.map((r) => (
                      <tr key={r.key} className={LINHA}>
                        <td className={CEL}><Externo href={asana(r.projectGid)}>{r.projectName}</Externo><span className="block text-xs text-muted-foreground">{r.documento}, {r.diasCiclo} dias{r.aberto ? " até agora" : ""}</span></td>
                        <td className={cn(CEL, "text-right tabular-nums whitespace-nowrap")}>{fmtHoras(r.minutos)}</td>
                        <td className={cn(CEL, "text-right tabular-nums text-muted-foreground")}>{r.exigencias || ""}</td>
                      </tr>
                    ))}
                  </Tabela>
                </div>
              </section>
              <section className="min-w-0">
                <Titulo>Horas por pessoa</Titulo>
                <div className="mt-3">
                  <BarrasLista itens={porResponsavel.map((r) => ({ id: r.nome, rotulo: r.nome, valor: r.minutos, texto: fmtHoras(r.minutos), ajuda: `${r.registros} registros` }))} />
                </div>
              </section>
            </div>

            <Como>
              <li>Entram as tarefas com "registro", "protocolo", "exigência", "junta", "JUCEPAR" ou "rerratificação" no nome, agrupadas por projeto e documento.</li>
              <li>A meta de horas por registro é {Math.round(META_REDUCAO * 100)}% abaixo da mediana de maio a outubro de 2026 ({fmtHoras(baseline)}).</li>
              <li>{ind.pctSemHora}% das tarefas do período foram concluídas sem hora lançada.</li>
            </Como>
          </>
        )}
    </div>
  );
}
