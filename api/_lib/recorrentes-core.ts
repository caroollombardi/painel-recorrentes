// Cálculo dos clientes recorrentes, sem acesso a rede (testado em src/test/recorrentes-core.test.ts).
// Valor-hora e contratos vêm do cadastro (Configurações), pela vigência na data de cada tarefa.

export interface Vigencia { vigencia_inicio: string; vigencia_fim: string | null }
export interface Pessoa { nome: string; apelidos: string[] | null; equipe_taxas: (Vigencia & { valor_hora: number | string })[] }
export interface ClienteCadastro {
  nome: string; apelidos: string[] | null; ativo: boolean;
  cliente_contratos: (Vigencia & { valor_mensal: number | string; valor_credito: number | string })[];
}
export interface TarefaFeita { taskId: string; taskName: string; cliente: string; pessoa: string; minutos: number; concluidaEm: string }
export interface TarefaPrevista { taskId: string; taskName: string; cliente: string; pessoa: string; minutos: number | null; prazo: string }

export const norm = (s: string) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Data AAAA-MM-DD no fuso do escritório. */
export const diaSP = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(d));
export const mesAnterior = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
};
export const ultimoDia = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
};

export const vigenteEm = <T extends Vigencia>(lista: T[] | null | undefined, dia: string): T | null =>
  (lista ?? []).find((v) => v.vigencia_inicio <= dia && (!v.vigencia_fim || v.vigencia_fim >= dia)) ?? null;

/** Contrato que vale no mês: o do último dia (ou de hoje); se o cliente saiu no meio, o último que valeu no mês. */
export function contratoNoMes(c: ClienteCadastro, mes: string, ate: string) {
  return vigenteEm(c.cliente_contratos, ate)
    ?? [...(c.cliente_contratos ?? [])].filter((v) => v.vigencia_inicio <= ate && (!v.vigencia_fim || v.vigencia_fim >= `${mes}-01`))
      .sort((a, b) => b.vigencia_inicio.localeCompare(a.vigencia_inicio))[0] ?? null;
}

/**
 * De quais clientes é o projeto "CLIENTE - Demanda". Nome igual vence; senão, um precisa começar pelo outro
 * com palavra inteira ("SUPLOS" e "SUPLOS (ALMOX)"), e fica o nome mais longo.
 */
export function clientesDoProjeto(projeto: string, clientes: { nome: string; chaves: string[] }[]): string[] {
  const p = norm(projeto.split(" - ")[0]);
  if (!p) return [];
  const comeca = (a: string, b: string) => a.startsWith(b) && !/[A-Z0-9]/.test(a[b.length] ?? " ");
  const achados = clientes.flatMap((c) => {
    if (c.chaves.includes(p)) return [{ nome: c.nome, peso: 1000 }];
    const peso = Math.max(0, ...c.chaves.map((k) => (comeca(p, k) ? 500 + k.length : comeca(k, p) ? p.length : 0)));
    return peso ? [{ nome: c.nome, peso }] : [];
  });
  const maior = Math.max(0, ...achados.map((x) => x.peso));
  return achados.filter((x) => x.peso === maior).map((x) => x.nome);
}

export function progressoDoMes(mes: string, hoje: string) {
  const totalDays = Number(ultimoDia(mes).slice(8));
  const currentDay = hoje.slice(0, 7) === mes ? Number(hoje.slice(8, 10)) : hoje > mes ? totalDays : 0;
  return { currentDay, totalDays, percentElapsed: Math.round((currentDay / totalDays) * 1000) / 10, daysRemaining: totalDays - currentDay };
}

export function calcularRecorrentes({ mes, hoje, clientes, equipe, feitas, previstas, semProjeto = [], comErro = [] }: {
  mes: string; hoje: string; clientes: ClienteCadastro[]; equipe: Pessoa[];
  feitas: TarefaFeita[]; previstas: TarefaPrevista[]; semProjeto?: string[]; comErro?: string[];
}) {
  const pessoas = new Map<string, Pessoa>();
  for (const p of equipe) for (const n of [p.nome, ...(p.apelidos ?? [])]) pessoas.set(norm(n), p);
  const valorHora = (nome: string, dia: string): number | null => {
    const v = vigenteEm(pessoas.get(norm(nome))?.equipe_taxas, dia);
    return v ? Number(v.valor_hora) : null;
  };

  const semValor = new Map<string, number>();
  const nova = (taxa: number) => ({ hours: 0, hourlyRate: taxa, value: 0, tasks: [] as any[], horasProv: 0, valorProv: 0, prov: [] as any[] });
  const mapa = new Map(clientes.map((c) => [c.nome, new Map<string, ReturnType<typeof nova>>()]));
  const pegar = (cliente: string, pessoa: string, taxa: number) => {
    const m = mapa.get(cliente)!;
    if (!m.has(pessoa)) m.set(pessoa, nova(taxa));
    return m.get(pessoa)!;
  };

  // A mesma tarefa pode estar em dois projetos do cliente: conta uma vez
  const vistas = new Set<string>();
  const unica = (t: { taskId: string; cliente: string }) => {
    const k = `${t.cliente}|${t.taskId}`;
    return mapa.has(t.cliente) && !vistas.has(k) && !!vistas.add(k);
  };

  const media = new Map<string, { h: number; v: number }>([["", { h: 0, v: 0 }]]);
  for (const t of feitas.filter(unica)) {
    const horas = t.minutos / 60;
    const taxa = valorHora(t.pessoa, diaSP(t.concluidaEm));
    if (taxa === null) semValor.set(t.pessoa || "Sem responsável", (semValor.get(t.pessoa || "Sem responsável") ?? 0) + horas);
    const a = pegar(t.cliente, t.pessoa, taxa ?? 0);
    a.hours += horas; a.value += horas * (taxa ?? 0); a.hourlyRate = taxa ?? a.hourlyRate;
    a.tasks.push({ taskId: t.taskId, taskName: t.taskName || "Sem descrição", completedAt: t.concluidaEm, hours: r2(horas), value: r2(horas * (taxa ?? 0)) });
    for (const k of ["", t.cliente]) {
      const m = media.get(k) ?? { h: 0, v: 0 };
      m.h += horas; m.v += horas * (taxa ?? 0); media.set(k, m);
    }
  }

  // Previsto: horas estimadas × valor-hora. Sem valor cadastrado, usa a média do cliente ou, na falta, a geral.
  const semEstimativa = new Map<string, number>();
  for (const t of previstas.filter(unica)) {
    const horas = (t.minutos ?? 0) / 60;
    if (!horas) semEstimativa.set(t.cliente, (semEstimativa.get(t.cliente) ?? 0) + 1);
    const m = [media.get(t.cliente), media.get("")].find((x) => x && x.h > 0);
    const taxa = valorHora(t.pessoa, t.prazo);
    const valor = horas * (taxa || (m ? m.v / m.h : 0));
    const a = pegar(t.cliente, t.pessoa, taxa ?? 0);
    a.horasProv += horas; a.valorProv += valor;
    a.prov.push({ taskId: t.taskId, taskName: t.taskName || "Sem descrição", dueOn: t.prazo, hours: r2(horas), value: r2(valor) });
  }

  const ate = hoje.slice(0, 7) === mes ? hoje : ultimoDia(mes);
  const progresso = progressoDoMes(mes, hoje);
  const lista = clientes.map((c) => {
    const linhas = [...mapa.get(c.nome)!.entries()];
    const soma = (f: (a: ReturnType<typeof nova>) => number) => r2(linhas.reduce((s, [, a]) => s + f(a), 0));
    const valorMensal = soma((a) => a.value);
    const contrato = contratoNoMes(c, mes, ate);
    const credito = Number(contrato?.valor_credito ?? 0);
    const pct = credito > 0 ? Math.round((valorMensal / credito) * 1000) / 10 : 0;
    return {
      project: c.nome,
      horasMensal: soma((a) => a.hours),
      valorMensal,
      lawyers: linhas.map(([nome, a]) => ({
        name: nome || "Sem responsável", hours: r2(a.hours), hourlyRate: a.hourlyRate, value: r2(a.value),
        tasks: a.tasks.sort((x, y) => y.completedAt.localeCompare(x.completedAt)),
        horasProvisionadas: r2(a.horasProv), valorProvisionado: r2(a.valorProv), provisionTasks: a.prov.sort((x, y) => x.dueOn.localeCompare(y.dueOn)),
      })).sort((x, y) => y.hours - x.hours || y.horasProvisionadas - x.horasProvisionadas),
      creditUsage: contrato ? {
        valorPago: Number(contrato.valor_mensal), valorCredito: credito, valorConsumido: valorMensal,
        percentualUsado: pct, isWarning: pct >= 60 && pct < 80, isCritical: pct >= 80,
      } : null,
      horasProvisionadas: soma((a) => a.horasProv),
      valorProvisionado: soma((a) => a.valorProv),
      tarefasSemEstimativa: semEstimativa.get(c.nome) ?? 0,
      semProjetoAsana: semProjeto.includes(c.nome),
      erroAsana: comErro.includes(c.nome),
    };
  }).sort((a, b) => b.valorMensal - a.valorMensal || a.project.localeCompare(b.project, "pt-BR"));

  const total = (f: (c: (typeof lista)[number]) => number) => r2(lista.reduce((s, c) => s + f(c), 0));
  const quantos = (de: number, ate2 = Infinity) => lista.filter((c) => c.creditUsage && c.creditUsage.percentualUsado >= de && c.creditUsage.percentualUsado < ate2).length;
  const topo = [...lista].sort((a, b) => b.horasMensal - a.horasMensal)[0];
  const totalHoras = total((c) => c.horasMensal), totalValor = total((c) => c.valorMensal);
  return {
    mes,
    clients: lista,
    totalHoras, totalValor,
    topClient: topo?.horasMensal ? topo.project : "", topClientHours: topo?.horasMensal ?? 0, topClientValor: topo?.horasMensal ? topo.valorMensal : 0,
    avgHourlyRate: totalHoras > 0 ? r2(totalValor / totalHoras) : 0,
    totalHorasProvisionadas: total((c) => c.horasProvisionadas), totalValorProvisionado: total((c) => c.valorProvisionado),
    clientsAtWarning: quantos(60, 80), clientsAtCritical: quantos(80), clientsAtRisk: quantos(80, 100), clientsAtOverflow: quantos(100),
    monthProgress: progresso,
    semValor: [...semValor].map(([nome, h]) => ({ nome, horas: r2(h) })).sort((a, b) => b.horas - a.horas),
  };
}
