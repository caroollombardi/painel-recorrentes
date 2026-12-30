import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Aviso, CEL, Como, Escolha, LINHA, Tabela, Titulo } from "@/components/minimal";
import { supabase } from "@/integrations/supabase/client";
import { BASE_MESES, caminho, JANELA_LEITURA_DIAS, mapa, medir, META, metaHorasPorEntrega, RAPIDA_ATE_DIAS, type DemandaEf, type Medida, type TarefaEf } from "@/lib/eficiencia";
import { mesParaMedir } from "@/lib/processos/medidas";
import { cn } from "@/lib/utils";

// Indicadores de eficiência do processo de Contratos. Os dados são os mesmos da aba Contratos:
// /api/sync-contratos grava as tarefas do Asana todo dia e esta tela só faz a conta.

const PROCESSO = "1b6a1912-21ca-5305-bbe9-0657dbe95687"; // CTR-001
const NOMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloMes = (m: string) => `${NOMES[+m.slice(5, 7) - 1]}/${m.slice(2, 4)}`;
const mesDe = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d).slice(0, 7);
const soma = (m: string, n: number) => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const dec = (v: number | null, casas = 1) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }));
const horas = (v: number | null) => (v == null ? "—" : `${dec(v)} h`);
const minutos = (v: number | null) => (v == null ? "—" : `${Math.round(v)} min`);
const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v)}%`);
const PRIMEIRO_MES = rotuloMes(soma(BASE_MESES[BASE_MESES.length - 1], 1)); // o primeiro mês comparado com a base
const BASE_TEXTO = `${rotuloMes(BASE_MESES[0]).slice(0, 3)} a ${rotuloMes(BASE_MESES[BASE_MESES.length - 1])}`;

async function tudo<T>(tabela: string, colunas: string, ordem: string, filtro?: (q: any) => any): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += 1000) {
    let q = (supabase as any).from(tabela).select(colunas).order(ordem).range(de, de + 999);
    if (filtro) q = filtro(q);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    linhas.push(...(data ?? []));
    if ((data ?? []).length < 1000) return linhas;
  }
}

interface Guarda { mes: string; c1_pct_no_prazo?: number | null; c2_pct_sem_retrabalho?: number | null; entregas?: number; entregas_no_prazo?: number; elaboracoes?: number; elaboracoes_com_retrabalho?: number }

function Indicador({ nome, valor, base, meta, andado, serie, mes, ajuda }: {
  nome: string; valor: string; base: string; meta: string; andado: number | null; serie: { mes: string; v: number | null }[]; mes: string; ajuda: string;
}) {
  const teto = Math.max(1e-9, ...serie.map((s) => s.v ?? 0));
  return (
    <section className="min-w-0" title={ajuda}>
      <h3 className="text-[13px] text-muted-foreground">{nome}</h3>
      <p className="text-[34px] font-display font-semibold tabular-nums leading-none tracking-tight mt-2">{valor}</p>
      <p className="text-[13px] text-muted-foreground mt-2">Base {base} · meta {meta}</p>
      {andado != null && <div className="h-1 bg-foreground/10 mt-3" role="img" aria-label={`${Math.round(andado)}% do caminho até a meta`}><div className="h-full bg-primary" style={{ width: `${andado}%` }} /></div>}
      <div className="flex items-end gap-1.5 h-14 mt-4" aria-hidden>
        {serie.map((s) => (
          <div key={s.mes} className="flex-1 h-full flex flex-col justify-end items-center gap-1">
            <div className="flex-1 min-h-0 w-full flex items-end">
              <div className={cn("w-full", s.mes === mes ? "bg-foreground/70" : "bg-foreground/15")} style={{ height: `${s.v == null ? 0 : Math.max(4, (s.v / teto) * 100)}%` }} />
            </div>
            <span className="text-[10px] text-muted-foreground">{rotuloMes(s.mes).slice(0, 3)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Cuidado({ nome, valor, apoio }: { nome: string; valor: string; apoio: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[28px] font-display font-semibold tabular-nums leading-none tracking-tight">{valor}</p>
      <p className="text-[13px] text-foreground mt-2">{nome}</p>
      <p className="text-[13px] text-muted-foreground">{apoio}</p>
    </div>
  );
}

/** Aba "Eficiência" de Indicadores. `aoLer` leva a hora da leitura para o topo da página. */
export default function Eficiencia({ aoLer }: { aoLer: (quando: string | null) => void }) {
  const agora = mesDe(new Date());
  const [escolhido, setMes] = useState<string | null>(null);
  const [dados, setDados] = useState<{ tarefas: TarefaEf[]; demandas: DemandaEf[]; guardas: Guarda[]; sincronizado: string | null } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const mes = escolhido ?? mesParaMedir(dados?.guardas ?? [], `${agora}-01`).slice(0, 7);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const desde = `${BASE_MESES[0]}-01`;
        const [tarefas, demandas, guardas, ultima] = await Promise.all([
          tudo<TarefaEf>("contratos_tarefas", "task_gid,projeto_gid,nome,tipo,cancelada,responsavel,concluida,concluida_em,horas_lancadas", "task_gid", (q) => q.gte("concluida_em", soma(BASE_MESES[0], -2) + "-01")),
          tudo<DemandaEf>("vw_contratos_demandas", "task_gid,entregue_em,concluida,dias_uteis_ate_entrega", "task_gid", (q) => q.gte("entregue_em", desde)),
          tudo<Guarda>("vw_indicadores_contratos_mensal", "mes,c1_pct_no_prazo,c2_pct_sem_retrabalho,entregas,entregas_no_prazo,elaboracoes,elaboracoes_com_retrabalho", "mes", (q) => q.gte("mes", desde)),
          (supabase as any).from("contratos_tarefas").select("sincronizado_em").order("sincronizado_em", { ascending: false }).limit(1),
        ]);
        if (vivo) setDados({ tarefas, demandas, guardas, sincronizado: ultima.data?.[0]?.sincronizado_em ?? null });
      } catch (e) { if (vivo) setErro((e as Error).message); }
    })();
    return () => { vivo = false; };
  }, []);

  useEffect(() => aoLer(dados?.sincronizado ?? null), [dados, aoLer]);

  const conta = useMemo(() => {
    if (!dados) return null;
    const m = (meses: string[]) => medir(dados.tarefas, dados.demandas, meses);
    const base = m(BASE_MESES), atual = m([mes]);
    const meses = Array.from({ length: 6 }, (_, i) => soma(mes, i - 5)).filter((k) => k >= BASE_MESES[0]);
    const serie = meses.map((k) => ({ mes: k, m: m([k]) }));
    const linhas = mapa(base, atual);
    const guarda = (ms: string[]) => {
      const g = dados.guardas.filter((r) => ms.includes(r.mes.slice(0, 7)));
      const s = (c: keyof Guarda) => g.reduce((a, r) => a + Number(r[c] ?? 0), 0);
      return {
        noPrazo: s("entregas") ? (s("entregas_no_prazo") / s("entregas")) * 100 : null,
        semRetrabalho: s("elaboracoes") ? (1 - s("elaboracoes_com_retrabalho") / s("elaboracoes")) * 100 : null,
      };
    };
    return { base, atual, serie, linhas, metaHoras: metaHorasPorEntrega(linhas), gBase: guarda(BASE_MESES), gAtual: guarda([mes]) };
  }, [dados, mes]);

  const opcoes: [string, string][] = [];
  for (let k = agora; k >= BASE_MESES[0]; k = soma(k, -1)) opcoes.push([k, rotuloMes(k)]);

  const corpo = () => {
    if (erro) return <Aviso>Não foi possível ler os dados: {erro}</Aviso>;
    if (!conta) return <p className="text-sm text-muted-foreground py-16 text-center">Carregando…</p>;
    const { base, atual, serie, linhas, metaHoras, gBase, gAtual } = conta;
    const de = (campo: keyof Medida) => serie.map((s) => ({ mes: s.mes, v: s.m[campo] as number | null }));
    const metaMin = base.minutosElaboracao == null ? null : base.minutosElaboracao * (1 + META.minutosElaboracao);
    const metaDias = base.diasAteEntrega == null ? null : base.diasAteEntrega * (1 + META.diasAteEntrega);
    const metaRap = base.rapidas == null ? null : Math.min(100, base.rapidas + META.rapidasPontos);
    const ganho = base.horasPorEntrega != null && metaHoras != null ? (base.horasPorEntrega - metaHoras) * atual.entregas : null;
    // Os meses da base não mostram avanço: comparar a base com ela mesma pareceria um ganho que ainda não houve
    const naBase = BASE_MESES.includes(mes), avanco: typeof caminho = (b, m, a) => (naBase ? null : caminho(b, m, a));
    const poupado = !naBase && base.horasPorEntrega != null && atual.horasPorEntrega != null ? Math.round((base.horasPorEntrega - atual.horasPorEntrega) * atual.entregas) : null;
    const queda = base.horasPorEntrega && metaHoras != null ? (1 - metaHoras / base.horasPorEntrega) * 100 : null;
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground max-w-[80ch]">
          <Link to={`/processos/${PROCESSO}`} className="text-foreground hover:underline underline-offset-4 decoration-primary">Contratos: execução da demanda</Link>
          {` · ${atual.entregas} ${atual.entregas === 1 ? "entrega" : "entregas"} em ${rotuloMes(mes)} · base ${BASE_TEXTO}, antes da IA nos passos`}
          {mes === agora && " · mês em andamento"}
          {naBase && ` · o ganho começa a ser medido em ${PRIMEIRO_MES}`}
        </p>
        <Escolha rotulo="Mês" valor={mes} semVazio opcoes={opcoes} onChange={setMes} />
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-10 gap-y-10">
          <Indicador nome="Horas por entrega" valor={horas(atual.horasPorEntrega)} base={horas(base.horasPorEntrega)} meta={horas(metaHoras)}
            andado={avanco(base.horasPorEntrega, metaHoras, atual.horasPorEntrega)} serie={de("horasPorEntrega")} mes={mes}
            ajuda="Horas lançadas nos projetos da área no mês, divididas pelas entregas externas do mês." />
          <Indicador nome="Tempo de uma elaboração" valor={minutos(atual.minutosElaboracao)} base={minutos(base.minutosElaboracao)} meta={minutos(metaMin)}
            andado={avanco(base.minutosElaboracao, metaMin, atual.minutosElaboracao)} serie={de("minutosElaboracao")} mes={mes}
            ajuda="Mediana das horas lançadas nas tarefas de elaboração ou análise." />
          <Indicador nome="Dias úteis até a entrega" valor={dec(atual.diasAteEntrega, 0)} base={dec(base.diasAteEntrega, 0)} meta={dec(metaDias)}
            andado={avanco(base.diasAteEntrega, metaDias, atual.diasAteEntrega)} serie={de("diasAteEntrega")} mes={mes}
            ajuda="Mediana de dias úteis entre a abertura da demanda no Asana e a entrega." />
          <Indicador nome={`Entregas em até ${RAPIDA_ATE_DIAS} dias úteis`} valor={pct(atual.rapidas)} base={pct(base.rapidas)} meta={pct(metaRap)}
            andado={avanco(base.rapidas, metaRap, atual.rapidas)} serie={de("rapidas")} mes={mes}
            ajuda="Parte das entregas do mês feitas em até 2 dias úteis da abertura." />
        </div>

        <section className="space-y-5">
          <Titulo>Sem perder qualidade</Titulo>
          <div className="grid sm:grid-cols-3 gap-x-10 gap-y-8">
            <Cuidado nome="Entregas em até 5 dias úteis" valor={pct(gAtual.noPrazo)} apoio={`Base ${pct(gBase.noPrazo)} · não pode cair`} />
            <Cuidado nome="Elaborações sem retrabalho" valor={pct(gAtual.semRetrabalho)} apoio={`Base ${pct(gBase.semRetrabalho)} · não pode cair`} />
            <Cuidado nome="Entregas feitas por uma pessoa só" valor={pct(atual.umaPessoa)} apoio={`Base ${pct(base.umaPessoa)} · ${atual.entregasUmaPessoa} de ${atual.entregas} no mês`} />
          </div>
        </section>

        <section className="space-y-4">
          <Titulo>Onde está a oportunidade</Titulo>
          {queda != null && (
            <p className="text-sm text-foreground max-w-[75ch]">
              Meta: {horas(metaHoras)} por entrega, {Math.round(queda)}% abaixo da base.
              {ganho != null && atual.entregas > 0 && ` Num mês com ${atual.entregas} entregas, isso libera ${Math.round(ganho)} horas.`}
              {poupado != null && (poupado > 0 ? ` Em ${rotuloMes(mes)}, foram ${poupado} horas a menos do que na base.` : ` Em ${rotuloMes(mes)}, ainda não houve ganho.`)}
            </p>
          )}
          <Tabela colunas={["Etapa", ">Base", ">Meta", `>${rotuloMes(mes)}`, ">Horas a ganhar", "Onde a IA entra"]}>
            {linhas.map((l) => (
              <tr key={l.id} className={LINHA}>
                <td className={cn(CEL, "text-foreground whitespace-nowrap")}>{l.nome}</td>
                <td className={cn(CEL, "text-right tabular-nums text-muted-foreground")}>{minutos(l.base == null ? null : l.base * 60)}</td>
                <td className={cn(CEL, "text-right tabular-nums text-muted-foreground")} title={`${Math.round(l.reducao * 100)}% abaixo da base`}>{minutos(l.meta == null ? null : l.meta * 60)}</td>
                <td className={cn(CEL, "text-right tabular-nums text-foreground")}>{minutos(l.atual == null ? null : l.atual * 60)}</td>
                <td className={cn(CEL, "text-right tabular-nums text-foreground")}>{l.base == null || !atual.entregas ? "—" : horas(l.base * l.reducao * atual.entregas)}</td>
                <td className={cn(CEL, "text-muted-foreground min-w-[260px]")}>{l.ia}</td>
              </tr>
            ))}
          </Tabela>
          <p className="text-xs text-muted-foreground">Base, meta e mês em minutos por entrega. Horas a ganhar: a redução da meta vezes as entregas do mês.</p>
        </section>

        <Como>
          <li>Os dados vêm do Asana e se atualizam sozinhos todo dia, junto com os da aba Contratos. Só entram projetos da equipe de Contratos com tarefa de Entrega Externa.</li>
          <li>A base é fixa: {BASE_TEXTO}, juntando os três meses. As metas são percentuais sobre a base e podem ser ajustadas.</li>
          <li>Horas por entrega usa as horas lançadas nas tarefas. Hora lançada depois do fim do mês entra no mês em que a tarefa foi concluída.</li>
          <li>A etapa de cada tarefa é lida pelo nome dela (elaboração, análise, revisão, ajustes, FUP, reunião).</li>
          <li>Uma pessoa só: até a entrega, e nos {JANELA_LEITURA_DIAS} dias antes dela, só uma pessoa concluiu tarefas no projeto. Revisão feita fora do Asana não aparece. A conferência da IA ainda não é registrada, então não entra nessa conta.</li>
          <li>Atividades administrativas (e-mail, daily, lançamento de horas) ficam em outro projeto do Asana e ainda não entram.</li>
        </Como>
      </>
    );
  };

  return <div className="space-y-10">{corpo()}</div>;
}
