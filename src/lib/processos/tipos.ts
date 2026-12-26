export type StatusVersao = "rascunho" | "mapeamento" | "revisao" | "aprovacao" | "publicado" | "arquivado";
export type Nivel = "processo" | "subprocesso" | "procedimento";
export type TipoMacro = "estrategico" | "finalistico" | "suporte";
export type TipoForma = "inicio" | "fim" | "atividade" | "decisao" | "paralelo" | "espera" | "subprocesso" | "anotacao";
export type Lado = "c" | "d" | "b" | "e"; // cima, direita, baixo, esquerda

export const STATUS: Record<StatusVersao, string> = {
  rascunho: "Rascunho", mapeamento: "Em mapeamento", revisao: "Em revisão", aprovacao: "Aguardando aprovação", publicado: "Publicado", arquivado: "Arquivado",
};
export const NIVEL: Record<Nivel, string> = { processo: "Processo", subprocesso: "Subprocesso", procedimento: "Procedimento operacional" };
export const TIPO_MACRO: Record<TipoMacro, string> = { estrategico: "Estratégicos", finalistico: "Finalísticos", suporte: "Suporte" };
export const CRITICIDADE = { baixa: "Baixa", media: "Média", alta: "Alta", critica: "Crítica" } as const;
export const AUTOMACAO = { manual: "Manual", parcial: "Parcialmente automatizado", automatizado: "Automatizado" } as const;
export const TIPO_RAIA = { area: "Área", cargo: "Cargo", sistema: "Sistema", participante: "Participante" } as const;
export const FORMA: Record<TipoForma, string> = {
  inicio: "Início", atividade: "Atividade", decisao: "Decisão", paralelo: "Paralelo", espera: "Espera", subprocesso: "Subprocesso", anotacao: "Anotação", fim: "Fim",
};
export const TIPO_DOC = { documento: "Documento", template: "Template", politica: "Política", video: "Vídeo", asana: "Asana", sharepoint: "SharePoint" } as const;

export interface Area { id: string; nome: string; sigla: string; ordem: number; ativa: boolean }
export interface Macro { id: string; nome: string; tipo: TipoMacro; descricao: string | null; ordem: number; ativo: boolean }
export interface PessoaRef { id: string; nome: string; ativo: boolean }
export interface VersaoResumo { id: string; processo_id: string; numero: number; status: StatusVersao; atualizado_em: string }
export interface Versao extends VersaoResumo {
  resumo: string | null; devolucao: string | null; descricao: string | null; objetivo: string | null; gatilho: string | null; entradas: string | null; saidas: string | null;
  clientes: string | null; frequencia: string | null; sla: string | null; sistemas: string[]; orientacao: "horizontal" | "vertical"; aprovado_em: string | null;
}
export interface Processo {
  id: string; codigo: string; nome: string; nivel: Nivel; area_id: string; macroprocesso_id: string | null; pai_id: string | null; responsavel_id: string | null;
  criticidade: keyof typeof CRITICIDADE; automacao: keyof typeof AUTOMACAO; tags: string[]; proxima_revisao: string | null; demonstrativo: boolean;
  arquivado_em: string | null; criado_em: string; atualizado_em: string;
  /** Quem cobre a ausência do responsável. Sem a coluna no banco, vem indefinido. */ substituto_id?: string | null;
}

/** Quem já confirmou a leitura de uma versão. */
export interface Leitor { nome: string; eu: boolean; lido_em: string | null }
export type StatusSugestao = "nova" | "aceita" | "recusada";
export const STATUS_SUGESTAO: Record<StatusSugestao, string> = { nova: "Aguardando resposta", aceita: "Aceita", recusada: "Não agora" };
export interface Sugestao {
  id: string; processo_id: string; versao: number; /** O passo, igual em todas as versões. Vazio: o processo inteiro. */ atividade_chave: string | null; passo: string | null;
  texto: string; autor: string; minha: boolean; criado_em: string; status: StatusSugestao; resposta: string | null; respondido_em: string | null;
}

/** Uma pergunta que segura o processo. "aplicada": a resposta já está no texto. */
export type StatusDecisao = "aberta" | "decidida" | "aplicada";
export interface Decisao { id: string; processo_id: string; pergunta: string; contexto: string | null; opcoes: string[]; quem: string; prazo: string | null; status: StatusDecisao; resposta: string | null; decidido_por: string | null; respondido_em: string | null }
export interface LinhaHistorico { id: string; numero: number; status: StatusVersao; resumo: string | null; aprovado_em: string | null; aprovado_por: string | null }
/** Quantos passos cada raia faz, somando os processos. */
export interface QuemFaz { quem: string; passos: number; processos: number }

export interface Raia { id: string; nome: string; tipo: keyof typeof TIPO_RAIA; ordem: number; tamanho: number }
export interface Documento { tipo: keyof typeof TIPO_DOC; titulo: string; url: string }
export const CAMPOS_TEXTO = ["codigo", "descricao", "cargo", "aprovador", "instrucoes", "modelo", "entradas", "saidas", "sla", "criterios", "regras", "excecoes", "riscos", "controles", "sistemas", "indicadores", "automacao"] as const;
export type CampoTexto = (typeof CAMPOS_TEXTO)[number];
export interface Atividade extends Record<CampoTexto, string | null> {
  id: string; chave: string; raia_id: string; tipo: TipoForma; nome: string; x: number; y: number; largura: number; altura: number;
  execucao: "manual" | "automatizada"; processo_ref: string | null; checklist: string[]; documentos: Documento[];
}
export interface Conexao { id: string; origem: string; destino: string; origem_lado: Lado; destino_lado: Lado; condicao: string | null }
export interface Fluxo { orientacao: "horizontal" | "vertical"; raias: Raia[]; atividades: Atividade[]; conexoes: Conexao[] }
