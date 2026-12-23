import { Fragment, useMemo, useState } from "react";
import { ChevronRight, Download, RefreshCw, Search, X } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/layout/AppShell";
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

const SEM_DONO = "Sem responsável";
const REDEFINIR = "A redefinir";
const NAO_INFORMADO = "Não informado";
const TOP = 8;

const semDono = (p: ProjetoCarteira) => !p.dono || p.dono_saiu;
const donoDe = (p: ProjetoCarteira) => (!p.dono ? SEM_DONO : p.dono_saiu ? REDEFINIR : p.dono);
// Projeto sem tarefa pendente não está com ninguém: fica fora do gráfico de pessoas
const pessoaDe = (p: ProjetoCarteira) => (!p.pendentes ? null : !p.com_quem ? SEM_DONO : p.com_quem_saiu ? REDEFINIR : p.com_quem);
const areaDe = (p: ProjetoCarteira) => p.area ?? NAO_INFORMADO;
const contratoDe = (p: ProjetoCarteira) => p.contrato ?? NAO_INFORMADO;

const curto = (n: string) => ([SEM_DONO, REDEFINIR, NAO_INFORMADO].includes(n) ? n : n.split(" ").slice(0, 2).join(" "));
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** "FUP - CLIENTE - Projeto" vira "FUP": cliente e projeto já estão na mesma linha. */
export function passoCurto(tarefa: string, cliente: string, demanda: string): string {
  const jaDito = norm(`${cliente} ${demanda}`);
  const partes = tarefa.trim().split(/\s+[-–]\s+/);
  return partes.filter((x) => !jaDito.includes(norm(x))).join(" - ") || tarefa.trim();
}
const dataBR = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const diasDesde = (d: string) => Math.max(0, Math.round((Date.parse(hojeSP()) - Date.parse(d)) / 864e5));

interface Filtros {
  busca: string; situacao: string; cliente: string; pessoa: string; area: string; contrato: string;
  tipo: "pontuais" | "continuos" | "todos";
}
const VAZIO: Filtros = { busca: "", situacao: "", cliente: "", pessoa: "", area: "", contrato: "", tipo: "pontuais" };

function passa(p: ProjetoCarteira, f: Filtros, exceto?: keyof Filtros): boolean {
  const usa = (k: keyof Filtros) => k !== exceto && !!f[k];
  if (f.tipo !== "todos" && p.continuo !== (f.tipo === "continuos")) return false;
  if (usa("situacao")) {
    const faixa = FAIXAS.find((x) => x.id === f.situacao);
    if (f.situacao === "sem_dono" ? !semDono(p) : !faixa?.tem(p)) return false;
  }
  if (usa("cliente") && p.cliente !== f.cliente) return false;
  if (usa("pessoa") && pessoaDe(p) !== f.pessoa) return false;
  if (usa("area") && areaDe(p) !== f.area) return false;
  if (usa("contrato") && contratoDe(p) !== f.contrato) return false;
  if (usa("busca") && !norm(`${p.cliente} ${p.demanda}`).includes(norm(f.busca.trim()))) return false;
  return true;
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
  const { projetos, historico, carregando, erro, faltaTabela, atualizando, resultado, atualizar } = useCarteiraData();
  const [f, setF] = useState<Filtros>(VAZIO);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [todosAbertos, setTodosAbertos] = useState(false);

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
          (a.atraso_desde ?? "9999").localeCompare(b.atraso_desde ?? "9999")
          || (a.proxima_data ?? "9999").localeCompare(b.proxima_data ?? "9999")
          || a.demanda.localeCompare(b.demanda, "pt-BR")),
      }))
      .sort((a, b) => b.atrasados - a.atrasados || b.projetos.length - a.projetos.length || a.cliente.localeCompare(b.cliente, "pt-BR"));
  }, [v.lista]);

  const continuos = projetos.filter((p) => p.continuo).length;
  const fora = [...new Set(projetos.filter((p) => p.fora_portfolio).map((p) => p.cliente))].sort();
  // A leitura mais antiga: se uma parte ficou para trás, a data mostrada é a dela
  const lidoEm = projetos.length ? projetos.reduce((m, p) => (p.sincronizado_em < m ? p.sincronizado_em : m), projetos[0].sincronizado_em) : null;
  const opcoes = (chave: (p: ProjetoCarteira) => string | null) =>
    [...new Set(projetos.map(chave))].filter((x): x is string => !!x).sort((a, b) => a.localeCompare(b, "pt-BR")).map((x) => [x, curto(x)] as [string, string]);
  const filtrando = JSON.stringify(f) !== JSON.stringify(VAZIO);
  const expandido = (c: string) => todosAbertos || abertos.has(c) || !!f.cliente || f.busca.trim().length > 2;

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
      Situação: SITUACAO[p.situacao], "Tarefas pendentes": p.pendentes, "Tarefas atrasadas": p.atrasadas,
      "Próximo passo": p.proxima ?? "", Data: dataBR(p.proxima_data), "Com quem": pessoaDe(p) ?? "",
      "Dono do projeto": donoDe(p), Link: p.url ?? "",
    }));
    const ws = XLSX.utils.json_to_sheet(linhas);
    ws["!cols"] = [30, 46, 16, 14, 20, 10, 10, 50, 12, 24, 24, 40].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Projetos em aberto");
    XLSX.writeFile(wb, `WSA - Carteira de projetos - ${hojeSP()}.xlsx`);
  };

  return (
    <AppShell>
      <div className="max-w-[1120px] mx-auto pt-4 pb-10 space-y-10">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h1 className="text-2xl font-display font-semibold tracking-tight text-foreground">Carteira de projetos</h1>
            <p role="status" className="text-[13px] text-muted-foreground mt-1.5">
              {atualizando ? `${atualizando} Pode levar até 1 minuto.`
                : resultado ?? (lidoEm && `Asana, ${new Date(lidoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`)}
            </p>
          </div>
          <div className="flex gap-5">
            {projetos.length > 0 && <Acao icone={Download} onClick={exportar} disabled={!v.lista.length}>Excel</Acao>}
            <Acao icone={RefreshCw} onClick={atualizar} disabled={!!atualizando || faltaTabela} girando={!!atualizando}>Atualizar</Acao>
          </div>
        </header>

        {faltaTabela ? (
          <Aviso>A tabela da carteira ainda não existe no banco. Rode o arquivo <b>supabase/sql/07_carteira_projetos.sql</b> no SQL Editor do Supabase e recarregue esta página.</Aviso>
        ) : erro && <Aviso>{erro}</Aviso>}

        {carregando ? (
          <p className="text-sm text-muted-foreground py-16 text-center">Carregando…</p>
        ) : !projetos.length ? (
          !erro && !atualizando && <p className="text-sm text-muted-foreground py-16 text-center">Nenhum projeto carregado. Clique em Atualizar para ler o Asana.</p>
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
                opcoes={[...FAIXAS.map((x) => [x.id, x.rotulo] as [string, string]), ["sem_dono", "Sem dono"]]} />
              <Escolha rotulo="Pessoa" valor={f.pessoa} onChange={(x) => mudar({ pessoa: x })} opcoes={opcoes(pessoaDe)} />
              <Escolha rotulo="Cliente" valor={f.cliente} onChange={(x) => mudar({ cliente: x })} opcoes={[...new Set(projetos.map((p) => p.cliente))].sort((a, b) => a.localeCompare(b, "pt-BR")).map((x) => [x, x])} />
              <Escolha rotulo="Área" valor={f.area} onChange={(x) => mudar({ area: x })} opcoes={opcoes(areaDe)} />
              <Escolha rotulo="Contrato" valor={f.contrato} onChange={(x) => mudar({ contrato: x })} opcoes={opcoes(contratoDe)} />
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
                <li>Aguardando retorno: a próxima tarefa tem "FUP" ou "Aguardando" no nome e está no prazo.</li>
                <li>Em espera: o projeto está com esse status no Asana, mesmo que tenha tarefa vencida.</li>
                <li>Sem dono: o projeto não tem responsável no Asana, ou está com alguém marcado como inativo em Configurações, Equipe. Conta junto com as outras situações.</li>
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

const FOCO = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-4 focus-visible:ring-offset-background rounded-sm";

function Titulo({ children }: { children: React.ReactNode }) {
  return <h2 className="text-sm font-display font-semibold text-foreground">{children}</h2>;
}

function Aviso({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="text-sm text-foreground border-l-2 border-destructive pl-3">{children}</p>;
}

function Acao({ icone: Icone, girando, children, ...props }: {
  icone: typeof X; girando?: boolean; children: React.ReactNode; onClick: () => void; disabled?: boolean;
}) {
  return (
    <button {...props} className={cn("inline-flex items-center gap-1.5 h-8 text-[13px] font-medium text-foreground hover:text-primary disabled:text-muted-foreground disabled:pointer-events-none transition-colors", FOCO)}>
      <Icone className={cn("w-3.5 h-3.5", girando && "animate-spin")} />{children}
    </button>
  );
}

function Numero({ rotulo, valor, ajuda, ativo, alerta, onClick }: {
  rotulo: string; valor: number; ajuda: string; ativo: boolean; alerta?: boolean; onClick: () => void;
}) {
  return (
    <button onClick={onClick} aria-pressed={ativo} title={ajuda} className={cn("group text-left", FOCO)}>
      <span className={cn("block text-[34px] font-display font-semibold tabular-nums leading-none tracking-tight", alerta && valor > 0 ? "text-destructive dark:text-red-400" : "text-foreground")}>{valor}</span>
      <span className={cn("inline-block text-[13px] mt-2 pb-1 border-b-2 transition-colors",
        ativo ? "text-foreground border-primary" : "text-muted-foreground border-transparent group-hover:text-foreground")}>{rotulo}</span>
    </button>
  );
}

/** Seletor sem caixa. Vazio mostra só o nome do filtro; escolhido, o valor fica em destaque. */
function Escolha({ rotulo, valor, vazio = rotulo, opcoes, onChange }: {
  rotulo: string; valor: string; vazio?: string; opcoes: [string, string][]; onChange: (v: string) => void;
}) {
  const texto = valor ? opcoes.find(([id]) => id === valor)?.[1] ?? valor : vazio;
  return (
    <label className="relative inline-flex items-center gap-1 h-8 text-[13px] cursor-pointer rounded-sm focus-within:ring-2 focus-within:ring-primary/50 focus-within:ring-offset-4 focus-within:ring-offset-background">
      <span aria-hidden className={cn("max-w-[150px] truncate border-b-2", valor ? "text-foreground font-medium border-primary" : "text-muted-foreground border-transparent")}>{texto}</span>
      <ChevronRight aria-hidden className="w-3 h-3 rotate-90 text-muted-foreground" />
      <select value={valor} onChange={(e) => onChange(e.target.value)} aria-label={rotulo} className="absolute inset-0 w-full opacity-0 cursor-pointer text-foreground bg-card">
        <option value="">{valor ? "Todos" : vazio}</option>
        {opcoes.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
      </select>
    </label>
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
