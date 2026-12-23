import { Fragment, useMemo, useState } from "react";
import {
  AlertTriangle, ChevronRight, ChevronDown, ChevronsUpDown, Download, FolderOpen, Hourglass, PauseCircle, RefreshCw, Search, UserX, X,
} from "lucide-react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend, CartesianGrid } from "recharts";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCarteiraData, type ProjetoCarteira, type Situacao } from "@/hooks/use-carteira-data";

const SITUACAO: Record<Situacao, { rotulo: string; cor: string }> = {
  atrasado: { rotulo: "Atrasado", cor: "bg-destructive" },
  sem_data: { rotulo: "Tarefas sem data", cor: "bg-warning" },
  sem_tarefa: { rotulo: "Sem tarefa pendente", cor: "bg-warning" },
  aguardando: { rotulo: "Aguardando retorno", cor: "bg-chart-outros" },
  em_dia: { rotulo: "Em dia", cor: "bg-success" },
  em_espera: { rotulo: "Em espera", cor: "bg-foreground/20" },
};

// Faixas das barras: "sem data" e "sem tarefa" são a mesma pergunta (está parado?)
const FAIXAS: { id: string; rotulo: string; cor: string; tem: (p: ProjetoCarteira) => boolean }[] = [
  { id: "atrasado", rotulo: "Atrasado", cor: "bg-destructive", tem: (p) => p.situacao === "atrasado" },
  { id: "parado", rotulo: "Parado", cor: "bg-warning", tem: (p) => p.situacao === "sem_data" || p.situacao === "sem_tarefa" },
  { id: "aguardando", rotulo: "Aguardando retorno", cor: "bg-chart-outros", tem: (p) => p.situacao === "aguardando" },
  { id: "em_dia", rotulo: "Em dia", cor: "bg-success", tem: (p) => p.situacao === "em_dia" },
  { id: "em_espera", rotulo: "Em espera", cor: "bg-foreground/20", tem: (p) => p.situacao === "em_espera" },
];

const SEM_DONO = "Sem responsável";
const REDEFINIR = "A redefinir";
const NAO_INFORMADO = "Não informado";
const TOP = 12;

const semDono = (p: ProjetoCarteira) => !p.dono || p.dono_saiu;
const donoDe = (p: ProjetoCarteira) => (!p.dono ? SEM_DONO : p.dono_saiu ? REDEFINIR : p.dono);
// Projeto sem tarefa pendente não está com ninguém: fica fora do gráfico de pessoas
const pessoaDe = (p: ProjetoCarteira) => (!p.pendentes ? null : !p.com_quem ? SEM_DONO : p.com_quem_saiu ? REDEFINIR : p.com_quem);
const areaDe = (p: ProjetoCarteira) => p.area ?? NAO_INFORMADO;
const contratoDe = (p: ProjetoCarteira) => p.contrato ?? NAO_INFORMADO;

const curto = (n: string) => ([SEM_DONO, REDEFINIR, NAO_INFORMADO].includes(n) ? n : n.split(" ").slice(0, 2).join(" "));
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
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
      porArea: agrupar(sem("area"), areaDe),
      porContrato: agrupar(sem("contrato"), contratoDe),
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
  const filtrando = JSON.stringify(f) !== JSON.stringify(VAZIO);
  // Todo filtro ativo aparece por escrito: os feitos clicando em uma barra não têm caixa de seleção
  const ativos = ([
    ["busca", f.busca.trim() && `Busca: ${f.busca.trim()}`],
    ["situacao", f.situacao && `Situação: ${f.situacao === "sem_dono" ? "Sem dono" : FAIXAS.find((x) => x.id === f.situacao)?.rotulo}`],
    ["cliente", f.cliente && `Cliente: ${f.cliente}`],
    ["pessoa", f.pessoa && `Com quem: ${curto(f.pessoa)}`],
    ["area", f.area && `Área: ${f.area}`],
    ["contrato", f.contrato && `Contrato: ${f.contrato}`],
  ] as ["busca" | "situacao" | "cliente" | "pessoa" | "area" | "contrato", string][]).filter(([, texto]) => texto);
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
      Situação: SITUACAO[p.situacao].rotulo, "Tarefas pendentes": p.pendentes, "Tarefas atrasadas": p.atrasadas,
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
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-display font-semibold text-foreground">Carteira de projetos</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Projetos em aberto de todos os clientes, e onde cada um precisa de ação</p>
            {lidoEm && (
              <p className="text-xs text-muted-foreground mt-1">
                Fonte: Asana, lido em {new Date(lidoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            {projetos.length > 0 && (
              <Button variant="outline" size="sm" onClick={exportar} disabled={!v.lista.length}><Download /> Excel</Button>
            )}
            <Button size="sm" onClick={atualizar} disabled={!!atualizando || faltaTabela}>
              <RefreshCw className={cn(atualizando && "animate-spin")} /> {atualizando ? "Atualizando" : "Atualizar"}
            </Button>
          </div>
        </div>

        {atualizando && <p role="status" className="text-sm text-muted-foreground">{atualizando} Pode levar até 1 minuto.</p>}
        {!atualizando && resultado && <p role="status" className="text-sm text-foreground bg-success/10 border border-success/30 rounded-lg p-3">{resultado}{ativos.length > 0 && " A página está mostrando só parte deles, por causa dos filtros."}</p>}
        {faltaTabela ? (
          <Aviso>A tabela da carteira ainda não existe no banco. Rode o arquivo <b>supabase/sql/07_carteira_projetos.sql</b> no SQL Editor do Supabase e recarregue esta página.</Aviso>
        ) : erro && <Aviso>{erro}</Aviso>}

        {carregando ? (
          <div className="flex justify-center py-20"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>
        ) : !projetos.length ? (
          !erro && !atualizando && (
            <div className="bg-card rounded-xl border border-border p-10 text-center">
              <p className="text-sm font-medium text-foreground">Nenhum projeto carregado ainda</p>
              <p className="text-sm text-muted-foreground mt-1">Clique em Atualizar para ler os projetos em aberto no Asana.</p>
            </div>
          )
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <Indicador icone={FolderOpen} rotulo="Em aberto" valor={v.total} apoio={`de ${plural(v.clientes, "cliente", "clientes")}`}
                ativo={!f.situacao} onClick={() => mudar({ situacao: "" })} />
              <Indicador icone={AlertTriangle} rotulo="Atrasados" valor={v.atrasados} apoio="têm tarefa com data vencida" alerta
                ativo={f.situacao === "atrasado"} onClick={() => alternar("situacao", "atrasado")} />
              <Indicador icone={UserX} rotulo="Sem dono" valor={v.semDono} apoio="sem responsável ou com quem saiu"
                ativo={f.situacao === "sem_dono"} onClick={() => alternar("situacao", "sem_dono")} />
              <Indicador icone={PauseCircle} rotulo="Parados" valor={v.parados} apoio="sem próximo passo com data"
                ativo={f.situacao === "parado"} onClick={() => alternar("situacao", "parado")} />
              <Indicador icone={Hourglass} rotulo="Aguardando retorno" valor={v.aguardando} apoio="próximo passo é um FUP, no prazo"
                ativo={f.situacao === "aguardando"} onClick={() => alternar("situacao", "aguardando")} />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input value={f.busca} onChange={(e) => mudar({ busca: e.target.value })} placeholder="Buscar cliente ou projeto" aria-label="Buscar cliente ou projeto"
                  className="w-full pl-9 pr-3 h-9 rounded-lg border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
              </label>
              <Escolha rotulo="Situação" valor={f.situacao} vazio="Todas as situações" onChange={(x) => mudar({ situacao: x })}
                opcoes={[...FAIXAS.map((x) => [x.id, x.rotulo] as [string, string]), ["sem_dono", "Sem dono"]]} />
              <Escolha rotulo="Com quem está" valor={f.pessoa} vazio="Qualquer pessoa" onChange={(x) => mudar({ pessoa: x })}
                opcoes={[...new Set(projetos.map(pessoaDe))].filter((x): x is string => !!x).sort((a, b) => a.localeCompare(b, "pt-BR")).map((x) => [x, curto(x)])} />
              <Escolha rotulo="Tipo de projeto" valor={f.tipo} onChange={(x) => mudar({ tipo: x as Filtros["tipo"] })}
                opcoes={[["pontuais", "Só pontuais"], ["continuos", "Só contínuos"], ["todos", "Pontuais e contínuos"]]} />
              {filtrando && <Button variant="ghost" size="sm" onClick={() => setF(VAZIO)}><X /> Limpar</Button>}
            </div>

            {ativos.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-[13px]">
                <span className="text-muted-foreground">Filtros ativos:</span>
                {ativos.map(([campo, texto]) => (
                  <button key={campo} onClick={() => mudar({ [campo]: "" })} aria-label={`Remover filtro ${texto}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-primary/50 bg-primary/10 px-3 py-1 text-foreground hover:bg-primary/20 transition-colors">
                    {texto}<X className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            )}

            {!v.lista.length && (
              <div role="status" className="bg-card rounded-xl border border-primary/50 p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-foreground">Nenhum projeto combina com os filtros escolhidos</p>
                  <p className="text-sm text-muted-foreground mt-0.5">A carteira tem {plural(projetos.length, "projeto", "projetos")} em aberto, contando os contínuos. Remova um filtro acima ou limpe todos para ver.</p>
                </div>
                <Button size="sm" onClick={() => setF(VAZIO)}>Limpar filtros</Button>
              </div>
            )}

            <div className="bg-card rounded-xl border border-border px-4 py-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
              {FAIXAS.map((x) => <span key={x.id} className="inline-flex items-center gap-1.5"><i className={cn("w-2.5 h-2.5 rounded-[3px]", x.cor)} />{x.rotulo}</span>)}
              <span className="sm:ml-auto">Clique em uma barra para filtrar a página</span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
              <Barras titulo="Projetos por cliente" sub="Quem concentra mais projetos em aberto" barras={v.porCliente} ativo={f.cliente} onClick={(x) => alternar("cliente", x)} />
              <Barras titulo="Com quem está o próximo passo" sub="Pelo responsável da próxima tarefa de cada projeto" barras={v.porPessoa} ativo={f.pessoa} onClick={(x) => alternar("pessoa", x)} rotulo={curto} />
              <Barras titulo="Por área" barras={v.porArea} ativo={f.area} onClick={(x) => alternar("area", x)} />
              <Barras titulo="Por tipo de contrato" barras={v.porContrato} ativo={f.contrato} onClick={(x) => alternar("contrato", x)} max={6} />
            </div>

            {historico.length > 1 && (
              <section className="bg-card rounded-xl border border-border p-4">
                <h2 className="text-sm font-display font-semibold text-foreground">Evolução</h2>
                <p className="text-xs text-muted-foreground mb-3">Projetos pontuais, um retrato por dia. Não muda com os filtros.</p>
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={historico} margin={{ left: -18, right: 12, top: 4 }}>
                      <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                      <XAxis dataKey="dia" tickFormatter={(d: string) => dataBR(d).slice(0, 5)} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} minTickGap={24} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
                      <Tooltip labelFormatter={(d: string) => dataBR(d)} contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" }} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Line dataKey="abertos" name="Em aberto" stroke="hsl(var(--foreground))" strokeWidth={2} dot={false} isAnimationActive={false} />
                      <Line dataKey="atrasados" name="Atrasados" stroke="hsl(var(--destructive))" strokeWidth={2} dot={false} isAnimationActive={false} />
                      <Line dataKey="sem_dono" name="Sem dono" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} isAnimationActive={false} />
                      <Line dataKey="parados" name="Parados" stroke="hsl(var(--warning))" strokeWidth={2} dot={false} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </section>
            )}

            <section className="bg-card rounded-xl border border-border overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-display font-semibold text-foreground">Projetos por cliente, em detalhe</h2>
                  <p className="text-xs text-muted-foreground mt-0.5" aria-live="polite">
                    Mostrando {plural(v.lista.length, "projeto", "projetos")} de {plural(grupos.length, "cliente", "clientes")}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => { setTodosAbertos(!todosAbertos); setAbertos(new Set()); }}>
                  <ChevronsUpDown /> {todosAbertos ? "Recolher todos" : "Abrir todos"}
                </Button>
              </div>
              {!grupos.length ? (
                <p className="p-6 text-sm text-muted-foreground text-center">Nenhum projeto com esses filtros.</p>
              ) : grupos.map((g) => (
                <Fragment key={g.cliente}>
                  <button onClick={() => abrir(g.cliente)} aria-expanded={expandido(g.cliente)}
                    className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left border-b border-border hover:bg-muted/40 transition-colors">
                    {expandido(g.cliente) ? <ChevronDown className="w-4 h-4 text-primary shrink-0" /> : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
                    <span className="text-sm font-medium text-foreground">{g.cliente}</span>
                    <span className="text-xs text-muted-foreground">{plural(g.projetos.length, "projeto", "projetos")}</span>
                    {g.atrasados > 0 && <span className="text-xs font-medium text-destructive">{plural(g.atrasados, "atrasado", "atrasados")}</span>}
                    {g.semDono > 0 && <span className="text-xs text-muted-foreground">{g.semDono} sem dono</span>}
                  </button>
                  {expandido(g.cliente) && <Projetos projetos={g.projetos} />}
                </Fragment>
              ))}
            </section>

            <details className="text-sm text-muted-foreground">
              <summary className="cursor-pointer font-medium text-foreground">Como cada número é calculado</summary>
              <ul className="list-disc pl-5 mt-2 space-y-1">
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

function Aviso({ children }: { children: React.ReactNode }) {
  return <div role="alert" className="p-3 rounded-lg border border-warning/40 bg-warning/10 text-sm text-foreground">{children}</div>;
}

function Indicador({ icone: Icone, rotulo, valor, apoio, ativo, alerta, onClick }: {
  icone: typeof FolderOpen; rotulo: string; valor: number; apoio: string; ativo: boolean; alerta?: boolean; onClick: () => void;
}) {
  return (
    <button onClick={onClick} aria-pressed={ativo}
      className={cn("flex flex-col justify-start bg-card rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
        ativo ? "border-primary ring-1 ring-primary" : "border-border hover:border-primary/60")}>
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Icone className="w-3.5 h-3.5 shrink-0" />{rotulo}</span>
      <span className={cn("block text-[30px] font-display font-semibold tabular-nums leading-none tracking-tight mt-2", alerta && valor > 0 ? "text-destructive" : "text-foreground")}>{valor}</span>
      <span className="block text-xs text-muted-foreground mt-1.5">{apoio}</span>
    </button>
  );
}

function Escolha({ rotulo, valor, vazio, opcoes, onChange }: {
  rotulo: string; valor: string; vazio?: string; opcoes: [string, string][]; onChange: (v: string) => void;
}) {
  return (
    <select value={valor} onChange={(e) => onChange(e.target.value)} aria-label={rotulo}
      className="h-9 max-w-[200px] rounded-lg border border-border bg-card px-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30">
      {vazio && <option value="">{vazio}</option>}
      {opcoes.map(([id, texto]) => <option key={id} value={id}>{texto}</option>)}
    </select>
  );
}

function Barras({ titulo, sub, barras, ativo, onClick, rotulo = (x) => x, max = TOP }: {
  titulo: string; sub?: string; barras: Barra[]; ativo: string; onClick: (nome: string) => void; rotulo?: (nome: string) => string; max?: number;
}) {
  const [tudo, setTudo] = useState(false);
  const maior = Math.max(1, ...barras.map((b) => b.total));
  const visiveis = tudo ? barras : barras.filter((b, i) => i < max || b.nome === ativo);
  return (
    <section className="bg-card rounded-xl border border-border p-4 min-w-0">
      <h2 className="text-sm font-display font-semibold text-foreground">{titulo}</h2>
      {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
      <div className="mt-3 space-y-0.5">
        {!barras.length && <p className="text-sm text-muted-foreground py-4">Nada para mostrar com esses filtros.</p>}
        {visiveis.map((b) => {
          const detalhe = FAIXAS.map((x, i) => (b.faixas[i] ? `${x.rotulo}: ${b.faixas[i]}` : "")).filter(Boolean).join(" · ");
          return (
            <button key={b.nome} onClick={() => onClick(b.nome)} aria-pressed={ativo === b.nome} title={`${rotulo(b.nome)} — ${detalhe}`}
              aria-label={`${rotulo(b.nome)}, ${plural(b.total, "projeto", "projetos")}. ${detalhe}`}
              className={cn("w-full grid grid-cols-[minmax(0,132px)_1fr_28px] items-center gap-3 px-1.5 py-1 rounded-md text-left transition-colors hover:bg-muted/60",
                ativo === b.nome && "bg-primary/10", ativo && ativo !== b.nome && "opacity-50")}>
              <span className="text-[13px] text-foreground truncate">{rotulo(b.nome)}</span>
              <span className="flex gap-0.5 h-3.5" aria-hidden>
                {FAIXAS.map((x, i) => b.faixas[i] > 0 && <span key={x.id} className={cn("rounded-[3px] min-w-[3px]", x.cor)} style={{ width: `${(b.faixas[i] / maior) * 100}%` }} />)}
              </span>
              <span className="text-[13px] font-medium tabular-nums text-right text-foreground">{b.total}</span>
            </button>
          );
        })}
      </div>
      {barras.length > max && (
        <button onClick={() => setTudo(!tudo)} className="mt-2 ml-1.5 text-xs font-medium text-muted-foreground hover:text-foreground underline underline-offset-4">
          {tudo ? "Mostrar menos" : `Ver todos (${barras.length})`}
        </button>
      )}
    </section>
  );
}

function Projetos({ projetos }: { projetos: ProjetoCarteira[] }) {
  return (
    <div className="overflow-x-auto border-b border-border bg-muted/20">
      <table className="w-full text-[13px] min-w-[820px]">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="font-medium py-2 pl-11 pr-3 w-[28%]">Projeto</th><th className="font-medium py-2 pr-3">Situação</th>
            <th className="font-medium py-2 pr-3 w-[28%]">Próximo passo</th><th className="font-medium py-2 pr-3">Data</th>
            <th className="font-medium py-2 pr-3">Com quem</th><th className="font-medium py-2 pr-4">Dono do projeto</th>
          </tr>
        </thead>
        <tbody>
          {projetos.map((p) => {
            const pessoa = pessoaDe(p);
            const semPessoa = pessoa === SEM_DONO || pessoa === REDEFINIR;
            return (
              <tr key={p.projeto_gid} className="border-t border-border/70 align-top">
                <td className="py-2 pl-11 pr-3">
                  {p.url && /^https:\/\//.test(p.url)
                    ? <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-foreground underline decoration-border underline-offset-4 hover:decoration-primary">{p.demanda}</a>
                    : p.demanda}
                  <span className="block text-xs text-muted-foreground">{[p.area, p.contrato].filter(Boolean).join(" · ")}</span>
                </td>
                <td className="py-2 pr-3 whitespace-nowrap"><span className="inline-flex items-center gap-1.5"><i className={cn("w-2 h-2 rounded-full", SITUACAO[p.situacao].cor)} />{SITUACAO[p.situacao].rotulo}</span></td>
                <td className="py-2 pr-3">{p.proxima}{p.pendentes > 1 && <span className="block text-xs text-muted-foreground">+ {plural(p.pendentes - 1, "pendente", "pendentes")}</span>}</td>
                <td className={cn("py-2 pr-3 whitespace-nowrap tabular-nums", p.atraso_desde && "text-destructive")}>
                  {dataBR(p.proxima_data)}
                  {p.atraso_desde && <span className="block text-xs">há {plural(diasDesde(p.atraso_desde), "dia", "dias")}</span>}
                </td>
                <td className={cn("py-2 pr-3 whitespace-nowrap", semPessoa && "text-destructive")}>{pessoa && curto(pessoa)}</td>
                <td className={cn("py-2 pr-4 whitespace-nowrap", semDono(p) && "text-destructive")}>{curto(donoDe(p))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
