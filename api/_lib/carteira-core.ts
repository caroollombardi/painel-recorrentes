// Lógica pura da Carteira de projetos: transforma um projeto do Asana e suas tarefas pendentes em uma linha do painel.
// Fica separada da rota para poder ser testada sem chamar o Asana.

export interface CarProjeto {
  gid: string;
  name: string;
  completed?: boolean;
  archived?: boolean;
  created_at?: string | null;
  permalink_url?: string | null;
  owner?: { gid?: string; name: string } | null;
  team?: { gid?: string; name: string } | null;
  current_status_update?: { status_type?: string | null } | null;
}

export interface CarTarefa {
  gid: string;
  name: string;
  completed?: boolean;
  due_on: string | null;
  assignee: { gid?: string; name: string } | null;
}

export type Situacao = "atrasado" | "em_dia" | "aguardando" | "sem_data" | "sem_tarefa" | "em_espera";

export interface LinhaCarteira {
  projeto_gid: string;
  cliente: string;
  demanda: string;
  url: string | null;
  contrato: string | null;
  area: string | null;
  continuo: boolean;
  fora_portfolio: boolean;
  dono: string | null;
  dono_saiu: boolean;
  situacao: Situacao;
  pendentes: number;
  atrasadas: number;
  atraso_desde: string | null;
  proxima: string | null;
  proxima_data: string | null;
  com_quem: string | null;
  com_quem_saiu: boolean;
  criado_em: string | null;
}

export const normalizar = (s: string): string =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();

const CONTRATOS = [
  "Mensal", "Ato", "Tabela", "Hora Fixa", "Êxito", "Ato com Êxito", "Fixo com Êxito", "Tabela com CAP",
  "On Demand com CAP", "On Demand", "CAP", "Franquia", "Sem contrato", "Pró-Bono",
];
const CONTRATO_POR_NOME = new Map(CONTRATOS.map((c) => [normalizar(c), c]));

// Projetos que não terminam: controle de demandas, cronograma e consultivo
const CONTINUO_RE = /gest[ãa]o de demandas?|cronograma\s*$|consultivo/i;
// A próxima tarefa é esperar alguém responder
const ESPERA_RE = /\bfups?\b|follow[\s-]?up|aguardando/i;
// Projetos internos e de prospecção ("WSA - …") e modelos ("[NOME DO CLIENTE] - …")
const INTERNO_RE = /^\s*(wsa\b|\[)/i;

// \s antes e depois do traço, para não quebrar "Pró-Bono" nem "Pre-deal"
const partes = (nome: string) => nome.replace(/\s+/g, " ").trim().split(/\s+[-–]\s+/);

export const ehInterno = (nome: string) => INTERNO_RE.test(nome);

/** Projeto fora do portfólio CLIENTES, mas no padrão "CLIENTE - Demanda - Contrato" (cliente em maiúsculas). */
export function clientePeloNome(nome: string): string | null {
  if (ehInterno(nome)) return null;
  const p = partes(nome);
  if (p.length < 3 || !CONTRATO_POR_NOME.has(normalizar(p[p.length - 1]))) return null;
  return p[0] === p[0].toUpperCase() ? p[0] : null;
}

export function lerNome(nome: string, cliente: string): { demanda: string; contrato: string | null; continuo: boolean } {
  const p = partes(nome);
  const contrato = p.length > 1 ? CONTRATO_POR_NOME.get(normalizar(p[p.length - 1])) ?? null : null;
  const corpo = contrato ? p.slice(0, -1) : p;
  let demanda = corpo.join(" - ");
  if (corpo.length > 1) {
    const prefixo = normalizar(corpo[0]);
    const cli = normalizar(cliente);
    const resto = corpo.slice(1).join(" - ");
    // "ACME" em ACME TECNOLOGIA ou em GRUPO (ACME): tira o prefixo. "ACME G200" em ACME: mantém a unidade.
    // Prefixo diferente do cliente (ex.: outra marca do grupo) fica inteiro.
    if (cli === prefixo || cli.startsWith(`${prefixo} `) || cli.includes(`(${prefixo})`)) demanda = resto;
    else if (prefixo.startsWith(`${cli} `)) demanda = `${corpo[0].slice(cliente.length).trim()} - ${resto}`;
  }
  return { demanda, contrato, continuo: CONTINUO_RE.test(corpo.join(" - ")) };
}

export function areaDoTime(time?: string | null): string | null {
  const t = normalizar(time ?? "").replace(/^WSA - /, "");
  return ({ SOCIETARIO: "Societário", CONTRATOS: "Contratos", CONTENCIOSO: "Contencioso", ADMINISTRATIVO: "Administrativo" } as Record<string, string>)[t] ?? null;
}

export function linhaDaCarteira(
  p: CarProjeto, tarefas: CarTarefa[], cliente: string, hoje: string,
  saiu: (pessoa: { gid?: string; name: string }) => boolean, foraPortfolio = false,
): LinhaCarteira {
  const abertas = tarefas.filter((t) => !t.completed);
  const comData = abertas.filter((t) => t.due_on).sort((a, b) => a.due_on!.localeCompare(b.due_on!));
  const atrasadas = comData.filter((t) => t.due_on! < hoje);
  const proxima = comData[0] ?? abertas[0] ?? null; // se há atraso, a mais atrasada vem primeiro

  const situacao: Situacao =
    p.current_status_update?.status_type === "on_hold" ? "em_espera"
      : !abertas.length ? "sem_tarefa"
        : atrasadas.length ? "atrasado"
          : !comData.length ? "sem_data"
            : ESPERA_RE.test(comData[0].name) ? "aguardando" : "em_dia";

  return {
    projeto_gid: p.gid,
    cliente: cliente.replace(/\s+/g, " ").trim(),
    ...lerNome(p.name, cliente.trim()),
    url: p.permalink_url ?? null,
    area: areaDoTime(p.team?.name),
    fora_portfolio: foraPortfolio,
    dono: p.owner?.name ?? null,
    dono_saiu: !!p.owner && saiu(p.owner),
    situacao,
    pendentes: abertas.length,
    atrasadas: atrasadas.length,
    atraso_desde: atrasadas[0]?.due_on ?? null,
    proxima: proxima?.name.trim() ?? null,
    proxima_data: proxima?.due_on ?? null,
    com_quem: proxima?.assignee?.name ?? null,
    com_quem_saiu: !!proxima?.assignee && saiu(proxima.assignee),
    criado_em: p.created_at?.slice(0, 10) ?? null,
  };
}

/** Dia (no fuso do escritório) da última tarefa concluída. Nulo: nenhuma no período lido. */
export function ultimoAvanco(tarefas: { completed?: boolean; completed_at?: string | null }[]): string | null {
  const ultima = tarefas.filter((t) => t.completed && t.completed_at).map((t) => t.completed_at!).sort().at(-1);
  return ultima ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(ultima)) : null;
}

/** Contagens do dia, para a curva de evolução. Só projetos pontuais: os contínuos nunca encerram. */
export function resumoDoDia(linhas: LinhaCarteira[]) {
  const p = linhas.filter((l) => !l.continuo);
  const n = (f: (l: LinhaCarteira) => boolean) => p.filter(f).length;
  return {
    abertos: p.length,
    clientes: new Set(p.map((l) => l.cliente)).size,
    atrasados: n((l) => l.situacao === "atrasado"),
    sem_dono: n((l) => !l.dono || l.dono_saiu),
    parados: n((l) => l.situacao === "sem_tarefa" || l.situacao === "sem_data"),
    aguardando: n((l) => l.situacao === "aguardando"),
  };
}
