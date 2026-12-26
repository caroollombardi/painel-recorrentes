import { Fragment, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronRight, Download, Search, X } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/layout/AppShell";
import { Acao, Aviso, CEL, dataHora, Escolha, Externo, FOCO, LINHA, Numero, Tabela, Titulo, TITULO } from "@/components/minimal";
import { proximosPrazos, RECORTE, semDono } from "@/lib/carteira-resumo";
import { diaDaSemana, hojeSP } from "@/lib/datas";
import { nomeCurto } from "@/lib/nomes";
import { paraRedistribuir, pessoasDaCarteira } from "@/lib/redistribuir";
import { cn } from "@/lib/utils";
import { useCarteiraData, type ProjetoCarteira, type Situacao } from "@/hooks/use-carteira-data";

const SITUACAO: Record<Situacao, string> = {
  atrasado: "Atrasado", sem_data: "Tarefas sem data", sem_tarefa: "Sem tarefa pendente",
  aguardando: "Aguardando retorno", em_dia: "Em dia", em_espera: "Em espera",
};

// "Sem data" e "sem tarefa" são a mesma pergunta: está parado?
const FAIXAS: { id: string; rotulo: string; tem: (p: ProjetoCarteira) => boolean }[] = [
  { id: "atrasado", rotulo: "Atrasado", tem: (p) => p.situacao === "atrasado" },
  { id: "parado", rotulo: "Parado", tem: (p) => p.situacao === "sem_data" || p.situacao === "sem_tarefa" },
  { id: "aguardando", rotulo: "Aguardando retorno", tem: (p) => p.situacao === "aguardando" },
  { id: "em_dia", rotulo: "Em dia", tem: (p) => p.situacao === "em_dia" },
  { id: "em_espera", rotulo: "Em espera", tem: (p) => p.situacao === "em_espera" },
];
// Estas cortam as faixas de outro jeito: um projeto sem dono também está atrasado, parado ou em dia
const RECORTES: typeof FAIXAS = [
  { id: "sem_dono", rotulo: "Sem dono", tem: semDono },
  { id: "atrasado_sem_ninguem", rotulo: "Atrasado e sem ninguém", tem: RECORTE.atrasadoSemNinguem },
  { id: "sem_dono_nem_ninguem", rotulo: "Sem dono e sem ninguém", tem: RECORTE.semDonoNemNinguem },
];
const SITUACOES = [...FAIXAS, ...RECORTES];

const SEM_DONO = "Sem responsável";
const REDEFINIR = "A redefinir";
const NAO_INFORMADO = "Não informado";
const TOP = 8;

const donoDe = (p: ProjetoCarteira) => (!p.dono ? SEM_DONO : p.dono_saiu ? REDEFINIR : p.dono);
// Projeto sem tarefa pendente não está com ninguém: fica fora do gráfico de pessoas
const pessoaDe = (p: ProjetoCarteira) => (!p.pendentes ? null : !p.com_quem ? SEM_DONO : p.com_quem_saiu ? REDEFINIR : p.com_quem);
const areaDe = (p: ProjetoCarteira) => p.area ?? NAO_INFORMADO;
const contratoDe = (p: ProjetoCarteira) => p.contrato ?? NAO_INFORMADO;

const curto = (n: string) => ([SEM_DONO, REDEFINIR, NAO_INFORMADO].includes(n) ? n : nomeCurto(n));
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** "FUP - CLIENTE - Projeto" vira "FUP": cliente e projeto já estão na mesma linha. */
export function passoCurto(tarefa: string, cliente: string, demanda: string): string {
  const jaDito = norm(`${cliente} ${demanda}`);
  const partes = tarefa.trim().split(/\s+[-–]\s+/);
  return partes.filter((x) => !jaDito.includes(norm(x))).join(" - ") || tarefa.trim();
}
const dataBR = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const diasDesde = (d: string) => Math.max(0, Math.round((Date.parse(hojeSP()) - Date.parse(d)) / 864e5));

/** Dias desde a última tarefa concluída. Nulo enquanto o Asana não foi lido. */
const semAvancoHa = (p: ProjetoCarteira) => (p.avanco_em ? diasDesde(p.avanco_em) : null);
const AVISAR_APOS = 15; // com menos dias que isso, a linha não menciona

interface Filtros {
  busca: string; situacao: string; cliente: string; pessoa: string; area: string; contrato: string; semAvanco: string;
  /** Dia do próximo passo, AAAA-MM-DD. */
  dia: string;
  tipo: "pontuais" | "continuos" | "todos";
}
const VAZIO: Filtros = { busca: "", situacao: "", cliente: "", pessoa: "", area: "", contrato: "", semAvanco: "", dia: "", tipo: "pontuais" };

function passa(p: ProjetoCarteira, f: Filtros, exceto?: keyof Filtros): boolean {
  const usa = (k: keyof Filtros) => k !== exceto && !!f[k];
  if (f.tipo !== "todos" && p.continuo !== (f.tipo === "continuos")) return false;
  if (usa("situacao") && !SITUACOES.find((x) => x.id === f.situacao)?.tem(p)) return false;
  if (usa("dia") && p.proxima_data !== f.dia) return false;
  if (usa("cliente") && p.cliente !== f.cliente) return false;
  if (usa("pessoa") && pessoaDe(p) !== f.pessoa) return false;
  if (usa("area") && areaDe(p) !== f.area) return false;
  if (usa("contrato") && contratoDe(p) !== f.contrato) return false;
  if (usa("semAvanco") && (semAvancoHa(p) ?? -1) < Number(f.semAvanco)) return false;
  if (usa("busca") && !norm(`${p.cliente} ${p.demanda}`).includes(norm(f.busca.trim()))) return false;
  return true;
}

/** Os próximos dias com projeto marcado, com quantos são. O dia escolhido aparece mesmo que já tenha passado. */
function opcoesDeDia(ps: ProjetoCarteira[], escolhido: string): [string, string, number][] {
  const dias = proximosPrazos(ps, hojeSP(), 60).map((d) => [d.dia, diaDaSemana(d.dia), d.n] as [string, string, number]);
  return !escolhido || dias.some(([d]) => d === escolhido) ? dias : [[escolhido, diaDaSemana(escolhido), ps.filter((p) => p.proxima_data === escolhido).length], ...dias];
}

interface Barra { nome: string; total: number; faixas: number[] }

function agrupar(ps: ProjetoCarteira[], chave: (p: ProjetoCarteira) => string | null): Barra[] {
  const m = new Map<string, Barra>();
  for (const p of ps) {
    const nome = chave(p);
    if (!nome) continue;
    if (!m.has(nome)) m.set(nome, { nome, total: 0, faixas: FAIXAS.map(() => 0) });
    const b = m.get(nome)!;
    b.total++;
    b.faixas[FAIXAS.findIndex((f) => f.tem(p))]++;
  }
  return [...m.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));
}

export default function CarteiraDashboard() {
  const { projetos, historico, carregando, erro, faltaTabela } = useCarteiraData();
  // Atalhos vindos do Início: /carteira?situacao=atrasado e /carteira?dia=2027-01-08
  const [parametros] = useSearchParams();
  const [f, setF] = useState<Filtros>(() => {
    const situacao = parametros.get("situacao") ?? "", dia = parametros.get("dia") ?? "";
    return { ...VAZIO, situacao: SITUACOES.some((x) => x.id === situacao) ? situacao : "", dia: /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : "" };
  });
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  // Quem vem do Início por um dia ou pelos projetos sem ninguém quer ver quais são: a lista já chega aberta
  const [todosAbertos, setTodosAbertos] = useState(!!f.dia || f.situacao.endsWith("_ninguem"));

  const mudar = (parte: Partial<Filtros>) => setF((v) => ({ ...v, ...parte }));
  const alternar = (campo: "situacao" | "cliente" | "pessoa" | "area" | "contrato", valor: string) =>
    setF((v) => ({ ...v, [campo]: v[campo] === valor ? "" : valor }));

  // Cada visual ignora o próprio filtro: assim dá para comparar e trocar a seleção
  const v = useMemo(() => {
    const sem = (k?: keyof Filtros) => projetos.filter((p) => passa(p, f, k));
    const base = sem("situacao");
    const n = (t: (p: ProjetoCarteira) => boolean) => base.filter(t).length;
    return {
      total: base.length,
      clientes: new Set(base.map((p) => p.cliente)).size,
      atrasados: n(FAIXAS[0].tem), parados: n(FAIXAS[1].tem), aguardando: n(FAIXAS[2].tem), semDono: n(semDono),
      porCliente: agrupar(sem("cliente"), (p) => p.cliente),
      porPessoa: agrupar(sem("pessoa"), pessoaDe),
      dias: opcoesDeDia(sem("dia"), f.dia),
      lista: sem(),
    };
  }, [projetos, f]);

  const grupos = useMemo(() => {
    const m = new Map<string, ProjetoCarteira[]>();
    for (const p of v.lista) m.set(p.cliente, [...(m.get(p.cliente) ?? []), p]);
    const atrasados = (ps: ProjetoCarteira[]) => ps.filter(FAIXAS[0].tem).length;
    return [...m.entries()]
      .map(([cliente, ps]) => ({
        cliente, atrasados: atrasados(ps), semDono: ps.filter(semDono).length,
        projetos: [...ps].sort((a, b) =>
          (f.semAvanco ? (a.avanco_em ?? "").localeCompare(b.avanco_em ?? "") : 0)
          || (a.atraso_desde ?? "9999").localeCompare(b.atraso_desde ?? "9999")
          || (a.proxima_data ?? "9999").localeCompare(b.proxima_data ?? "9999")
          || a.demanda.localeCompare(b.demanda, "pt-BR")),
      }))
      .sort((a, b) => (f.semAvanco ? (a.projetos[0].avanco_em ?? "").localeCompare(b.projetos[0].avanco_em ?? "") : 0)
        || b.atrasados - a.atrasados || b.projetos.length - a.projetos.length || a.cliente.localeCompare(b.cliente, "pt-BR"));
  }, [v.lista, f.semAvanco]);

  const continuos = projetos.filter((p) => p.continuo).length;
  const fora = [...new Set(projetos.filter((p) => p.fora_portfolio).map((p) => p.cliente))].sort();
  // A leitura mais antiga: se uma parte ficou para trás, a data mostrada é a dela
  const lidoEm = projetos.length ? projetos.reduce((m, p) => (p.sincronizado_em < m ? p.sincronizado_em : m), projetos[0].sincronizado_em) : null;
  const opcoes = (chave: (p: ProjetoCarteira) => string | null) =>
    [...new Set(projetos.map(chave))].filter((x): x is string => !!x).sort((a, b) => a.localeCompare(b, "pt-BR")).map((x) => [x, curto(x)] as [string, string]);
  // Mostra quantos projetos cada um tem com os outros filtros ligados
  const comTotal = (barras: Barra[], rotulo: (n: string) => string = (n) => n) =>
    [...barras].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((b) => [b.nome, rotulo(b.nome), b.total] as [string, string, number]);
  const filtrando = JSON.stringify(f) !== JSON.stringify(VAZIO);
  const expandido = (c: string) => todosAbertos || abertos.has(c) || !!f.cliente || !!f.semAvanco || f.busca.trim().length > 2;

  const abrir = (c: string) => {
    const novo = todosAbertos ? new Set(grupos.map((g) => g.cliente)) : new Set(abertos);
    if (novo.has(c)) novo.delete(c); else novo.add(c);
    setTodosAbertos(false);
    setAbertos(novo);
  };

  const exportar = async () => {
    const XLSX = await import("xlsx");
    const linhas = grupos.flatMap((g) => g.projetos).map((p) => ({
      Cliente: p.cliente, Projeto: p.demanda, Contrato: p.contrato ?? "", Área: p.area ?? "",
      Situação: SITUACAO[p.situacao], "Dias sem avanço": semAvancoHa(p) ?? "", "Tarefas pendentes": p.pendentes, "Tarefas atrasadas": p.atrasadas,
      "Próximo passo": p.proxima ?? "", Data: dataBR(p.proxima_data), "Com quem": pessoaDe(p) ?? "",
      "Dono do projeto": donoDe(p), Link: p.url ?? "",
    }));
    const ws = XLSX.utils.json_to_sheet(linhas);
    ws["!cols"] = [30, 46, 16, 14, 20, 10, 10, 10, 50, 12, 24, 24, 40].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Projetos em aberto");
    XLSX.writeFile(wb, `WSA - Carteira de projetos - ${hojeSP()}.xlsx`);
  };

  return (
    <AppShell>
      <div className="max-w-[1120px] mx-auto pt-4 pb-10 space-y-10">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h1 className={TITULO}>Carteira de projetos</h1>
            <p role="status" className="text-[13px] text-muted-foreground mt-1.5">
              {lidoEm && `Asana, ${dataHora(lidoEm)}`}
            </p>
          </div>
          <div className="flex gap-5">
            {projetos.length > 0 && <Acao icone={Download} onClick={exportar} disabled={!v.lista.length}>Excel</Acao>}
          </div>
        </header>

        {faltaTabela ? (
          <Aviso>A tabela da carteira ainda não existe no banco. Rode o arquivo <b>supabase/sql/07_carteira_projetos.sql</b> no SQL Editor do Supabase e recarregue esta página.</Aviso>
        ) : erro && <Aviso>{erro}</Aviso>}

        {carregando ? (
          <p className="text-sm text-muted-foreground py-16 text-center">Carregando…</p>
        ) : !projetos.length ? (
          !erro && <p className="text-sm text-muted-foreground py-16 text-center">Nenhum projeto carregado. Clique em Atualizar na tela inicial.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-8 gap-y-6">
              <Numero rotulo="Em aberto" valor={v.total} ajuda={`Projetos de ${plural(v.clientes, "cliente", "clientes")}`}
                ativo={!f.situacao} onClick={() => mudar({ situacao: "" })} />
              <Numero rotulo="Atrasados" valor={v.atrasados} ajuda="Têm tarefa com data vencida" alerta
                ativo={f.situacao === "atrasado"} onClick={() => alternar("situacao", "atrasado")} />
              <Numero rotulo="Sem dono" valor={v.semDono} ajuda="Sem responsável, ou com quem saiu do escritório"
                ativo={f.situacao === "sem_dono"} onClick={() => alternar("situacao", "sem_dono")} />
              <Numero rotulo="Parados" valor={v.parados} ajuda="Sem próximo passo com data"
                ativo={f.situacao === "parado"} onClick={() => alternar("situacao", "parado")} />
              <Numero rotulo="Aguardando retorno" valor={v.aguardando} ajuda="O próximo passo é um FUP, no prazo"
                ativo={f.situacao === "aguardando"} onClick={() => alternar("situacao", "aguardando")} />
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border pb-2">
              <label className="flex items-center gap-2 flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-muted-foreground shrink-0" />
                <input value={f.busca} onChange={(e) => mudar({ busca: e.target.value })} placeholder="Buscar" aria-label="Buscar cliente ou projeto"
                  className="w-full h-8 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none" />
              </label>
              <Escolha rotulo="Situação" valor={f.situacao} onChange={(x) => mudar({ situacao: x })}
                opcoes={SITUACOES.map((x) => [x.id, x.rotulo])} />
              <Escolha rotulo="Prazo" valor={f.dia} onChange={(x) => mudar({ dia: x })} opcoes={v.dias} />
              <Escolha rotulo="Pessoa" valor={f.pessoa} onChange={(x) => mudar({ pessoa: x })} opcoes={comTotal(v.porPessoa, curto)} />
              <Escolha rotulo="Cliente" valor={f.cliente} onChange={(x) => mudar({ cliente: x })} opcoes={comTotal(v.porCliente)} />
              <Escolha rotulo="Área" valor={f.area} onChange={(x) => mudar({ area: x })} opcoes={opcoes(areaDe)} />
              <Escolha rotulo="Contrato" valor={f.contrato} onChange={(x) => mudar({ contrato: x })} opcoes={opcoes(contratoDe)} />
              {projetos.some((p) => p.avanco_em) && (
                <Escolha rotulo="Sem avanço" valor={f.semAvanco} onChange={(x) => mudar({ semAvanco: x })}
                  opcoes={[["15", "Há 15 dias ou mais"], ["30", "Há 30 dias ou mais"], ["60", "Há 60 dias ou mais"], ["90", "Há 90 dias ou mais"]]} />
              )}
              <Escolha rotulo="Contínuos" valor={f.tipo === "pontuais" ? "" : f.tipo} onChange={(x) => mudar({ tipo: (x || "pontuais") as Filtros["tipo"] })}
                vazio="Sem contínuos" opcoes={[["todos", "Com contínuos"], ["continuos", "Só contínuos"]]} />
              {filtrando && <Acao icone={X} onClick={() => setF(VAZIO)}>Limpar</Acao>}
            </div>

            {!v.lista.length ? (
              <p role="status" className="text-sm text-muted-foreground py-12 text-center">
                Nenhum projeto com esses filtros.{" "}
                <button onClick={() => setF(VAZIO)} className="text-foreground underline underline-offset-4 decoration-primary">Limpar filtros</button>
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-16 gap-y-10 items-start">
                  <Barras titulo="Clientes" barras={v.porCliente} ativo={f.cliente} onClick={(x) => alternar("cliente", x)} />
                  <Barras titulo="Próximo passo com" barras={v.porPessoa} ativo={f.pessoa} onClick={(x) => alternar("pessoa", x)} rotulo={curto} />
                </div>

                {historico.length > 1 && (
                  <section>
                    <Titulo>Evolução</Titulo>
                    <p className="sr-only">Projetos pontuais em aberto e atrasados, um retrato por dia. Não muda com os filtros.</p>
                    <div className="h-[140px] mt-3">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={historico} margin={{ left: -24, right: 8, top: 4 }}>
                          <XAxis dataKey="dia" tickFormatter={(d: string) => dataBR(d).slice(0, 5)} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} minTickGap={32} />
                          <YAxis allowDecimals={false} tickCount={3} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                          <Tooltip labelFormatter={(d: string) => dataBR(d)} contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" }} />
                          <Line dataKey="abertos" name="Em aberto" stroke="hsl(var(--foreground))" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                          <Line dataKey="atrasados" name="Atrasados" stroke="hsl(var(--destructive))" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </section>
                )}

                <Redistribuir projetos={projetos} />

                <section>
                  <div className="flex items-baseline justify-between gap-4 pb-2 border-b border-border">
                    <Titulo>Projetos <span aria-live="polite" className="font-normal text-muted-foreground">{v.lista.length}</span></Titulo>
                    <button onClick={() => { setTodosAbertos(!todosAbertos); setAbertos(new Set()); }} className="text-[13px] text-muted-foreground hover:text-foreground transition-colors">
                      {todosAbertos ? "Recolher" : "Abrir todos"}
                    </button>
                  </div>
                  {grupos.map((g) => (
                    <Fragment key={g.cliente}>
                      <button onClick={() => abrir(g.cliente)} aria-expanded={expandido(g.cliente)}
                        className="group w-full flex items-center gap-3 py-3 text-left border-b border-border/60">
                        <ChevronRight className={cn("w-3.5 h-3.5 shrink-0 text-muted-foreground transition-transform", expandido(g.cliente) && "rotate-90")} />
                        <span className="text-sm text-foreground flex-1 min-w-0 truncate group-hover:underline underline-offset-4 decoration-border">{g.cliente}</span>
                        {g.atrasados > 0 && <span className="text-[13px] text-destructive dark:text-red-400 whitespace-nowrap">{plural(g.atrasados, "atrasado", "atrasados")}</span>}
                        <span className="text-[13px] tabular-nums text-muted-foreground w-8 text-right">{g.projetos.length}</span>
                      </button>
                      {expandido(g.cliente) && <Projetos projetos={g.projetos} />}
                    </Fragment>
                  ))}
                </section>
              </>
            )}

            <details className="text-[13px] text-muted-foreground">
              <summary className="cursor-pointer hover:text-foreground w-fit">Como os números são calculados</summary>
              <ul className="mt-3 space-y-1.5 max-w-[75ch]">
                <li>Entram os projetos não concluídos do portfólio CLIENTES. Prospecção e projetos internos ficam fora.</li>
                <li>Atrasado: tem ao menos uma tarefa pendente com data vencida. O prazo do projeto não é usado.</li>
                <li>Parado: não tem tarefa pendente, ou nenhuma das pendentes tem data.</li>
                <li>Sem avanço: dias desde a última tarefa concluída no projeto. Se nenhuma foi concluída no último ano, conta da criação.</li>
                <li>Aguardando retorno: a próxima tarefa tem "FUP" ou "Aguardando" no nome e está no prazo.</li>
                <li>Em espera: o projeto está com esse status no Asana, mesmo que tenha tarefa vencida.</li>
                <li>Sem dono: o projeto não tem responsável no Asana, ou está com alguém marcado como inativo em Configurações, Equipe. Conta junto com as outras situações.</li>
                <li>Sem ninguém: o próximo passo não tem responsável ou está com quem saiu do escritório, ou o projeto não tem tarefa pendente.</li>
                <li>Prazo: o dia do próximo passo, que é a tarefa pendente com a data mais próxima.</li>
                <li>Contínuos ({continuos}): "Gestão de Demandas", "Cronograma" e "Consultivo". Ficam à parte porque não encerram.</li>
                {fora.length > 0 && <li>Clientes com projeto aberto fora do portfólio CLIENTES: {fora.join(", ")}.</li>}
              </ul>
            </details>
          </>
        )}
      </div>
    </AppShell>
  );
}

/** Quem deveria assumir o que ficou com quem saiu. A troca é feita no Asana. */
function Redistribuir({ projetos }: { projetos: ProjetoCarteira[] }) {
  const [de, setDe] = useState("");
  const itens = useMemo(() => paraRedistribuir(projetos, de), [projetos, de]);
  const sairam = useMemo(() => paraRedistribuir(projetos).length, [projetos]);
  const exportar = async () => {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(itens.map(({ projeto: p, papeis, sugestao }) => ({
      Cliente: p.cliente, Projeto: p.demanda, Área: p.area ?? "", Dono: p.dono ?? "", "Próximo passo com": p.com_quem ?? "",
      "O que trocar": papeis.join(" e "), Sugestão: sugestao?.nome ?? "", "Novo responsável": "", Situação: SITUACAO[p.situacao], Link: p.url ?? "",
    })));
    ws["!cols"] = [30, 46, 14, 28, 28, 22, 28, 28, 20, 40].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Redistribuir");
    XLSX.writeFile(wb, `WSA - Projetos para redistribuir - ${hojeSP()}.xlsx`);
  };
  return (
    <details>
      <summary className="cursor-pointer w-fit text-sm text-foreground hover:underline underline-offset-4 decoration-border">
        <span className="font-display font-semibold">Redistribuir</span>{" "}
        <span className="text-muted-foreground">{plural(sairam, "projeto", "projetos")} com quem saiu</span>
      </summary>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6">
        <Escolha rotulo="De quem" valor={de} vazio="De quem já saiu" onChange={setDe} opcoes={pessoasDaCarteira(projetos).map(([n, total]) => [n, curto(n), total])} />
        {itens.length > 0 && <Acao icone={Download} onClick={exportar}>Excel</Acao>}
      </div>
      {!itens.length ? <p className="text-sm text-muted-foreground py-3">Nenhum projeto para redistribuir.</p> : (
        <Tabela rolar colunas={["Projeto", "O que trocar", "Sugestão"]}>
          {itens.map(({ projeto: p, papeis, sugestao }) => (
            <tr key={p.projeto_gid} className={LINHA}>
              <td className={CEL}><Externo href={p.url}>{p.demanda}</Externo><span className="block text-xs text-muted-foreground">{p.cliente}</span></td>
              <td className={cn(CEL, "text-muted-foreground")}>
                {papeis.join(" e ")}
                {!de && <span className="block text-xs">{curto((papeis.includes("dono") ? p.dono : p.com_quem) ?? "")}</span>}
              </td>
              <td className={CEL}>
                {sugestao ? <>{curto(sugestao.nome)}<span className="block text-xs text-muted-foreground">já atua em {plural(sugestao.projetos, "projeto", "projetos")} do cliente</span></>
                  : <span className="text-muted-foreground">ninguém mais no cliente</span>}
              </td>
            </tr>
          ))}
        </Tabela>
      )}
    </details>
  );
}

/** Barra única: o comprimento é o total, e só a parte atrasada tem cor. */
function Barras({ titulo, barras, ativo, onClick, rotulo = (x) => x }: {
  titulo: string; barras: Barra[]; ativo: string; onClick: (nome: string) => void; rotulo?: (nome: string) => string;
}) {
  const [tudo, setTudo] = useState(false);
  const maior = Math.max(1, ...barras.map((b) => b.total));
  const visiveis = tudo ? barras : barras.filter((b, i) => i < TOP || b.nome === ativo);
  return (
    <section className="min-w-0">
      <Titulo>{titulo}</Titulo>
      <div className="mt-3">
        {visiveis.map((b) => {
          const detalhe = FAIXAS.map((x, i) => (b.faixas[i] ? `${x.rotulo}: ${b.faixas[i]}` : "")).filter(Boolean).join(" · ");
          return (
            <button key={b.nome} onClick={() => onClick(b.nome)} aria-pressed={ativo === b.nome} title={detalhe}
              aria-label={`${rotulo(b.nome)}, ${plural(b.total, "projeto", "projetos")}. ${detalhe}`}
              className={cn("group w-full grid grid-cols-[minmax(0,150px)_1fr_28px] items-center gap-4 py-1.5 text-left transition-opacity", FOCO, ativo && ativo !== b.nome && "opacity-40")}>
              <span className="text-[13px] text-foreground truncate group-hover:underline underline-offset-4 decoration-border">{rotulo(b.nome)}</span>
              <span className="flex h-1.5" aria-hidden>
                <span className="bg-destructive dark:bg-red-400" style={{ width: `${(b.faixas[0] / maior) * 100}%` }} />
                <span className="bg-foreground/20" style={{ width: `${((b.total - b.faixas[0]) / maior) * 100}%` }} />
              </span>
              <span className="text-[13px] tabular-nums text-right text-muted-foreground">{b.total}</span>
            </button>
          );
        })}
      </div>
      {barras.length > TOP && (
        <button onClick={() => setTudo(!tudo)} className="mt-2 text-[13px] text-muted-foreground hover:text-foreground transition-colors">
          {tudo ? "Ver menos" : `Ver todos (${barras.length})`}
        </button>
      )}
    </section>
  );
}

function Projetos({ projetos }: { projetos: ProjetoCarteira[] }) {
  return (
    <ul className="border-b border-border/60 pb-3">
      {projetos.map((p) => {
        const pessoa = pessoaDe(p);
        const parado = semAvancoHa(p);
        const semPessoa = pessoa === SEM_DONO || pessoa === REDEFINIR;
        return (
          <li key={p.projeto_gid} className="grid grid-cols-1 md:grid-cols-[minmax(0,5fr)_minmax(0,5fr)_minmax(0,2fr)_84px] gap-x-6 gap-y-0.5 pl-[26px] py-2.5 text-[13px]">
            <div className="min-w-0">
              {p.url && /^https:\/\//.test(p.url)
                ? <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-foreground hover:underline underline-offset-4 decoration-primary">{p.demanda}</a>
                : <span className="text-foreground">{p.demanda}</span>}
              <span className="block text-muted-foreground">{[p.area, p.contrato, semDono(p) ? "sem dono" : `dono: ${curto(donoDe(p))}`].filter(Boolean).join(" · ")}</span>
            </div>
            <div className="min-w-0 text-muted-foreground">
              {p.situacao === "em_espera" && <span className="block text-foreground">Em espera</span>}
              {p.proxima ? <span title={p.proxima}>{passoCurto(p.proxima, p.cliente, p.demanda)}</span> : SITUACAO[p.situacao]}
              {p.pendentes > 1 && ` (+${p.pendentes - 1})`}
              {parado !== null && parado >= AVISAR_APOS && <span className="block" title={`Última tarefa concluída em ${dataBR(p.avanco_em)}`}>sem avanço há {parado} dias</span>}
            </div>
            <div className="text-muted-foreground">{pessoa && (semPessoa ? <span className="italic">{pessoa}</span> : curto(pessoa))}</div>
            <div className={cn("md:text-right tabular-nums whitespace-nowrap", p.atraso_desde ? "text-destructive dark:text-red-400" : "text-muted-foreground")}
              title={p.atraso_desde ? `Atrasado há ${plural(diasDesde(p.atraso_desde), "dia", "dias")}` : undefined}>
              {p.proxima_data ? dataBR(p.proxima_data).replace(/\/20(\d\d)$/, "/$1") : p.proxima ? "sem data" : ""}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
