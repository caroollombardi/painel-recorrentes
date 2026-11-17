// Lógica pura dos indicadores da área de Societário: lê as tarefas de um projeto do Asana
// e devolve os marcos do fluxo (kickoff, cronograma, entregas, assinatura, encerramento)
// e os documentos com ou sem esqueleto validado. Fica separada da rota para poder ser testada.
//
// Enquanto o Asana não tem marcos padronizados, os marcos saem do NOME das tarefas:
//   Kickoff ............ tarefa com "kickoff" (menos "Agendar kickoff" / "E-mail kickoff"),
//                        concluída; vale a data da reunião (prazo) ou a da conclusão, a que vier antes
//   Cronograma ......... tarefa com "cronograma", concluída
//   Entrega ............ tarefa com "entrega", "envio ao cliente" ou tag "WSA - Entrega Externa", concluída
//   Assinatura ......... tarefa com "assinatura" ou "Clicksign", concluída
//   Encerramento ....... tarefa com "fechamento" / "encerramento" concluída, ou projeto concluído
//   FUP ................ tarefa que começa com "FUP" ou tag "WSA - FUP"
//   Esqueleto validado . tarefa com "esqueleto" + "validação"/"validar"/"revisão", concluída
//   Aguardando cliente . tarefa que começa com "Aguardando cliente" (marcador): aberta = a bola está com
//                        o cliente desde a data de início; concluída = o cliente respondeu
//
// Com quem está o projeto (com_quem):
//   1. tarefa "Aguardando cliente" aberta → cliente (origem "marcador");
//   2. tarefa do time em aberto e vencida → WSA (origem "regra");
//   3. última tarefa concluída foi entrega, FUP, pedido de documentos, cronograma ou envio para
//      assinatura → cliente; qualquer outra → WSA (origem "regra").
// Quando o time criar os marcos com esses nomes, tudo continua funcionando.

export interface SocTask {
  gid: string;
  name: string;
  created_at: string;
  completed?: boolean;
  completed_at?: string | null;
  due_on?: string | null;
  start_on?: string | null;
  permalink_url?: string;
  tags?: { name: string }[];
  memberships?: { section?: { gid?: string; name?: string } | null; project?: { gid: string } | null }[];
}

export interface SocProjeto {
  gid: string;
  name: string;
  created_at: string;
  completed?: boolean;
  completed_at?: string | null;
  permalink_url?: string;
  current_status_update?: { status_type?: string | null; created_at?: string | null } | null;
}

export type TipoDocumento =
  | "Contrato social"
  | "Alteração contratual"
  | "Acordo de sócios"
  | "CCVQ"
  | "Opção de compra / vesting"
  | "Mútuo conversível";

// Esqueleto passou a ser exigido a partir desta data; documentos anteriores ficam fora do indicador.
export const ESQUELETO_DESDE = "2026-07-15";
// A partir desta data o fluxo vale: projetos sem kickoff abertos depois dela também entram no painel.
export const FLUXO_DESDE = "2026-07-15";

export const norm = (s?: string | null) =>
  (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export function dataLocal(iso?: string | null): string | null {
  if (!iso) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
}

const concluidaEm = (t: SocTask) => (t.completed ? dataLocal(t.completed_at) : null);
const tags = (t: SocTask) => (t.tags || []).map((g) => norm(g.name));
const secao = (t: SocTask) => t.memberships?.find((m) => m.section)?.section ?? null;
const minData = (xs: (string | null | undefined)[]) =>
  xs.filter((x): x is string => !!x).sort()[0] ?? null;
const maxData = (xs: (string | null | undefined)[]) =>
  xs.filter((x): x is string => !!x).sort().slice(-1)[0] ?? null;

const cancelada = (t: SocTask) => /^\s*\[cancelad[oa]\]/i.test(t.name || "");
export const isKickoff = (t: SocTask) => {
  const n = norm(t.name);
  return /kick\s*-?\s*off/.test(n) && !/^(agendar|e-?mail)/.test(n);
};
// Qualquer tarefa de kickoff (inclusive "E-mail Kickoff", "Agendar kickoff"), aberta ou concluída:
// todo projeto de cliente novo nasce com ela. Projeto sem nenhuma é demanda sem kickoff.
export const isKickoffPrevisto = (t: SocTask) => /kick ?off/.test(norm(t.name));
export const isCronograma = (t: SocTask) => /cronograma/.test(norm(t.name));
export const isEsqueleto = (t: SocTask) => /esqueleto/.test(norm(t.name));
export const isValidacaoEsqueleto = (t: SocTask) =>
  isEsqueleto(t) && /(valida|revis)/.test(norm(t.name));
export const isEntrega = (t: SocTask) => {
  const n = norm(t.name);
  if (isEsqueleto(t) || isCronograma(t)) return false;
  return tags(t).includes("wsa - entrega externa") || /\bentrega\b/.test(n) || /envio ao cliente|enviar ao cliente/.test(n);
};
export const isAssinatura = (t: SocTask) => /(assinatura|clicksign)/.test(norm(t.name));
export const isEncerramento = (t: SocTask) => /(fechamento|encerramento)/.test(norm(t.name));
export const isAguardandoCliente = (t: SocTask) => /^\s*aguardando cliente/.test(norm(t.name));
const isEnvioAoCliente = (t: SocTask) =>
  isEntrega(t) || isFup(t) || isCronograma(t) || isAssinatura(t)
  || /(solicita|pedir|pedido de) (de )?documentos|solicitacao de documentos/.test(norm(t.name));
export const isFup = (t: SocTask) => /^\s*fup\b/.test(norm(t.name)) || tags(t).includes("wsa - fup");

// Documento societário a que a tarefa se refere (pelo nome da tarefa e, se não der, pela seção).
// A ordem importa: "contrato de compra e venda de quotas" é CCVQ, não contrato social.
export function tipoDocumento(texto: string): TipoDocumento | null {
  const n = norm(texto);
  const siglaAS = /\bAS\b/.test(texto || ""); // "AS" maiúsculo = acordo de sócios ("as" minúsculo é artigo)
  if (/ccvq|compra e venda de (quotas|cotas|participa)|aditivo/.test(n)) return "CCVQ";
  if (/op[cç]?ao de compra|opcao de compra|vesting/.test(n)) return "Opção de compra / vesting";
  if (/mutuo/.test(n)) return "Mútuo conversível";
  if (/acordo de (socios|acionistas)/.test(n) || siglaAS) return "Acordo de sócios";
  if (/\bacs\b|alteracao (do )?contrato|alteracao contratual|consolidacao/.test(n)) return "Alteração contratual";
  if (/contrato social|constituicao|holding/.test(n)) return "Contrato social";
  return null;
}

const docDaTarefa = (t: SocTask): TipoDocumento | null =>
  tipoDocumento(t.name) ?? tipoDocumento(secao(t)?.name ?? "");

// Tarefa de produção do documento (não é esqueleto, reunião nem FUP)
const isProducao = (t: SocTask) => {
  const n = norm(t.name);
  if (isEsqueleto(t) || isFup(t) || isCronograma(t)) return false;
  return /(elabora|revis|entrega|ajuste)/.test(n);
};

export interface DocumentoSocietario {
  documento: TipoDocumento;
  produzido_em: string;            // 1ª conclusão de elaboração / revisão / entrega do documento
  esqueleto_validado: boolean;
  esqueleto_validado_em: string | null;
  exigido: boolean;                // produzido depois de ESQUELETO_DESDE
  url: string | null;
}

export interface MarcosProjeto {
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
  tarefas: number;
  kickoff_previsto: boolean;           // tem tarefa de kickoff (aberta ou concluída)
  kickoff_prazo: string | null;        // prazo da reunião de kickoff ainda não feita
  tipo_fluxo: "completo" | "sem_kickoff";
  com_quem: "cliente" | "wsa";
  origem_com_quem: "marcador" | "regra";
  aguardando_desde: string | null;     // desde quando a bola está com o cliente
  fups_na_espera: number;              // FUPs desde que a bola foi para o cliente
  dias_espera_cliente: number;         // dias corridos já passados esperando o cliente (marcadores)
  documentos: DocumentoSocietario[];
  esperas: EsperaCliente[];            // uma por tarefa "Aguardando cliente"
}

// Cada tarefa "Aguardando cliente" é uma espera: do início (start_on) até a conclusão (cliente respondeu).
export interface EsperaCliente {
  tarefa_gid: string;
  tarefa: string;
  inicio: string;
  fim: string | null;                  // null = ainda esperando
  url: string | null;
}

export function marcosDoProjeto(p: SocProjeto, todas: SocTask[], hoje = dataLocal(new Date().toISOString())!): MarcosProjeto {
  const tarefas = todas.filter((t) => !cancelada(t));
  const feitas = tarefas.filter((t) => t.completed && t.completed_at);

  // Kickoff: data da reunião (prazo da tarefa) ou a conclusão, a que vier antes — horas podem ser lançadas depois.
  const kickoff_em = minData(
    feitas.filter(isKickoff).map((t) => minData([t.due_on && t.due_on <= hoje ? t.due_on : null, concluidaEm(t)])),
  );
  const kickoff_previsto = tarefas.some(isKickoffPrevisto);
  const kickoff_prazo = kickoff_em ? null
    : minData(tarefas.filter((t) => !t.completed && isKickoff(t)).map((t) => t.due_on ?? null));
  const cronograma_em = minData(feitas.filter(isCronograma).map(concluidaEm));
  const entregas = feitas.filter(isEntrega);
  const encerramento = minData(feitas.filter(isEncerramento).map(concluidaEm));
  const projetoConcluido = p.completed ? dataLocal(p.completed_at) : null;
  // Status "Concluído" no Asana também encerra o projeto (data do status; sem ela, a última tarefa concluída).
  const statusConcluido = p.current_status_update?.status_type === "complete"
    ? (dataLocal(p.current_status_update.created_at) ?? maxData(feitas.map(concluidaEm)) ?? dataLocal(p.created_at))
    : null;
  const encerrado_em = encerramento ?? projetoConcluido ?? statusConcluido;
  const fups = tarefas.filter(isFup);

  // Documentos e esqueleto
  const porDoc = new Map<TipoDocumento, { em: string; url: string | null }>();
  for (const t of feitas.filter(isProducao)) {
    const d = docDaTarefa(t);
    const em = concluidaEm(t)!;
    if (!d) continue;
    const atual = porDoc.get(d);
    if (!atual || em < atual.em) porDoc.set(d, { em, url: t.permalink_url ?? null });
  }
  const validado = new Map<TipoDocumento, string>();
  const semTipo: string[] = [];
  for (const t of feitas.filter(isValidacaoEsqueleto)) {
    const d = docDaTarefa(t);
    const em = concluidaEm(t)!;
    if (d) { if (!validado.has(d) || em < validado.get(d)!) validado.set(d, em); }
    else semTipo.push(em);
  }
  // Validação sem documento no nome: vale para o documento produzido logo depois (até 21 dias) que ainda não tem validação.
  for (const em of semTipo.sort()) {
    const candidato = [...porDoc.entries()]
      .filter(([d, v]) => !validado.has(d) && v.em >= em && diasCorridos(em, v.em) <= 21)
      .sort((a, b) => a[1].em.localeCompare(b[1].em))[0];
    if (candidato) validado.set(candidato[0], em);
  }
  const documentos: DocumentoSocietario[] = [...porDoc.entries()].map(([documento, v]) => ({
    documento,
    produzido_em: v.em,
    esqueleto_validado: validado.has(documento),
    esqueleto_validado_em: validado.get(documento) ?? null,
    exigido: v.em >= ESQUELETO_DESDE,
    url: v.url,
  }));

  // Com quem está a bola
  const marcadores = tarefas.filter(isAguardandoCliente);
  const inicioMarcador = (t: SocTask) => t.start_on ?? dataLocal(t.created_at)!;
  const marcadorAberto = marcadores.filter((t) => !t.completed).sort((a, b) => inicioMarcador(a).localeCompare(inicioMarcador(b)))[0];
  const dias_espera_cliente = marcadores.reduce((soma, t) => {
    const fim = t.completed ? concluidaEm(t) ?? hoje : hoje;
    return soma + Math.max(0, diasCorridos(inicioMarcador(t), fim));
  }, 0);
  const vencidaDoTime = tarefas.some((t) => !t.completed && t.due_on && t.due_on < hoje
    && !isFup(t) && !isAguardandoCliente(t) && !isEncerramento(t));
  const ultima = [...feitas].filter((t) => !isAguardandoCliente(t))
    .sort((a, b) => (a.completed_at ?? "").localeCompare(b.completed_at ?? "")).slice(-1)[0];
  let com_quem: "cliente" | "wsa" = "wsa";
  let origem_com_quem: "marcador" | "regra" = "regra";
  let aguardando_desde: string | null = null;
  if (marcadorAberto) {
    com_quem = "cliente"; origem_com_quem = "marcador"; aguardando_desde = inicioMarcador(marcadorAberto);
  } else if (!vencidaDoTime && ultima && isEnvioAoCliente(ultima)) {
    com_quem = "cliente";
    // a espera começa no primeiro envio ao cliente depois da última tarefa interna
    const ordenadas = [...feitas].filter((t) => !isAguardandoCliente(t))
      .sort((a, b) => (a.completed_at ?? "").localeCompare(b.completed_at ?? ""));
    let i = ordenadas.length - 1;
    while (i > 0 && isEnvioAoCliente(ordenadas[i - 1])) i--;
    aguardando_desde = concluidaEm(ordenadas[i]);
  }
  const fups_na_espera = com_quem === "cliente" && aguardando_desde
    ? fups.filter((t) => t.completed && (concluidaEm(t) ?? "") >= aguardando_desde!).length
    : 0;

  return {
    aberto_em: dataLocal(p.created_at)!,
    kickoff_em,
    cronograma_em,
    primeira_entrega_em: minData(entregas.map(concluidaEm)),
    ultima_entrega_em: maxData(entregas.map(concluidaEm)),
    entregas: entregas.length,
    assinatura_em: minData(feitas.filter(isAssinatura).map(concluidaEm)),
    encerrado_em,
    encerrado: !!encerrado_em,
    pausado: p.current_status_update?.status_type === "on_hold",
    ultima_movimentacao_em: maxData(feitas.map(concluidaEm)),
    fups: fups.length,
    ultimo_fup_em: maxData(fups.filter((t) => t.completed).map(concluidaEm)),
    tarefas: tarefas.length,
    kickoff_previsto,
    kickoff_prazo,
    tipo_fluxo: kickoff_previsto ? "completo" : "sem_kickoff",
    com_quem,
    origem_com_quem,
    aguardando_desde,
    fups_na_espera,
    dias_espera_cliente,
    documentos,
    esperas: marcadores.map((t) => ({
      tarefa_gid: t.gid,
      tarefa: t.name,
      inicio: inicioMarcador(t),
      fim: t.completed ? concluidaEm(t) ?? hoje : null,
      url: t.permalink_url ?? null,
    })),
  };
}

export function diasCorridos(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 864e5);
}

// Projetos que não são de execução do fluxo (comerciais, backlog, mensais)
export const RE_FORA_DO_FLUXO = /^\s*wsa\s*-|backlog|prospec|-\s*mensal\b|atividades\s+administrativas/i;

// ---------------------------------------------------------------------------------------------
// Radar: projeto que parece ser de Societário mas está fora do time WSA - SOCIETÁRIO (e por isso
// não entra no painel). Sinais: a maior parte das tarefas está com advogados só de Societário, ou
// há tarefas de documentos tipicamente societários (contrato social, acordo de sócios, CCVQ...).
// ---------------------------------------------------------------------------------------------
const RE_DOC_SOCIETARIO = new RegExp([
  "contrato social", "acordo de (socios|acionistas|quotistas)", "compra e venda de (quotas|cotas|acoes)", "\\bccvq\\b",
  "vesting", "opcao de compra", "alteracao (do )?contrato social", "alteracao contratual", "\\bacs\\b", "holding",
  "constituicao", "partnership", "mutuo conversivel", "cap ?table", "reestruturacao societaria", "reorganizacao societaria",
].join("|"));
export const pareceDocSocietario = (nome?: string | null) => RE_DOC_SOCIETARIO.test(norm(nome));

export interface RadarTarefa { name: string; assignee?: { gid: string } | null }
export interface ResultadoRadar {
  fora: boolean;
  tarefas_societario: number;   // tarefas com advogados só de Societário
  tarefas_atribuidas: number;   // tarefas com responsável
  tarefas_documento: number;    // tarefas de documento societário
  documentos: string[];         // exemplos, para mostrar no painel
}

export function classificarRadar(tarefas: RadarTarefa[], advogadosSocietario: Set<string>): ResultadoRadar {
  const atribuidas = tarefas.filter((t) => t.assignee?.gid);
  const soc = atribuidas.filter((t) => advogadosSocietario.has(t.assignee!.gid)).length;
  const docs = tarefas.filter((t) => pareceDocSocietario(t.name));
  const exemplos = [...new Set(docs.map((t) => t.name.trim().replace(/\s+/g, " ")))].slice(0, 3);
  const fora = (soc >= 3 && soc / Math.max(1, atribuidas.length) >= 0.5) || docs.length >= 2;
  return { fora, tarefas_societario: soc, tarefas_atribuidas: atribuidas.length, tarefas_documento: docs.length, documentos: exemplos };
}
