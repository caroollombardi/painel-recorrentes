import type { MonthProgress, ConsumptionAnalysis } from "./month-progress";


export interface TaskRecord {
  taskId: string;
  taskName?: string;
  project: string;
  actualTime: string;
  contrato: string;
  hours: number;
  completedAt: string;
  assignee: string;
  hourlyRate: number;
  value: number; // hours * hourlyRate
}

/** Uma tarefa do Asana, guardada para o detalhamento na tabela. */
export interface LawyerTask {
  taskId: string;
  taskName: string;
  completedAt: string;
  hours: number;
  value: number;
}

/** Tarefa aberta no Asana, com prazo no mês: compõe a provisão de horas. */
export interface ProvisionTask {
  taskId: string;
  taskName: string;
  dueOn: string;
  /** 0 quando a tarefa não tem horas estimadas no Asana. */
  hours: number;
  value: number;
}

export interface LawyerWork {
  name: string;
  hours: number;
  hourlyRate: number;
  value: number;
  /**
   * Tarefas que compõem essas horas. Só vem preenchido na importação
   * do Asana; na de planilha fica indefinido e a tabela não abre.
   * Os totais acima NUNCA são derivados daqui — se a captura falhar,
   * os números continuam certos e só o detalhe some.
   */
  tasks?: LawyerTask[];
  /** Provisão do mês (tarefas abertas com prazo no mês). Só na importação do Asana. */
  horasProvisionadas?: number;
  valorProvisionado?: number;
  provisionTasks?: ProvisionTask[];
}

export interface CreditUsage {
  valorPago: number;
  valorCredito: number;
  valorConsumido: number;
  percentualUsado: number;
  isWarning: boolean;
  isCritical: boolean;
  analysis?: ConsumptionAnalysis; // Análise preditiva
  /** Preenchidos na exibição, a partir dos limites configurados. */
  statusConsumo?: "ok" | "atencao" | "risco" | "estouro";
  limiteAtencao?: number;
  limiteRisco?: number;
  limiteEstouro?: number;
  limiteProprio?: boolean;
}

export type HealthStatus = 'green' | 'yellow' | 'red';

export interface ClientData {
  project: string;
  horasMensal: number;
  valorMensal: number;
  lawyers: LawyerWork[];
  creditUsage: CreditUsage | null;
  /**
   * Provisão do mês: soma das horas estimadas das tarefas MENSAL ainda abertas
   * no Asana com prazo no mês corrente. Indefinido na importação por planilha.
   */
  horasProvisionadas?: number;
  valorProvisionado?: number;
  /** Tarefas abertas com prazo no mês, mas sem horas estimadas no Asana. */
  tarefasSemEstimativa?: number;
  /** Cliente do cadastro sem projeto ativo no Asana com o mesmo nome. */
  semProjetoAsana?: boolean;
  /**
   * O Asana não devolveu um ou mais projetos deste cliente nesta atualização:
   * as horas mostradas podem estar incompletas.
   */
  erroAsana?: boolean;
}

export interface DashboardData {
  /** Mês dos dados, AAAA-MM. Importações antigas não têm. */
  mes?: string;
  /** Pessoas com horas no mês e sem valor-hora vigente no cadastro: entram valendo zero. */
  semValor?: { nome: string; horas: number }[];
  clients: ClientData[];
  totalHoras: number;
  totalValor: number;
  topClient: string;
  topClientHours: number;
  topClientValor: number;
  avgHourlyRate: number;
  totalHorasProvisionadas?: number;
  totalValorProvisionado?: number;
  clientsAtWarning: number;
  clientsAtCritical: number;
  clientsAtRisk: number; // Novo: clientes em 80-99%
  clientsAtOverflow: number; // Novo: clientes em 100%+
  monthProgress: MonthProgress;
}
