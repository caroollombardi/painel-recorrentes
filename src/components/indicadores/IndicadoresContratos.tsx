import { useEffect, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { PopAnexo } from "@/components/indicadores/PopAnexo";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

// Indicadores da área de Contratos. Os números vêm das views
// vw_indicadores_contratos_mensal, vw_contratos_demandas e vw_contratos_projetos (Supabase),
// alimentadas por /api/sync-contratos a partir do padrão do Asana.

const SLA_PADRAO = 5;
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

interface Mensal {
  mes: string;
  entregas?: number;
  entregas_no_prazo?: number;
  c1_pct_no_prazo?: number | null;
  elaboracoes?: number;
  elaboracoes_sem_ajuste?: number;
  elaboracoes_com_1_ajuste?: number;
  elaboracoes_com_retrabalho?: number;
  elaboracoes_sem_classificacao?: number;
  c2_pct_sem_retrabalho?: number | null;
  analises?: number;
  encerradas?: number;
  encerradas_com_estimativa?: number;
  horas_lancadas?: number | null;
  horas_estimadas?: number | null;
  c3_razao_horas?: number | null;
  cobertura_estimativa_pct?: number | null;
  projetos_encerrados?: number;
  c4_media_dias_uteis_aberto?: number | null;
  c4_media_dias_corridos_aberto?: number | null;
}

interface Projeto {
  projeto_gid: string;
  projeto_nome: string | null;
  tipo_demanda: "elaboracao" | "analise";
  tipo_origem: "campo" | "nome" | "padrao";
  aberto_em: string;
  primeira_entrega_em: string | null;
  ultima_entrega_em: string | null;
  ajustes: number;
  encerrado: boolean;
  dias_uteis_aberto: number | null;
  dias_corridos_aberto: number | null;
  url: string | null;
}

interface Entrega {
  task_gid: string;
  nome: string;
  projeto_nome: string | null;
  recebido_em: string;
  entregue_em: string | null;
  concluida: boolean;
  sla_dias: number;
  dias_uteis_ate_entrega: number | null;
  no_prazo: boolean | null;
  no_prazo_agendado: boolean | null;
  prazo: string | null;
  dias_uteis_em_aberto: number | null;
  url: string | null;
}

const fmtMes = (iso: string) => { const [a, m] = iso.split("-"); return `${MESES[+m - 1]}/${a.slice(2)}`; };
const fmtData = (iso?: string | null) => (iso ? iso.split("-").reverse().slice(0, 2).join("/") : "—");
const pct = (v?: number | null) => (v == null ? "—" : `${Math.round(Number(v))}%`);
const razao = (v?: number | null) => (v == null ? "—" : `${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}×`);
const dias = (v?: number | null) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const num = (v?: number | null) => Number(v ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const mesAtual = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`; };
const somaMes = (iso: string, n: number) => {
  const [a, m] = iso.split("-").map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};

function Tendencia({ serie, campo, mes, max, fmt }: {
  serie: Mensal[]; campo: keyof Mensal; mes: string; max?: number; fmt: (v: number) => string;
}) {
  const teto = max ?? Math.max(1, ...serie.map((s) => Number(s[campo] ?? 0)));
  return (
    <div className="flex items-end gap-1.5 h-20 mt-4" aria-hidden>
      {serie.map((s) => {
        const v = s[campo] as number | null | undefined;
        return (
          <div key={s.mes} className="flex-1 h-full flex flex-col justify-end items-center gap-1">
            <span className="text-[10px] tabular-nums text-muted-foreground">{v == null ? "" : fmt(v)}</span>
            <div
              className={cn("w-full rounded-t-sm", s.mes === mes ? "bg-primary" : "bg-muted")}
              style={{ height: `${v == null ? 0 : Math.max(4, (Number(v) / teto) * 100)}%` }}
            />
            <span className="text-[10px] text-muted-foreground">{fmtMes(s.mes).slice(0, 3)}</span>
          </div>
        );
      })}
    </div>
  );
}

function Indicador({ codigo, nome, valor, detalhe, nota, className, children }: {
  codigo: string; nome: string; valor: string; detalhe: string; nota?: string | null; className?: string; children: React.ReactNode;
}) {
  return (
    <section className={cn("bg-card p-5 flex flex-col", className)}>
      <div className="flex items-baseline gap-2">
        <span className="text-[11px] font-semibold text-primary">{codigo}</span>
        <h3 className="text-sm font-medium text-foreground">{nome}</h3>
      </div>
      <p className="text-[34px] font-display font-semibold tabular-nums leading-none tracking-tight mt-3">{valor}</p>
      <p className="text-[13px] text-muted-foreground mt-1.5">{detalhe}</p>
      {children}
      {nota && <p className="text-xs text-muted-foreground mt-3 leading-relaxed">{nota}</p>}
    </section>
  );
}

function ListaEntregas<T extends { nome: string; url: string | null }>({ titulo, vazio, itens, detalhe, chave }: {
  titulo: string; vazio: string; itens: T[]; detalhe: (d: T) => string; chave: (d: T) => string;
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
              {d.url ? (
                <a href={d.url} target="_blank" rel="noreferrer"
                  className="text-sm text-foreground hover:underline inline-flex items-center gap-1">
                  {d.nome}<ExternalLink className="w-3 h-3 text-muted-foreground" />
                </a>
              ) : <span className="text-sm text-foreground">{d.nome}</span>}
              <p className="text-xs text-muted-foreground mt-0.5">{detalhe(d)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function IndicadoresContratos({ versao = 0 }: { versao?: number }) {
  const [mes, setMes] = useState(mesAtual());
  const [mensal, setMensal] = useState<Mensal[]>([]);
  const [entregas, setEntregas] = useState<Entrega[]>([]);
  const [projetos, setProjetos] = useState<Projeto[]>([]);
  const [estado, setEstado] = useState<"carregando" | "ok" | string>("carregando");
  const [responsaveis, setResponsaveis] = useState<Record<string, string | null> | "erro" | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      setEstado("carregando");
      const inicio = somaMes(mesAtual(), -11);
      const db = supabase as any; // views novas ainda não estão nos tipos gerados
      const [m, d, p] = await Promise.all([
        db.from("vw_indicadores_contratos_mensal").select("*").gte("mes", inicio).order("mes"),
        db.from("vw_contratos_demandas")
          .select("task_gid,nome,projeto_nome,recebido_em,entregue_em,concluida,sla_dias,dias_uteis_ate_entrega,no_prazo,no_prazo_agendado,prazo,dias_uteis_em_aberto,url")
          .or(`entregue_em.gte.${inicio},concluida.eq.false`),
        db.from("vw_contratos_projetos")
          .select("projeto_gid,projeto_nome,tipo_demanda,tipo_origem,aberto_em,primeira_entrega_em,ultima_entrega_em,ajustes,encerrado,dias_uteis_aberto,dias_corridos_aberto,url")
          .gte("primeira_entrega_em", inicio),
      ]);
      if (!vivo) return;
      const erro = m.error || d.error || p.error;
      if (erro) { setEstado(`erro: ${erro.message}`); return; }
      setMensal(m.data ?? []);
      setEntregas(d.data ?? []);
      setProjetos(p.data ?? []);
      setEstado("ok");
    })();
    return () => { vivo = false; };
  }, [versao]);

  // Responsável de cada Entrega Externa concluída no mês escolhido (para o total por pessoa no C5).
  // Consulta separada: se falhar, os indicadores continuam aparecendo, só sem a divisão por pessoa.
  useEffect(() => {
    let vivo = true;
    (async () => {
      setResponsaveis(null);
      const db = supabase as any;
      const { data, error } = await db.from("contratos_tarefas")
        .select("task_gid,responsavel")
        .eq("tipo", "entrega")
        .gte("concluida_em", mes)
        .lt("concluida_em", somaMes(mes, 1));
      if (!vivo) return;
      setResponsaveis(error ? "erro" : Object.fromEntries((data ?? []).map((r: any) => [r.task_gid, r.responsavel])));
    })();
    return () => { vivo = false; };
  }, [versao, mes]);

  const serie = useMemo(() => {
    const porMes = Object.fromEntries(mensal.map((r) => [r.mes, r]));
    return Array.from({ length: 6 }, (_, i) => somaMes(mes, i - 5)).map((k) => porMes[k] ?? { mes: k });
  }, [mensal, mes]);

  const atual = serie[serie.length - 1];
  const opcoesMes = Array.from({ length: 12 }, (_, i) => somaMes(mesAtual(), -i));
  const provisorio = mes >= somaMes(mesAtual(), -1);

  // C5 · Número de entregas externas: tarefas de Entrega Externa concluídas no mês
  const entreguesNoMes = entregas.filter((d) => d.concluida && d.entregue_em?.startsWith(mes.slice(0, 7)));
  const projetosComEntrega = new Set(entreguesNoMes.map((d) => d.projeto_nome ?? d.task_gid)).size;
  const entregasEmAberto = entregas.filter((d) => !d.concluida).length;
  const mesCorrente = mes === mesAtual();
  // C1 · apoio: entregas do mês concluídas até a data agendada (due date) no Asana
  const comAgenda = entreguesNoMes.filter((d) => d.prazo);
  const dentroDaAgenda = comAgenda.filter((d) => d.entregue_em! <= d.prazo!).length;
  const semAgenda = entreguesNoMes.length - comAgenda.length;
  const porPessoa: [string, number][] = (() => {
    if (!responsaveis || responsaveis === "erro") return [];
    const cont = new Map<string, number>();
    for (const d of entreguesNoMes) {
      const nome = responsaveis[d.task_gid] || "Sem responsável";
      cont.set(nome, (cont.get(nome) ?? 0) + 1);
    }
    return [...cont.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  })();
  const topoPessoa = Math.max(1, ...porPessoa.map(([, n]) => n));

  const foraDoPrazo = entregas.filter((d) => d.entregue_em?.startsWith(mes.slice(0, 7)) && d.no_prazo === false);
  const comRetrabalho = projetos
    .filter((p) => p.tipo_demanda === "elaboracao" && p.primeira_entrega_em?.startsWith(mes.slice(0, 7)) && p.ajustes >= 2)
    .sort((a, b) => b.ajustes - a.ajustes)
    .map((p) => ({ ...p, nome: p.projeto_nome ?? "Projeto sem nome" }));
  const abertasAtrasadas = entregas
    .filter((d) => !d.concluida && (d.dias_uteis_em_aberto ?? 0) > (d.sla_dias ?? SLA_PADRAO))
    .sort((a, b) => (b.dias_uteis_em_aberto ?? 0) - (a.dias_uteis_em_aberto ?? 0));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-semibold text-foreground">Contratos</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Prazo de {SLA_PADRAO} dias úteis da abertura à conclusão da tarefa de entrega; due diligence da Makasí, 7
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PopAnexo area="contratos" titulo="Registro da entrega externa no Asana" />
          <Select value={mes} onValueChange={setMes}>
            <SelectTrigger className="w-[120px]" aria-label="Mês"><SelectValue /></SelectTrigger>
            <SelectContent>
              {opcoesMes.map((o) => <SelectItem key={o} value={o}>{fmtMes(o)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {estado === "carregando" && <p className="text-sm text-muted-foreground">Carregando indicadores…</p>}
      {estado.startsWith("erro") && (
        <p className="text-sm text-destructive">
          Não foi possível ler os indicadores ({estado.slice(6)}). Confira se o SQL foi aplicado no Supabase.
        </p>
      )}

      {estado === "ok" && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-px bg-border border border-border rounded-lg overflow-hidden">
            <Indicador codigo="C1" nome="Entregas dentro de 5 dias úteis" valor={pct(atual.c1_pct_no_prazo)}
              detalhe={atual.entregas ? `${atual.entregas_no_prazo} de ${atual.entregas} entregas` : "Nenhuma entrega no mês"}>
              {entreguesNoMes.length > 0 && (
                <div className="mt-3 rounded-md bg-muted/50 px-3 py-2">
                  <p className="text-[11px] text-muted-foreground">Dentro do prazo agendado no Asana</p>
                  <p className="text-sm font-semibold tabular-nums text-foreground">
                    {dentroDaAgenda} de {entreguesNoMes.length} entregas
                    <span className="font-normal text-muted-foreground"> · {pct((dentroDaAgenda / entreguesNoMes.length) * 100)}</span>
                  </p>
                  {semAgenda > 0 && (
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {semAgenda === 1
                        ? "1 entrega sem data agendada, contada fora do prazo agendado"
                        : `${semAgenda} entregas sem data agendada, contadas fora do prazo agendado`}
                    </p>
                  )}
                </div>
              )}
              <Tendencia serie={serie} campo="c1_pct_no_prazo" mes={mes} max={100} fmt={pct} />
            </Indicador>

            <Indicador codigo="C2" nome="Elaborações sem retrabalho" valor={pct(atual.c2_pct_sem_retrabalho)}
              detalhe={atual.elaboracoes
                ? `${atual.elaboracoes! - (atual.elaboracoes_com_retrabalho ?? 0)} de ${atual.elaboracoes} demandas com até 1 ajuste`
                : "Nenhuma elaboração entregue no mês"}
              nota={atual.elaboracoes || atual.analises ? [
                atual.elaboracoes
                  ? `${atual.elaboracoes_sem_ajuste ?? 0} sem ajuste, ${atual.elaboracoes_com_1_ajuste ?? 0} com 1 ajuste, ${atual.elaboracoes_com_retrabalho ?? 0} com retrabalho (2 ajustes ou mais).`
                  : null,
                atual.analises ? `${plural(atual.analises, "análise fica fora", "análises ficam fora")} do indicador.` : null,
                atual.elaboracoes_sem_classificacao
                  ? `${plural(atual.elaboracoes_sem_classificacao, "demanda sem", "demandas sem")} o campo "Tipo de demanda" no Asana, contada como elaboração.`
                  : null,
                provisorio ? "Provisório: o cliente ainda pode pedir ajustes nas entregas recentes." : null,
              ].filter(Boolean).join(" ") : null}>
              <Tendencia serie={serie} campo="c2_pct_sem_retrabalho" mes={mes} max={100} fmt={pct} />
            </Indicador>

            <Indicador codigo="C3" nome="Horas × estimativa" valor={razao(atual.c3_razao_horas)}
              detalhe={atual.horas_estimadas
                ? `${num(atual.horas_lancadas)} h lançadas para ${num(atual.horas_estimadas)} h estimadas`
                : "Nenhuma tarefa concluída com estimativa"}
              nota={atual.encerradas
                ? `Base: ${atual.encerradas_com_estimativa} de ${atual.encerradas} tarefas concluídas tinham estimativa (${pct(atual.cobertura_estimativa_pct)}). Acima de 1,00× a área gastou mais do que estimou.`
                : null}>
              <Tendencia serie={serie} campo="c3_razao_horas" mes={mes} fmt={(v) => razao(v).replace("×", "")} />
            </Indicador>

            <Indicador codigo="C4" nome="Tempo médio do projeto aberto"
              valor={atual.c4_media_dias_uteis_aberto == null ? "—" : `${dias(atual.c4_media_dias_uteis_aberto)} d`}
              detalhe={atual.projetos_encerrados
                ? `dias úteis em ${plural(atual.projetos_encerrados, "projeto encerrado", "projetos encerrados")} · ${dias(atual.c4_media_dias_corridos_aberto)} dias corridos`
                : "Nenhum projeto encerrado no mês"}
              nota={atual.projetos_encerrados ? "Da abertura do projeto à conclusão da última Entrega Externa, com os ajustes. Projeto com entrega em aberto ainda não entra." : null}>
              <Tendencia serie={serie} campo="c4_media_dias_uteis_aberto" mes={mes} fmt={(v) => dias(v)} />
            </Indicador>

            <Indicador codigo="C5" nome="Entregas externas" className="md:col-span-2 xl:col-span-1"
              valor={num(atual.entregas)}
              detalhe={atual.entregas
                ? `concluídas em ${fmtMes(mes)} · ${plural(projetosComEntrega, "projeto", "projetos")}`
                : "Nenhuma entrega concluída no mês"}
              nota={[
                "Cada tarefa de Entrega Externa concluída conta uma vez, inclusive as entregas de ajuste.",
                mesCorrente ? `${plural(entregasEmAberto, "entrega em aberto", "entregas em aberto")} hoje.` : null,
              ].filter(Boolean).join(" ")}>
              <Tendencia serie={serie} campo="entregas" mes={mes} fmt={(v) => num(v)} />
              {entreguesNoMes.length > 0 && (
                <div className="mt-4 pt-3 border-t border-border">
                  <p className="text-[11px] font-medium text-muted-foreground mb-2">Por pessoa em {fmtMes(mes)}</p>
                  {responsaveis === null && <p className="text-xs text-muted-foreground">Carregando…</p>}
                  {responsaveis === "erro" && <p className="text-xs text-muted-foreground">Não foi possível ler os responsáveis.</p>}
                  <ul className="space-y-1.5">
                    {porPessoa.map(([nome, n]) => (
                      <li key={nome} className="text-xs" title={nome}>
                        <div className="flex justify-between gap-2">
                          <span className="truncate text-foreground">{nome}</span>
                          <span className="tabular-nums text-muted-foreground">{n}</span>
                        </div>
                        <div className="h-1 mt-1 rounded-full bg-muted overflow-hidden">
                          <div className="h-full bg-primary" style={{ width: `${(n / topoPessoa) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Indicador>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <ListaEntregas
              titulo={`Entregues depois de 5 dias úteis em ${fmtMes(mes)}`}
              vazio="Nenhuma entrega passou de 5 dias úteis neste mês."
              itens={foraDoPrazo}
              chave={(d) => d.task_gid}
              detalhe={(d) => `${d.projeto_nome ?? ""} · entregue ${fmtData(d.entregue_em)} · ${d.dias_uteis_ate_entrega} de ${d.sla_dias} dias úteis`
                + (d.no_prazo_agendado ? ` · dentro do prazo agendado no Asana (${fmtData(d.prazo)})` : "")}
            />
            <ListaEntregas
              titulo={`Elaborações com retrabalho em ${fmtMes(mes)}`}
              vazio="Nenhuma elaboração com mais de 1 ajuste neste mês."
              itens={comRetrabalho}
              chave={(p) => p.projeto_gid}
              detalhe={(p) => `${p.ajustes} ajustes · aberto em ${fmtData(p.aberto_em)}`
                + (p.encerrado ? ` · encerrado em ${fmtData(p.ultima_entrega_em)}, ${p.dias_uteis_aberto} dias úteis` : " · ainda com entrega em aberto")}
            />
            <ListaEntregas
              titulo="Abertas há mais de 5 dias úteis hoje"
              vazio="Nenhuma entrega aberta passou de 5 dias úteis."
              itens={abertasAtrasadas}
              chave={(d) => d.task_gid}
              detalhe={(d) => `${d.projeto_nome ?? ""} · aberta em ${fmtData(d.recebido_em)} · ${d.dias_uteis_em_aberto} de ${d.sla_dias} dias úteis`}
            />
          </div>
        </>
      )}
    </div>
  );
}
