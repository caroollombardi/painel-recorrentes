import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { PopAnexo } from "@/components/indicadores/PopAnexo";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Input } from "@/components/ui/input";

// Indicadores da área de Societário. Os números vêm de vw_societario_projetos e
// societario_documentos (Supabase), alimentadas por /api/sync-societario a partir do Asana.
// Filtro de período (padrão: este ano). O número grande é o do período; as barras mostram mês a mês.
// "Projetos parados hoje" (S6) é sempre a foto de hoje e não depende do período.

const META_KICKOFF = 5;       // dias úteis da abertura do projeto ao kickoff
const META_CRONOGRAMA = 2;    // dias úteis do kickoff ao cronograma macro
const LIMITE_PARADO = 10;     // dias úteis sem movimentação (ou esperando o cliente)
const LIMITE_SOCIO = 20;      // dias úteis esperando o cliente para levar ao sócio
const FUPS_SOCIO = 3;         // FUPs sem resposta para levar ao sócio
// Aderência (S0): só projetos abertos a partir desta data, quando o fluxo passou a valer
const FLUXO_DESDE = "2026-07-15";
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
  du_abertura_primeira_entrega?: number | null;
  dc_abertura_encerramento?: number | null;
  tipo_fluxo?: TipoFluxo | null;
  kickoff_previsto?: boolean | null;
  kickoff_prazo?: string | null;
  du_sem_movimentacao: number | null;
  com_quem: "cliente" | "wsa" | null;
  origem_com_quem: "marcador" | "regra" | null;
  aguardando_desde: string | null;
  fups_na_espera: number | null;
  dias_espera_cliente: number | null;
  du_aguardando_cliente: number | null;
}

// Fluxo completo = projeto de cliente novo (nasce com tarefa de kickoff); sem kickoff = demanda pontual.
type TipoFluxo = "completo" | "sem_kickoff";
type FiltroTipo = "todos" | TipoFluxo;
// Linhas gravadas antes do campo existir: decide pelo kickoff registrado
const tipoDe = (p: { tipo_fluxo?: TipoFluxo | null; kickoff_em: string | null }): TipoFluxo =>
  p.tipo_fluxo ?? (p.kickoff_em ? "completo" : "sem_kickoff");
// Dias até a 1ª entrega e até o encerramento: do kickoff no fluxo completo, da abertura sem kickoff
const duAteEntrega = (p: Projeto) => (tipoDe(p) === "completo" ? p.du_kickoff_primeira_entrega : p.du_abertura_primeira_entrega) ?? null;
const dcAteEncerrar = (p: Projeto) => (tipoDe(p) === "completo" ? p.dc_kickoff_encerramento : p.dc_abertura_encerramento) ?? null;

// Linha crua de societario_projetos (inclui quem ainda não registrou kickoff)
interface ProjetoBase {
  projeto_gid: string;
  projeto_nome: string | null;
  url: string | null;
  aberto_em: string;
  kickoff_em: string | null;
  cronograma_em: string | null;
  primeira_entrega_em: string | null;
  encerrado: boolean;
  pausado: boolean;
  com_quem: "cliente" | "wsa" | null;
  origem_com_quem: "marcador" | "regra" | null;
  tipo_fluxo?: TipoFluxo | null;
  kickoff_previsto?: boolean | null;
  kickoff_prazo?: string | null;
}

interface ForaRadar {
  projeto_gid: string;
  projeto_nome: string | null;
  url: string | null;
  time_nome: string | null;
  responsavel: string | null;
  tarefas_societario: number;
  tarefas_atribuidas: number;
  tarefas_documento: number;
  documentos: string[] | null;
}

// Marcos que o fluxo pede. Cada um só é cobrado quando já deveria existir.
const corridos = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5);
const MARCOS: { chave: string; rotulo: string; aplica: (p: ProjetoBase, hoje: string) => boolean; ok: (p: ProjetoBase) => boolean }[] = [
  // Kickoff: só no fluxo completo, quando já foi feito ou a reunião prevista está atrasada
  { chave: "kickoff", rotulo: "Kickoff",
    aplica: (p, h) => tipoDe(p) === "completo" && (!!p.kickoff_em || p.encerrado
      || (p.kickoff_prazo ? p.kickoff_prazo < h : corridos(p.aberto_em, h) > 7)),
    ok: (p) => !!p.kickoff_em },
  { chave: "cronograma", rotulo: "Cronograma",
    aplica: (p, h) => tipoDe(p) === "completo" && !!p.kickoff_em && corridos(p.kickoff_em, h) > 3, ok: (p) => !!p.cronograma_em },
  // 1ª entrega: 4 semanas depois do kickoff (fluxo completo) ou da abertura (sem kickoff)
  { chave: "entrega", rotulo: "1ª entrega",
    aplica: (p, h) => {
      const desde = tipoDe(p) === "completo" ? p.kickoff_em : p.aberto_em;
      return !!desde && (p.encerrado || corridos(desde, h) > 28);
    },
    ok: (p) => !!p.primeira_entrega_em },
  { chave: "aguardando", rotulo: "Tarefa \"Aguardando cliente\"",
    aplica: (p) => !p.encerrado && !p.pausado && p.com_quem === "cliente", ok: (p) => p.origem_com_quem === "marcador" },
];

interface Espera {
  id: string;
  projeto_gid: string;
  projeto_nome: string | null;
  tarefa: string | null;
  inicio: string;
  fim: string | null;
  url: string | null;
  aberta: boolean;
  du_espera: number | null;
}

// Filtro da tabela de projetos
type FiltroBola = "todos" | "cliente" | "marcado" | "sem_tarefa" | "wsa";
const FILTROS: { valor: FiltroBola; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "cliente", rotulo: "Aguardando cliente" },
  { valor: "marcado", rotulo: "Com tarefa \"Aguardando cliente\"" },
  { valor: "sem_tarefa", rotulo: "Aguardando cliente sem tarefa" },
  { valor: "wsa", rotulo: "Com o WSA" },
];
const ativo = (p: Projeto) => !p.encerrado && !p.pausado;
const passaFiltro = (p: Projeto, f: FiltroBola) => {
  if (f === "todos") return true;
  if (!ativo(p)) return false;
  if (f === "cliente") return p.com_quem === "cliente";
  if (f === "marcado") return p.origem_com_quem === "marcador";
  if (f === "sem_tarefa") return p.com_quem === "cliente" && p.origem_com_quem !== "marcador";
  return p.com_quem !== "cliente";
};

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
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fmtDataCompleta = (v: string) => v.split("-").reverse().join("/");

// Meses ("AAAA-MM") entre duas datas, inclusive
function mesesEntre(de: string, ate: string): string[] {
  const out: string[] = [];
  let [a, m] = de.slice(0, 7).split("-").map(Number);
  const fim = ate.slice(0, 7);
  for (let i = 0; i < 60; i++) {
    const k = `${a}-${String(m).padStart(2, "0")}`;
    out.push(k);
    if (k >= fim) break;
    m += 1; if (m > 12) { m = 1; a += 1; }
  }
  return out;
}

type Preset = "ano" | "12m" | "6m" | "3m" | "mes" | "personalizado" | `ano-${number}`;

function periodoDoPreset(preset: Preset, hoje: Date): { de: string; ate: string } | null {
  const y = hoje.getFullYear(), m = hoje.getMonth();
  const voltaMeses = (n: number) => ({ de: iso(new Date(y, m - n + 1, 1)), ate: iso(hoje) });
  if (preset === "ano") return { de: `${y}-01-01`, ate: iso(hoje) };
  if (preset === "12m") return voltaMeses(12);
  if (preset === "6m") return voltaMeses(6);
  if (preset === "3m") return voltaMeses(3);
  if (preset === "mes") return voltaMeses(1);
  if (preset.startsWith("ano-")) { const a = preset.slice(4); return { de: `${a}-01-01`, ate: `${a}-12-31` }; }
  return null;
}
const nome = (p: { projeto_nome: string | null }) => p.projeto_nome ?? "Projeto sem nome";

// Dias parado: esperando o cliente conta desde que a bola foi para ele; com o WSA, desde a última tarefa concluída.
const diasParado = (p: Projeto) => (p.com_quem === "cliente" ? p.du_aguardando_cliente : p.du_sem_movimentacao) ?? 0;

function acao(p: Projeto): string {
  if (p.com_quem !== "cliente") return "cobrar o time";
  if (diasParado(p) > LIMITE_SOCIO || (p.fups_na_espera ?? 0) >= FUPS_SOCIO) return "levar ao sócio";
  return "cobrar o cliente";
}

function resumoParado(p: Projeto): string {
  if (p.com_quem === "cliente") {
    return [
      `aguardando cliente há ${diasParado(p)} dias úteis (desde ${fmtData(p.aguardando_desde)})`,
      p.fups_na_espera ? plural(p.fups_na_espera, "FUP", "FUPs") : "nenhum FUP",
      p.origem_com_quem === "marcador" ? "marcado no Asana" : null,
      `→ ${acao(p)}`,
    ].filter(Boolean).join(" · ");
  }
  return `com o WSA · ${diasParado(p)} dias úteis sem tarefa concluída (última em ${fmtData(p.ultima_movimentacao_em)}) · → ${acao(p)}`;
}

function ListaHover({ titulo, itens }: { titulo: string; itens: Projeto[] }) {
  return (
    <HoverCardContent align="start" className="w-[26rem] p-0 font-sans tracking-normal">
      <p className="px-4 pt-3 pb-2 text-xs font-medium text-foreground">{titulo}</p>
      {itens.length === 0 ? (
        <p className="px-4 pb-3 text-xs text-muted-foreground">Nenhum projeto.</p>
      ) : (
        <ul className="max-h-72 overflow-y-auto border-t border-border">
          {itens.map((p) => (
            <li key={p.projeto_gid} className="px-4 py-2 border-b border-border last:border-0 leading-snug">
              {p.url ? (
                <a href={p.url} target="_blank" rel="noreferrer" className="text-xs text-foreground hover:underline">{nome(p)}</a>
              ) : <span className="text-xs text-foreground">{nome(p)}</span>}
              <p className="text-[11px] leading-snug text-muted-foreground font-normal mt-0.5">{resumoParado(p)}</p>
            </li>
          ))}
        </ul>
      )}
    </HoverCardContent>
  );
}

function ListaEsperas({ titulo, itens }: { titulo: string; itens: Espera[] }) {
  return (
    <HoverCardContent align="start" className="w-[26rem] p-0 font-sans tracking-normal">
      <p className="px-4 pt-3 pb-2 text-xs font-medium text-foreground">{titulo}</p>
      {itens.length === 0 ? (
        <p className="px-4 pb-3 text-xs text-muted-foreground">Nenhuma espera.</p>
      ) : (
        <ul className="max-h-72 overflow-y-auto border-t border-border">
          {itens.map((e) => (
            <li key={e.id} className="px-4 py-2 border-b border-border last:border-0 leading-snug">
              {e.url ? (
                <a href={e.url} target="_blank" rel="noreferrer" className="text-xs text-foreground hover:underline">{nome(e)}</a>
              ) : <span className="text-xs text-foreground">{nome(e)}</span>}
              <p className="text-[11px] leading-snug text-muted-foreground font-normal mt-0.5">
                {e.aberta
                  ? `esperando há ${e.du_espera ?? 0} dias úteis · desde ${fmtData(e.inicio)}`
                  : `${e.du_espera ?? 0} dias úteis · de ${fmtData(e.inicio)} a ${fmtData(e.fim)}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </HoverCardContent>
  );
}

function Barras({ valores, fmt, max, rotulos, destaque }: {
  valores: (number | null)[]; fmt: (v: number) => string; max?: number; rotulos: string[]; destaque: number;
}) {
  const teto = max ?? Math.max(1, ...valores.map((v) => v ?? 0));
  return (
    <div className="flex items-end gap-1 h-20 mt-4" aria-hidden>
      {valores.map((v, i) => (
        <div key={i} className="flex-1 h-full flex flex-col justify-end items-center gap-1">
          <span className="text-[9px] tabular-nums text-muted-foreground">{v == null ? "" : fmt(v)}</span>
          <div
            className={cn("w-full rounded-t-sm", i === destaque ? "bg-primary" : "bg-muted")}
            style={{ height: `${v == null ? 0 : Math.max(4, (v / teto) * 100)}%` }}
          />
          <span className="text-[9px] text-muted-foreground">{rotulos[i]}</span>
        </div>
      ))}
    </div>
  );
}

function Indicador({ codigo, nome, valor, detalhe, nota, alerta, className, children }: {
  codigo: string; nome: string; valor: React.ReactNode; detalhe: string; nota?: string | null; alerta?: boolean;
  className?: string; children?: React.ReactNode;
}) {
  return (
    <section className={cn("bg-card p-5 flex flex-col", className)}>
      <div className="flex items-baseline gap-2">
        <span className="text-[11px] font-semibold text-primary">{codigo}</span>
        <h3 className="text-sm font-medium text-foreground">{nome}</h3>
      </div>
      <div className={cn("text-[34px] font-display font-semibold tabular-nums leading-none tracking-tight mt-3", alerta && "text-destructive")}>
        {valor}
      </div>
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
  const [preset, setPreset] = useState<Preset>("ano");
  const [periodo, setPeriodo] = useState(() => periodoDoPreset("ano", new Date())!);
  const { de, ate } = periodo;
  const noPeriodo = (d?: string | null) => !!d && d >= de && d <= ate;
  const escolherPreset = (v: Preset) => {
    setPreset(v);
    const p = periodoDoPreset(v, new Date());
    if (p) setPeriodo(p);
  };
  const mudarData = (campo: "de" | "ate", valor: string) => {
    if (!valor) return;
    setPreset("personalizado");
    setPeriodo((p) => {
      const novo = { ...p, [campo]: valor };
      return novo.de <= novo.ate ? novo : { de: novo.ate, ate: novo.de };
    });
  };
  const [projetosTodos, setProjetos] = useState<Projeto[]>([]);
  const [tipo, setTipo] = useState<FiltroTipo>("todos");
  const passaTipo = (p: { tipo_fluxo?: TipoFluxo | null; kickoff_em: string | null }) => tipo === "todos" || tipoDe(p) === tipo;
  const projetos = useMemo(() => projetosTodos.filter(passaTipo), [projetosTodos, tipo]);
  const [documentos, setDocumentos] = useState<Documento[]>([]);
  const [estado, setEstado] = useState<"carregando" | "ok" | string>("carregando");
  const [esperas, setEsperas] = useState<Espera[] | null>(null); // null = tabela ainda não criada
  const [baseTodos, setBase] = useState<ProjetoBase[]>([]);
  const base = useMemo(() => baseTodos.filter(passaTipo), [baseTodos, tipo]);
  const [radar, setRadar] = useState<ForaRadar[] | null>(null);
  const [verRadar, setVerRadar] = useState(false);
  const [verTodos, setVerTodos] = useState(false);
  const [filtro, setFiltro] = useState<FiltroBola>("todos");
  const escolherFiltro = (f: FiltroBola) => { setFiltro(f); if (f !== "todos") setVerTodos(true); };

  useEffect(() => {
    let vivo = true;
    (async () => {
      setEstado("carregando");
      const db = supabase as any; // tabelas novas ainda não estão nos tipos gerados
      const [p, d, w, b, r] = await Promise.all([
        db.from("vw_societario_projetos").select("*"),
        db.from("societario_documentos").select("id,projeto_nome,documento,produzido_em,esqueleto_validado,exigido,url"),
        db.from("vw_societario_esperas").select("id,projeto_gid,projeto_nome,tarefa,inicio,fim,url,aberta,du_espera"),
        db.from("societario_projetos").select("projeto_gid,projeto_nome,url,aberto_em,kickoff_em,cronograma_em,primeira_entrega_em,encerrado,pausado,com_quem,origem_com_quem,tipo_fluxo,kickoff_previsto,kickoff_prazo"),
        db.from("societario_fora_radar").select("projeto_gid,projeto_nome,url,time_nome,responsavel,tarefas_societario,tarefas_atribuidas,tarefas_documento,documentos"),
      ]);
      if (!vivo) return;
      const erro = p.error || d.error;
      if (erro) { setEstado(`erro: ${erro.message}`); return; }
      setProjetos(p.data ?? []);
      setDocumentos(d.data ?? []);
      setEsperas(w.error ? null : w.data ?? []); // sem o SQL 04, o S7 avisa em vez de quebrar a página
      setBase(b.error ? [] : b.data ?? []);
      setRadar(r.error ? null : r.data ?? []);   // sem o SQL 05, o radar não aparece
      setEstado("ok");
    })();
    return () => { vivo = false; };
  }, [versao]);

  const meses = useMemo(() => mesesEntre(de, ate), [de, ate]);
  const variosAnos = de.slice(0, 4) !== ate.slice(0, 4);
  const rotulos = meses.map((k) => {
    const [a, m] = k.split("-");
    const r = MESES[Number(m) - 1];
    return meses.length > 12 ? r.slice(0, 1).toUpperCase() : variosAnos ? `${r}/${a.slice(2)}` : r;
  });
  const destaque = meses.indexOf(iso(hoje).slice(0, 7));

  // Agrupa um indicador por mês dentro do período
  const porMes = <T,>(itens: T[], data: (x: T) => string | null, valor: (xs: T[]) => number | null) =>
    meses.map((k) => {
      const doMes = itens.filter((x) => noPeriodo(data(x)) && data(x)!.startsWith(k));
      return doMes.length ? valor(doMes) : null;
    });

  const c = useMemo(() => {
    const comKickoff = projetos.filter((p) => noPeriodo(p.kickoff_em));
    const comEntrega = projetos.filter((p) => noPeriodo(p.primeira_entrega_em) && duAteEntrega(p) != null);
    const encerrados = projetos.filter((p) => noPeriodo(p.encerrado_em) && dcAteEncerrar(p) != null);
    const docs = documentos.filter((d) => d.exigido && noPeriodo(d.produzido_em));
    const comCronograma = comKickoff.filter((p) => p.du_kickoff_cronograma != null);
    const parados = projetos
      // fluxo completo entra depois do kickoff; sem kickoff, desde a abertura
      .filter((p) => !p.encerrado && (p.kickoff_em || tipoDe(p) === "sem_kickoff") && diasParado(p) > LIMITE_PARADO)
      .sort((a, b) => diasParado(b) - diasParado(a));
    const pctEsq = (xs: Documento[]) => (xs.length ? (100 * xs.filter((d) => d.esqueleto_validado).length) / xs.length : null);
    return {
      comKickoff, comEntrega, encerrados, docs, comCronograma,
      parados: parados.filter((p) => !p.pausado),
      paradosCliente: parados.filter((p) => !p.pausado && p.com_quem === "cliente"),
      paradosWsa: parados.filter((p) => !p.pausado && p.com_quem !== "cliente"),
      pausados: parados.filter((p) => p.pausado),
      esperaPct: (() => {
        const total = encerrados.reduce((s, p) => s + (dcAteEncerrar(p) ?? 0), 0);
        const espera = encerrados.reduce((s, p) => s + (p.dias_espera_cliente ?? 0), 0);
        return total > 0 && espera > 0 ? (100 * espera) / total : null;
      })(),
      s1: media(comKickoff.map((p) => p.du_abertura_kickoff)),
      s1Meta: comKickoff.filter((p) => (p.du_abertura_kickoff ?? 99) <= META_KICKOFF).length,
      s1Mes: porMes(comKickoff, (p) => p.kickoff_em, (xs) => media(xs.map((p) => p.du_abertura_kickoff))),
      s2: media(comCronograma.map((p) => p.du_kickoff_cronograma)),
      s2Meta: comCronograma.filter((p) => (p.du_kickoff_cronograma ?? 99) <= META_CRONOGRAMA).length,
      s2Mes: porMes(comCronograma, (p) => p.kickoff_em, (xs) => media(xs.map((p) => p.du_kickoff_cronograma))),
      s3: media(comEntrega.map(duAteEntrega)),
      s3Mes: porMes(comEntrega, (p) => p.primeira_entrega_em, (xs) => media(xs.map(duAteEntrega))),
      s3SemKickoff: comEntrega.filter((p) => tipoDe(p) === "sem_kickoff").length,
      s4: pctEsq(docs),
      s4Mes: porMes(docs, (d) => d.produzido_em, pctEsq),
      s5: media(encerrados.map(dcAteEncerrar)),
      s5Mes: porMes(encerrados, (p) => p.encerrado_em, (xs) => media(xs.map(dcAteEncerrar))),
      s5SemKickoff: encerrados.filter((p) => tipoDe(p) === "sem_kickoff").length,
      semEsqueleto: docs.filter((d) => !d.esqueleto_validado).sort((a, b) => b.produzido_em.localeCompare(a.produzido_em)),
      ...(() => {
        // S7: só esperas de projetos que estão no painel
        const gids = new Set(projetos.map((p) => p.projeto_gid));
        const ws = (esperas ?? []).filter((e) => gids.has(e.projeto_gid));
        const respondidas = ws.filter((e) => !e.aberta && noPeriodo(e.fim)).sort((a, b) => (b.du_espera ?? 0) - (a.du_espera ?? 0));
        const emAberto = ws.filter((e) => e.aberta).sort((a, b) => (b.du_espera ?? 0) - (a.du_espera ?? 0));
        return {
          respondidas, emAberto,
          s7: media(respondidas.map((e) => e.du_espera)),
          s7Aberto: media(emAberto.map((e) => e.du_espera)),
          s7Mes: porMes(respondidas, (e) => e.fim, (xs) => media(xs.map((e) => e.du_espera))),
        };
      })(),
    };
  }, [projetos, documentos, esperas, de, ate, meses]);

  // S0: aderência ao fluxo — dos marcos que já deveriam existir, quantos estão no Asana
  const ader = useMemo(() => {
    const h = iso(new Date());
    const inicio = de > FLUXO_DESDE ? de : FLUXO_DESDE;
    const doPeriodo = base.filter((p) => p.aberto_em >= inicio && p.aberto_em <= ate);
    const porMarco = MARCOS.map((m) => {
      const aplicaveis = doPeriodo.filter((p) => m.aplica(p, h));
      return { ...m, total: aplicaveis.length, ok: aplicaveis.filter(m.ok).length };
    });
    const faltando = doPeriodo
      .map((p) => ({ p, falta: MARCOS.filter((m) => m.aplica(p, h) && !m.ok(p)).map((m) => m.rotulo) }))
      .filter((x) => x.falta.length)
      .sort((a, b) => b.falta.length - a.falta.length || (a.p.projeto_nome ?? "").localeCompare(b.p.projeto_nome ?? ""));
    const total = porMarco.reduce((s, m) => s + m.total, 0);
    const ok = porMarco.reduce((s, m) => s + m.ok, 0);
    const semKickoff = doPeriodo.filter((p) => tipoDe(p) === "sem_kickoff")
      .sort((a, b) => b.aberto_em.localeCompare(a.aberto_em));
    return { inicio, projetos: doPeriodo.length, porMarco, faltando, semKickoff, pct: total ? (100 * ok) / total : null, total, ok };
  }, [base, de, ate]);

  // Data de referência: kickoff (fluxo completo) ou abertura (sem kickoff e kickoff ainda não feito)
  const refData = (p: Projeto) => p.kickoff_em ?? p.aberto_em;
  const doAno = projetos
    .filter((p) => noPeriodo(refData(p)) || (!p.encerrado && refData(p) < de))
    .sort((a, b) => refData(b).localeCompare(refData(a)));
  const naTabela = doAno.filter((p) => passaFiltro(p, filtro));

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
          <Select value={tipo} onValueChange={(v) => setTipo(v as FiltroTipo)}>
            <SelectTrigger className="w-[190px]" aria-label="Tipo de projeto"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os projetos</SelectItem>
              <SelectItem value="completo">Fluxo completo (cliente novo)</SelectItem>
              <SelectItem value="sem_kickoff">Sem kickoff (pontual)</SelectItem>
            </SelectContent>
          </Select>
          <Select value={preset} onValueChange={(v) => escolherPreset(v as Preset)}>
            <SelectTrigger className="w-[170px]" aria-label="Período"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ano">Este ano</SelectItem>
              <SelectItem value="12m">Últimos 12 meses</SelectItem>
              <SelectItem value="6m">Últimos 6 meses</SelectItem>
              <SelectItem value="3m">Últimos 3 meses</SelectItem>
              <SelectItem value="mes">Este mês</SelectItem>
              {[1, 2].map((n) => {
                const a = hoje.getFullYear() - n;
                return <SelectItem key={a} value={`ano-${a}`}>{a}</SelectItem>;
              })}
              <SelectItem value="personalizado">Personalizado</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Input type="date" value={de} max={ate} onChange={(e) => mudarData("de", e.target.value)}
              className="h-9 w-[140px] text-xs" aria-label="De" />
            até
            <Input type="date" value={ate} min={de} onChange={(e) => mudarData("ate", e.target.value)}
              className="h-9 w-[140px] text-xs" aria-label="Até" />
          </div>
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
          {radar && radar.length > 0 && (
            <section className="border border-destructive/40 bg-destructive/5 rounded-lg">
              <button type="button" onClick={() => setVerRadar((v) => !v)}
                className="w-full flex items-start justify-between gap-3 px-4 py-3 text-left">
                <span>
                  <span className="text-sm font-medium text-destructive">
                    {plural(radar.length, "projeto parece ser de Societário mas está fora do time", "projetos parecem ser de Societário mas estão fora do time")} WSA - SOCIETÁRIO
                  </span>
                  <span className="block text-xs text-muted-foreground mt-0.5">
                    Por isso não entra{radar.length === 1 ? "" : "m"} em nenhum indicador. Mova para o time WSA - SOCIETÁRIO no Asana ou coloque a tag "WSA - Societário" em uma tarefa.
                  </span>
                </span>
                <ChevronDown className={cn("w-4 h-4 mt-0.5 shrink-0 transition-transform", verRadar && "rotate-180")} />
              </button>
              {verRadar && (
                <ul className="border-t border-destructive/20">
                  {radar.map((r) => (
                    <li key={r.projeto_gid} className="px-4 py-2.5 border-b border-destructive/10 last:border-0">
                      {r.url ? (
                        <a href={r.url} target="_blank" rel="noreferrer" className="text-sm text-foreground hover:underline inline-flex items-center gap-1">
                          {nome(r)}<ExternalLink className="w-3 h-3 text-muted-foreground" />
                        </a>
                      ) : <span className="text-sm text-foreground">{nome(r)}</span>}
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {[
                          r.time_nome ? `time: ${r.time_nome}` : "sem time de área",
                          r.responsavel ? `responsável: ${r.responsavel}` : null,
                          r.tarefas_atribuidas ? `${r.tarefas_societario} de ${r.tarefas_atribuidas} tarefas com o time de Societário` : null,
                          r.documentos?.length ? `documentos: ${r.documentos.join(", ")}` : null,
                        ].filter(Boolean).join(" · ")}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-px bg-border border border-border rounded-lg overflow-hidden">
            <Indicador codigo="S0" nome="Aderência ao fluxo" className="md:col-span-2 xl:col-span-3"
              alerta={ader.pct != null && ader.pct < 70}
              valor={ader.pct == null ? "—" : (
                <HoverCard openDelay={100} closeDelay={150}>
                  <HoverCardTrigger asChild>
                    <span className="cursor-help underline decoration-dotted decoration-2 underline-offset-4">{pct(ader.pct)}</span>
                  </HoverCardTrigger>
                  <HoverCardContent align="start" className="w-[26rem] p-0 font-sans tracking-normal">
                    <p className="px-4 pt-3 pb-2 text-xs font-medium text-foreground">Projetos com marco faltando no Asana</p>
                    {ader.faltando.length === 0 ? (
                      <p className="px-4 pb-3 text-xs text-muted-foreground">Nenhum: todos os marcos estão registrados.</p>
                    ) : (
                      <ul className="max-h-72 overflow-y-auto border-t border-border">
                        {ader.faltando.map(({ p, falta }) => (
                          <li key={p.projeto_gid} className="px-4 py-2 border-b border-border last:border-0 leading-snug">
                            {p.url ? (
                              <a href={p.url} target="_blank" rel="noreferrer" className="text-xs text-foreground hover:underline">{nome(p)}</a>
                            ) : <span className="text-xs text-foreground">{nome(p)}</span>}
                            <p className="text-[11px] text-muted-foreground font-normal mt-0.5">falta: {falta.join(", ")}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </HoverCardContent>
                </HoverCard>
              )}
              detalhe={ader.total
                ? `${ader.ok} de ${ader.total} marcos registrados · ${plural(ader.projetos, "projeto aberto", "projetos abertos")} desde ${fmtDataCompleta(ader.inicio)} · ${ader.faltando.length} com pendência`
                : "Nenhum projeto aberto no período"}
              nota={`Mostra quanto dá para confiar nos outros indicadores: eles leem os marcos do Asana. Cada marco só é cobrado quando já deveria existir: kickoff quando a reunião prevista passou, cronograma 3 dias depois do kickoff, 1ª entrega 4 semanas depois do kickoff (ou da abertura, sem kickoff), tarefa "Aguardando cliente" quando a bola está com o cliente. Projeto sem nenhuma tarefa de kickoff é tratado como demanda sem kickoff: não é cobrado kickoff nem cronograma. Conta projetos abertos a partir de ${fmtDataCompleta(FLUXO_DESDE)}.`}>
              {ader.total > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-3 mt-4">
                  {ader.porMarco.map((m) => (
                    <div key={m.chave}>
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="text-foreground">{m.rotulo}</span>
                        <span className="tabular-nums text-muted-foreground">{m.total ? `${m.ok}/${m.total}` : "—"}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-muted mt-1.5 overflow-hidden">
                        <div className={cn("h-full rounded-full", m.total && m.ok / m.total < 0.7 ? "bg-destructive" : "bg-primary")}
                          style={{ width: `${m.total ? (100 * m.ok) / m.total : 0}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {ader.semKickoff.length > 0 && (
                <HoverCard openDelay={100} closeDelay={150}>
                  <HoverCardTrigger asChild>
                    <p className="text-xs text-muted-foreground mt-4 cursor-help">
                      <span className="underline decoration-dotted underline-offset-2">
                        {plural(ader.semKickoff.length, "projeto tratado", "projetos tratados")} como sem kickoff
                      </span>{" "}
                      (sem nenhuma tarefa de kickoff). Se algum for cliente novo, falta criar a tarefa de kickoff no Asana.
                    </p>
                  </HoverCardTrigger>
                  <HoverCardContent align="start" className="w-[26rem] p-0 font-sans tracking-normal">
                    <p className="px-4 pt-3 pb-2 text-xs font-medium text-foreground">Projetos sem tarefa de kickoff</p>
                    <ul className="max-h-72 overflow-y-auto border-t border-border">
                      {ader.semKickoff.map((p) => (
                        <li key={p.projeto_gid} className="px-4 py-2 border-b border-border last:border-0 leading-snug">
                          {p.url ? (
                            <a href={p.url} target="_blank" rel="noreferrer" className="text-xs text-foreground hover:underline">{nome(p)}</a>
                          ) : <span className="text-xs text-foreground">{nome(p)}</span>}
                          <p className="text-[11px] text-muted-foreground font-normal mt-0.5">aberto em {fmtData(p.aberto_em)}</p>
                        </li>
                      ))}
                    </ul>
                  </HoverCardContent>
                </HoverCard>
              )}
            </Indicador>

            <Indicador codigo="S1" nome="Abertura → kickoff" valor={c.s1 == null ? "—" : `${dias(c.s1)} d`}
              detalhe={c.comKickoff.length
                ? `dias úteis em média · ${c.s1Meta} de ${plural(c.comKickoff.length, "projeto", "projetos")} dentro da meta de ${META_KICKOFF}`
                : tipo === "sem_kickoff" ? "Não se aplica a projetos sem kickoff" : "Nenhum kickoff no período"}
              nota="Da abertura do projeto no Asana (assinatura do contrato) até a reunião de kickoff.">
              <Barras valores={c.s1Mes} fmt={dias} rotulos={rotulos} destaque={destaque} />
            </Indicador>

            <Indicador codigo="S2" nome="Kickoff → cronograma macro" valor={c.s2 == null ? "—" : `${dias(c.s2)} d`}
              detalhe={c.comCronograma.length
                ? `dias úteis em média · ${c.s2Meta} de ${c.comCronograma.length} dentro da meta de ${META_CRONOGRAMA}`
                : tipo === "sem_kickoff" ? "Não se aplica a projetos sem kickoff" : "Nenhum cronograma registrado no período"}
              nota={c.comKickoff.length > c.comCronograma.length
                ? `${plural(c.comKickoff.length - c.comCronograma.length, "projeto com kickoff no período não tem", "projetos com kickoff no período não têm")} tarefa de cronograma no Asana.`
                : null}>
              <Barras valores={c.s2Mes} fmt={dias} rotulos={rotulos} destaque={destaque} />
            </Indicador>

            <Indicador codigo="S3" nome={tipo === "sem_kickoff" ? "Abertura → 1ª entrega" : tipo === "completo" ? "Kickoff → 1ª entrega" : "Até a 1ª entrega"}
              valor={c.s3 == null ? "—" : `${dias(c.s3)} d`}
              detalhe={c.comEntrega.length
                ? `dias úteis em média · ${plural(c.comEntrega.length, "projeto", "projetos")} com 1ª minuta entregue no período`
                : "Nenhuma primeira entrega no período"}
              nota={tipo === "todos" && c.s3SemKickoff
                ? `Conta do kickoff no fluxo completo e da abertura nos ${plural(c.s3SemKickoff, "projeto", "projetos")} sem kickoff.`
                : null}>
              <Barras valores={c.s3Mes} fmt={dias} rotulos={rotulos} destaque={destaque} />
            </Indicador>

            <Indicador codigo="S4" nome="Minutas com esqueleto validado" valor={pct(c.s4)}
              detalhe={c.docs.length
                ? `${c.docs.length - c.semEsqueleto.length} de ${plural(c.docs.length, "documento", "documentos")} produzidos no período`
                : "Nenhum documento produzido no período"}
              nota="Contrato social, alteração contratual, acordo de sócios, CCVQ, opção de compra/vesting e mútuo. Documentos anteriores a 15/07/2026 ficam fora.">
              <Barras valores={c.s4Mes} fmt={pct} max={100} rotulos={rotulos} destaque={destaque} />
            </Indicador>

            <Indicador codigo="S5" nome={tipo === "sem_kickoff" ? "Abertura → encerramento" : tipo === "completo" ? "Kickoff → encerramento" : "Até o encerramento"}
              valor={c.s5 == null ? "—" : `${dias(c.s5)} d`}
              detalhe={c.encerrados.length
                ? `dias corridos em média · ${plural(c.encerrados.length, "projeto encerrado", "projetos encerrados")} no período`
                : "Nenhum projeto encerrado no período"}
              nota={[
                "Encerramento = tarefa de fechamento concluída ou projeto concluído no Asana.",
                tipo === "todos" && c.s5SemKickoff ? `Nos ${plural(c.s5SemKickoff, "projeto", "projetos")} sem kickoff, conta da abertura.` : null,
                c.esperaPct != null ? `${pct(c.esperaPct)} desse tempo foi esperando o cliente (tarefas "Aguardando cliente").` : null,
              ].filter(Boolean).join(" ")}>
              <Barras valores={c.s5Mes} fmt={dias} rotulos={rotulos} destaque={destaque} />
            </Indicador>

            <Indicador codigo="S6" nome="Projetos parados hoje" alerta={c.parados.length > 0}
              valor={
                <div className="flex items-end gap-6">
                  <HoverCard openDelay={100} closeDelay={150}>
                    <HoverCardTrigger asChild>
                      <div className="cursor-help">
                        <span className="underline decoration-dotted decoration-2 underline-offset-4">{c.paradosCliente.length}</span>
                        <span className="block text-xs font-sans font-normal tracking-normal text-muted-foreground mt-1.5">aguardando cliente</span>
                      </div>
                    </HoverCardTrigger>
                    <ListaHover titulo={`Aguardando o cliente há mais de ${LIMITE_PARADO} dias úteis`} itens={c.paradosCliente} />
                  </HoverCard>
                  <HoverCard openDelay={100} closeDelay={150}>
                    <HoverCardTrigger asChild>
                      <div className="cursor-help">
                        <span className="underline decoration-dotted decoration-2 underline-offset-4">{c.paradosWsa.length}</span>
                        <span className="block text-xs font-sans font-normal tracking-normal text-muted-foreground mt-1.5">com o WSA</span>
                      </div>
                    </HoverCardTrigger>
                    <ListaHover titulo={`Com o WSA, sem tarefa concluída há mais de ${LIMITE_PARADO} dias úteis`} itens={c.paradosWsa} />
                  </HoverCard>
                </div>
              }
              detalhe={`em andamento, parados há mais de ${LIMITE_PARADO} dias úteis`}
              nota={[
                "Aguardando cliente: a última tarefa foi entrega, FUP, pedido de documentos ou envio para assinatura, ou há uma tarefa \"Aguardando cliente\" aberta no projeto.",
                c.pausados.length
                  ? `${plural(c.pausados.length, "projeto marcado", "projetos marcados")} como "em espera" no Asana não entra${c.pausados.length === 1 ? "" : "m"} na conta.`
                  : null,
              ].filter(Boolean).join(" ")} />

            <Indicador codigo="S7" nome="Tempo em aguardo do cliente" className="md:col-span-2 xl:col-span-3"
              valor={esperas == null ? "—" : (
                <div className="flex items-end gap-8">
                  <HoverCard openDelay={100} closeDelay={150}>
                    <HoverCardTrigger asChild>
                      <div className="cursor-help">
                        <span className="underline decoration-dotted decoration-2 underline-offset-4">{c.s7 == null ? "—" : `${dias(c.s7)} d`}</span>
                        <span className="block text-xs font-sans font-normal tracking-normal text-muted-foreground mt-1.5">
                          média até o cliente responder · {plural(c.respondidas.length, "espera", "esperas")} no período
                        </span>
                      </div>
                    </HoverCardTrigger>
                    <ListaEsperas titulo="Esperas respondidas no período" itens={c.respondidas} />
                  </HoverCard>
                  <HoverCard openDelay={100} closeDelay={150}>
                    <HoverCardTrigger asChild>
                      <div className="cursor-help">
                        <span className="underline decoration-dotted decoration-2 underline-offset-4">{c.s7Aberto == null ? "—" : `${dias(c.s7Aberto)} d`}</span>
                        <span className="block text-xs font-sans font-normal tracking-normal text-muted-foreground mt-1.5">
                          média das esperas em aberto hoje · {plural(c.emAberto.length, "projeto", "projetos")}
                        </span>
                      </div>
                    </HoverCardTrigger>
                    <ListaEsperas titulo="Esperando o cliente agora" itens={c.emAberto} />
                  </HoverCard>
                </div>
              )}
              detalhe={'dias úteis, do início da tarefa "Aguardando cliente" até a conclusão (cliente respondeu)'}
              nota={esperas == null
                ? "Falta rodar o SQL 04_societario_esperas.sql no Supabase para este indicador aparecer."
                : "Conta só os projetos com a tarefa \"Aguardando cliente\" no Asana. As barras mostram a média das esperas respondidas em cada mês; as em aberto contam até hoje e não entram nas barras."}>
              {esperas != null && <Barras valores={c.s7Mes} fmt={dias} rotulos={rotulos} destaque={destaque} />}
            </Indicador>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Lista<Projeto>
              titulo="Projetos parados há mais de 10 dias úteis"
              vazio="Nenhum projeto parado."
              itens={[...c.parados, ...c.pausados]}
              chave={(p) => p.projeto_gid}
              rotulo={nome}
              url={(p) => p.url}
              detalhe={(p) => (p.pausado ? `em espera no Asana · ${resumoParado(p)}` : resumoParado(p))}
            />
            <Lista<Documento>
              titulo={`Minutas sem esqueleto validado · ${fmtDataCompleta(de)} a ${fmtDataCompleta(ate)}`}
              vazio="Todas as minutas do período tiveram esqueleto validado."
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
              Marcos por projeto ({filtro === "todos" ? doAno.length : `${naTabela.length} de ${doAno.length}`})
              <ChevronDown className={cn("w-4 h-4 transition-transform", verTodos && "rotate-180")} />
            </button>
            <div className="flex flex-wrap gap-1.5 px-4 pb-3" role="group" aria-label="Filtrar projetos">
              {FILTROS.map((f) => {
                const n = doAno.filter((p) => passaFiltro(p, f.valor)).length;
                return (
                  <button key={f.valor} type="button" onClick={() => escolherFiltro(f.valor)} aria-pressed={filtro === f.valor}
                    className={cn("h-7 px-2.5 rounded-full border text-xs transition-colors",
                      filtro === f.valor ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:text-foreground")}>
                    {f.rotulo} <span className="tabular-nums opacity-70">{n}</span>
                  </button>
                );
              })}
            </div>
            {verTodos && (
              <div className="overflow-x-auto border-t border-border">
                <table className="w-full text-xs">
                  <thead className="text-muted-foreground">
                    <tr className="text-left">
                      {["Projeto", "Fluxo", "Abertura", "Kickoff", "Cronograma", "1ª entrega", "Assinatura", "Encerramento", "Com quem", "Tarefa \"Aguardando cliente\"", "Parado"].map((h) => (
                        <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {naTabela.length === 0 && (
                      <tr className="border-t border-border"><td colSpan={11} className="px-3 py-3 text-muted-foreground">Nenhum projeto neste filtro.</td></tr>
                    )}
                    {naTabela.map((p) => (
                      <tr key={p.projeto_gid} className="border-t border-border">
                        <td className="px-3 py-2">
                          {p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="hover:underline">{nome(p)}</a> : nome(p)}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{tipoDe(p) === "completo" ? "Completo" : "Sem kickoff"}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtData(p.aberto_em)}</td>
                        <td className="px-3 py-2 tabular-nums">
                          {tipoDe(p) === "sem_kickoff" ? "não se aplica"
                            : p.kickoff_em ? fmtData(p.kickoff_em) : p.kickoff_prazo ? `previsto ${fmtData(p.kickoff_prazo)}` : "—"}
                        </td>
                        <td className="px-3 py-2 tabular-nums">{fmtData(p.cronograma_em)}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtData(p.primeira_entrega_em)}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtData(p.assinatura_em)}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtData(p.encerrado_em)}</td>
                        <td className="px-3 py-2">
                          {p.encerrado ? "—" : p.pausado ? "em espera" : p.com_quem === "cliente" ? "Cliente" : "WSA"}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {!ativo(p) ? "—"
                            : p.origem_com_quem === "marcador" ? `aberta desde ${fmtData(p.aguardando_desde)}`
                            : p.com_quem === "cliente" ? <span className="text-destructive">falta criar</span>
                            : "—"}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {p.encerrado ? "—" : `${diasParado(p)} d úteis`}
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
