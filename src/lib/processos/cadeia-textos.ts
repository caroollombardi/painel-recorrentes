// O que é, para que serve e por que existe cada parte da cadeia de valor.
// A busca é pelo começo do nome, então ajustar o nome em Estrutura não apaga o texto.
export type Explicacao = [oQueE: string, paraQue: string, porQue: string];
export const PERGUNTAS = ["O que é", "Para que serve", "Por que existe"] as const;

export const CADEIA: Explicacao = [
  "O mapa do que o escritório faz.",
  "Achar como se faz cada coisa.",
  "Para o conhecimento ficar na casa.",
];

const TEXTOS: [inicio: string, texto: Explicacao][] = [
  ["planejamento estrat", ["Onde o escritório quer chegar.", "Orientar as prioridades.", "Sem direção, cada área puxa para um lado."]],
  ["governanca", ["Quem decide o quê.", "Dar clareza e registro às decisões.", "Decisão sem dono volta a ser discutida."]],
  ["gestao de performance", ["Metas e indicadores.", "Corrigir o rumo a tempo.", "O que não é medido vira surpresa."]],
  ["gestao de riscos", ["O que pode dar errado.", "Proteger clientes, prazos e receita.", "Prevenir custa menos do que corrigir."]],
  ["gestao da inova", ["Novas formas de trabalhar.", "Ganhar eficiência, inclusive com IA.", "Sem espaço na rotina, nada melhora."]],
  ["prospec", ["Do primeiro contato à reunião comercial.", "Entender o que o interessado precisa.", "É por onde entram os clientes."]],
  ["proposta", ["Da proposta ao contrato assinado.", "Combinar escopo, valor e condições.", "Combinado claro evita conflito."]],
  ["onboarding", ["Da assinatura ao início do trabalho.", "Abrir os sistemas e alinhar o kickoff.", "O começo define a confiança."]],
  ["recebimento", ["A entrada de cada pedido.", "Dar prazo e responsável.", "Pedido sem registro se perde."]],
  ["execu", ["A produção do trabalho jurídico.", "Entregar o contratado no prazo.", "É o que o cliente vem buscar."]],
  ["revis", ["A conferência antes da entrega.", "Garantir que está correto.", "Evita que o erro chegue ao cliente."]],
  ["entrega", ["O envio do trabalho pronto.", "O cliente entender e saber o próximo passo.", "Entregar bem também é parte do serviço."]],
  ["relacionamento", ["O contato contínuo com o cliente.", "Ouvir, antecipar e renovar.", "Cliente fica por atenção, não só por entrega."]],
  ["financeiro", ["Faturar, cobrar e pagar.", "Manter o caixa em dia.", "Sustenta o escritório."]],
  ["pessoas", ["Contratar, integrar e desenvolver.", "Ter as pessoas certas, bem preparadas.", "A qualidade depende de quem faz."]],
  ["tecnologia", ["Sistemas, acessos e automações.", "Dar ao time ferramentas que funcionam.", "Sistema parado trava todas as áreas."]],
  ["projetos e processos", ["Agenda, prazos e forma de trabalhar.", "Distribuir bem e melhorar sempre.", "Alguém precisa enxergar o todo."]],
  ["administrativo", ["Contratos, cadastros e documentos.", "Manter os registros em ordem.", "Cadastro errado trava as outras áreas."]],
  ["compliance", ["Leis, regras da advocacia e sigilo.", "Agir dentro das regras.", "Confiança é a base da advocacia."]],
];

const simples = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export const explicar = (nome: string): Explicacao | null => TEXTOS.find(([i]) => simples(nome).startsWith(i))?.[1] ?? null;
