// O que é, para que serve e por que existe cada parte da cadeia de valor.
// A busca é pelo começo do nome, então ajustar o nome em Estrutura não apaga o texto.
export type Explicacao = [oQueE: string, paraQue: string, porQue: string];
export const PERGUNTAS = ["O que é", "Para que serve", "Por que existe"] as const;

export const CADEIA: Explicacao = [
  "O mapa do escritório em uma página. Mostra tudo o que a WSA faz, do primeiro contato com o cliente ao que sustenta a operação.",
  "Para achar como se faz algo sem precisar saber o nome do processo. Clique em um quadro para ver os processos dele.",
  "Para o conhecimento ficar no escritório, e não só na cabeça das pessoas, e para enxergar o que ainda falta documentar.",
];

const TEXTOS: [inicio: string, texto: Explicacao][] = [
  ["planejamento estrat", ["A definição de onde o escritório quer chegar e das prioridades do período.", "Para orientar as escolhas dos sócios e das áreas.", "Sem direção comum, cada área prioriza uma coisa."]],
  ["governanca", ["As regras de decisão: quem decide o quê, em qual fórum e com qual registro.", "Para as decisões serem claras, registradas e cumpridas.", "Decisão sem dono ou sem registro volta a ser discutida."]],
  ["gestao de performance", ["O acompanhamento de metas e indicadores do escritório e das áreas.", "Para saber se o resultado está no caminho e corrigir a tempo.", "O que não é medido só aparece quando já virou problema."]],
  ["gestao de riscos", ["A identificação do que pode dar errado e de como evitar ou reduzir o impacto.", "Para proteger clientes, prazos, receita e reputação.", "Prevenir custa menos do que corrigir."]],
  ["gestao da inova", ["A busca e o teste de novas formas de trabalhar, com tecnologia e inteligência artificial.", "Para ganhar eficiência e melhorar o serviço ao cliente.", "Melhoria sem espaço na rotina não acontece."]],
  ["prospec", ["O caminho do primeiro contato até a reunião comercial.", "Para conhecer o interessado e entender do que ele precisa.", "É por onde entram os novos clientes."]],
  ["proposta", ["A elaboração da proposta, a negociação e a assinatura do contrato.", "Para combinar escopo, valor e condições antes de começar.", "Combinado claro evita conflito e trabalho não cobrado."]],
  ["onboarding", ["A chegada do cliente: da assinatura do contrato ao início do trabalho.", "Para abrir os sistemas, formar o time e alinhar expectativas no kickoff.", "O começo define a confiança do cliente no escritório."]],
  ["recebimento", ["A entrada de cada pedido do cliente, com registro, prazo e responsável.", "Para nenhum pedido se perder e o trabalho ir para a pessoa certa.", "Pedido sem registro não tem prazo, dono nem hora lançada."]],
  ["execu", ["A produção do trabalho jurídico em cada área.", "Para elaborar o que o cliente contratou, no prazo combinado.", "É o serviço que o cliente vem buscar."]],
  ["revis", ["A conferência técnica do trabalho antes de ele sair do escritório.", "Para garantir que o conteúdo está correto e responde ao pedido.", "Uma segunda leitura evita que o erro chegue ao cliente."]],
  ["entrega", ["O envio do trabalho pronto, com a explicação do que foi feito.", "Para o cliente receber, entender e saber o próximo passo.", "Trabalho bem feito e mal entregue parece incompleto."]],
  ["relacionamento", ["O contato contínuo com o cliente durante e depois dos projetos.", "Para medir a satisfação, antecipar necessidades e renovar contratos.", "Manter um cliente depende de atenção, não só de entrega."]],
  ["financeiro", ["O faturamento, a cobrança, os pagamentos e o controle do caixa.", "Para receber o que foi contratado e pagar em dia.", "É o que mantém o escritório funcionando."]],
  ["pessoas", ["A contratação, a integração, o desenvolvimento e o cuidado com o time.", "Para ter as pessoas certas, preparadas e bem acompanhadas.", "A qualidade do serviço depende de quem o faz."]],
  ["tecnologia", ["Os sistemas, os acessos e as automações usados no dia a dia.", "Para o time trabalhar com ferramentas que funcionam e dados seguros.", "Ferramenta mal cuidada atrasa todas as áreas."]],
  ["projetos e processos", ["A organização da agenda, dos prazos e da forma de trabalhar do escritório.", "Para distribuir o trabalho com equilíbrio e melhorar os processos.", "Alguém precisa enxergar o todo, e não só cada demanda."]],
  ["administrativo", ["As rotinas de contratos, documentos, cadastros e apoio ao escritório.", "Para manter registros em ordem e liberar o time jurídico para o trabalho técnico.", "Cadastro ou documento errado trava as outras áreas."]],
  ["compliance", ["O cumprimento das leis, das regras da advocacia, do sigilo e da proteção de dados.", "Para o escritório agir dentro das regras e proteger as informações dos clientes.", "Confiança e sigilo são a base da advocacia."]],
];

const simples = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export const explicar = (nome: string): Explicacao | null => TEXTOS.find(([i]) => simples(nome).startsWith(i))?.[1] ?? null;
