import { CAMPOS_TEXTO, FORMA, type Atividade, type CampoTexto, type Fluxo, type Raia, type TipoForma } from "./tipos";

// Regras do desenho em raias, sem tela: posição, troca de responsável, ordem de leitura e validação.
// x e y são relativos à raia. Assim, reordenar ou aumentar uma raia leva junto o que está nela.

export const CABECA = 44; // faixa com o nome da raia
const MARGEM = 10;
export const TAMANHO: Record<TipoForma, [number, number]> = {
  inicio: [36, 36], fim: [36, 36], espera: [40, 40], decisao: [52, 52], paralelo: [52, 52], atividade: [150, 60], subprocesso: [150, 60], anotacao: [150, 50],
};
export const ehPassoDeTrabalho = (a: Atividade) => a.tipo === "atividade" || a.tipo === "subprocesso" || a.tipo === "espera";
export const nomeDe = (a: Atividade) => a.nome.trim() || FORMA[a.tipo];

export const raiasEmOrdem = (f: Fluxo) => [...f.raias].sort((a, b) => a.ordem - b.ordem);
export function inicioDaRaia(f: Fluxo, id: string): number {
  let soma = 0;
  for (const r of raiasEmOrdem(f)) { if (r.id === id) return soma; soma += r.tamanho; }
  return 0;
}
/** Comprimento comum das raias, no sentido do fluxo. */
export function comprimento(f: Fluxo): number {
  const h = f.orientacao === "horizontal";
  return Math.max(h ? 1100 : 760, ...f.atividades.map((a) => (h ? a.x + a.largura : a.y + a.altura) + 140));
}
export function raiaNoPonto(f: Fluxo, x: number, y: number): Raia | null {
  const p = f.orientacao === "horizontal" ? y : x;
  let soma = 0;
  for (const r of raiasEmOrdem(f)) { if (p >= soma && p < soma + r.tamanho) return r; soma += r.tamanho; }
  return null;
}
export function absoluto(f: Fluxo, a: Pick<Atividade, "raia_id" | "x" | "y">) {
  const o = inicioDaRaia(f, a.raia_id);
  return f.orientacao === "horizontal" ? { x: a.x, y: a.y + o } : { x: a.x + o, y: a.y };
}
/** Coloca a atividade na raia, a partir da posição absoluta, sem deixar nada para fora da faixa. */
export function encaixar(f: Fluxo, a: Atividade, raia: Raia, abs: { x: number; y: number }): Atividade {
  const o = inicioDaRaia(f, raia.id), h = f.orientacao === "horizontal";
  const limite = (v: number, max: number) => Math.round(Math.max(MARGEM, Math.min(v, Math.max(MARGEM, max))));
  return h
    ? { ...a, raia_id: raia.id, x: Math.round(Math.max(CABECA + MARGEM, abs.x)), y: limite(abs.y - o, raia.tamanho - a.altura - MARGEM) }
    : { ...a, raia_id: raia.id, y: Math.round(Math.max(CABECA + MARGEM, abs.y)), x: limite(abs.x - o, raia.tamanho - a.largura - MARGEM) };
}
/** Menor tamanho da raia que ainda mostra tudo o que está nela. */
export function menorTamanho(f: Fluxo, raiaId: string): number {
  return Math.max(100, ...f.atividades.filter((a) => a.raia_id === raiaId).map((a) => (f.orientacao === "horizontal" ? a.y + a.altura : a.x + a.largura) + MARGEM));
}
const LADO_VIRADO = { c: "e", e: "c", d: "b", b: "d" } as const;
export function virar(f: Fluxo): Fluxo {
  const novo: Fluxo = {
    ...f, orientacao: f.orientacao === "horizontal" ? "vertical" : "horizontal",
    atividades: f.atividades.map((a) => ({ ...a, x: a.y, y: a.x })),
    conexoes: f.conexoes.map((c) => ({ ...c, origem_lado: LADO_VIRADO[c.origem_lado], destino_lado: LADO_VIRADO[c.destino_lado] })),
  };
  return { ...novo, raias: novo.raias.map((r) => ({ ...r, tamanho: Math.min(900, Math.max(novo.orientacao === "vertical" ? 220 : 150, menorTamanho(novo, r.id))) })) };
}

const vazios = Object.fromEntries(CAMPOS_TEXTO.map((c) => [c, null])) as Record<CampoTexto, null>;
export function novaAtividade(tipo: TipoForma, raia_id: string): Atividade {
  const [largura, altura] = TAMANHO[tipo];
  return { ...vazios, id: crypto.randomUUID(), chave: crypto.randomUUID(), raia_id, tipo, nome: tipo === "inicio" || tipo === "fim" ? FORMA[tipo] : "", x: 0, y: 0, largura, altura, execucao: "manual", processo_ref: null, checklist: [], documentos: [] };
}
export function moverRaia(f: Fluxo, id: string, passo: 1 | -1): Fluxo {
  const l = raiasEmOrdem(f), i = l.findIndex((r) => r.id === id), j = i + passo;
  if (i < 0 || j < 0 || j >= l.length) return f;
  [l[i], l[j]] = [l[j], l[i]];
  return { ...f, raias: l.map((r, ordem) => ({ ...r, ordem: ordem + 1 })) };
}
export function semAtividades(f: Fluxo, ids: Set<string>): Fluxo {
  return { ...f, atividades: f.atividades.filter((a) => !ids.has(a.id)), conexoes: f.conexoes.filter((c) => !ids.has(c.id) && !ids.has(c.origem) && !ids.has(c.destino)) };
}

/** Ordem de leitura: segue as setas a partir do início; o que sobrar entra no fim, da esquerda para a direita. */
export function emOrdem(f: Fluxo): Atividade[] {
  const h = f.orientacao === "horizontal", pos = (a: Atividade) => (h ? a.x : a.y);
  const porId = new Map(f.atividades.map((a) => [a.id, a]));
  const saidas = (id: string) => f.conexoes.filter((c) => c.origem === id).map((c) => porId.get(c.destino)).filter((a): a is Atividade => !!a).sort((a, b) => pos(a) - pos(b));
  const visto = new Set<string>(), lista: Atividade[] = [];
  const todas = f.atividades.filter((a) => a.tipo !== "anotacao").sort((a, b) => Number(b.tipo === "inicio") - Number(a.tipo === "inicio") || pos(a) - pos(b));
  for (const raiz of todas) {
    const fila = [raiz];
    while (fila.length) {
      // Entre os caminhos abertos, continua pelo que está desenhado antes
      fila.sort((a, b) => pos(a) - pos(b));
      const a = fila.shift()!;
      if (visto.has(a.id)) continue;
      visto.add(a.id); lista.push(a);
      fila.push(...saidas(a.id).filter((x) => !visto.has(x.id)));
    }
  }
  return lista;
}

export interface Problema { nivel: "erro" | "alerta"; texto: string; alvo?: string }
/** Erro impede o envio para aprovação; alerta só avisa. */
export function validar(f: Fluxo): Problema[] {
  const p: Problema[] = [];
  const erro = (texto: string, alvo?: string) => p.push({ nivel: "erro", texto, alvo });
  const alerta = (texto: string, alvo?: string) => p.push({ nivel: "alerta", texto, alvo });
  const formas = f.atividades.filter((a) => a.tipo !== "anotacao");
  const porId = new Map(f.atividades.map((a) => [a.id, a]));
  const raias = new Set(f.raias.map((r) => r.id));
  if (!formas.some((a) => a.tipo === "inicio")) erro("Falta o início do fluxo.");
  if (!formas.some((a) => a.tipo === "fim")) erro("Falta o fim do fluxo.");
  for (const r of f.raias) {
    if (!r.nome.trim()) erro("Há uma raia sem nome: não dá para saber quem responde.");
    else if (!f.atividades.some((a) => a.raia_id === r.id)) alerta(`A raia "${r.nome}" está vazia.`);
  }
  for (const c of f.conexoes) {
    const o = porId.get(c.origem), d = porId.get(c.destino);
    if (!o || !d) erro("Há uma seta sem origem ou destino.", c.id);
    else if (o.tipo === "fim") erro("Uma seta sai do fim do fluxo.", c.id);
    else if (d.tipo === "inicio") erro("Uma seta entra no início do fluxo.", c.id);
  }
  for (const a of formas) {
    const n = `"${nomeDe(a)}"`, saem = f.conexoes.filter((c) => c.origem === a.id), entram = f.conexoes.filter((c) => c.destino === a.id);
    if (!raias.has(a.raia_id)) erro(`${n} está sem raia, ou seja, sem responsável.`, a.id);
    if (!a.nome.trim() && a.tipo !== "paralelo") erro(`Há um item (${FORMA[a.tipo].toLowerCase()}) sem nome.`, a.id);
    if (!saem.length && !entram.length) erro(`${n} não está ligada a nada.`, a.id);
    else if (a.tipo !== "inicio" && !entram.length) erro(`Nenhuma seta chega em ${n}.`, a.id);
    else if (a.tipo !== "fim" && !saem.length) erro(`${n} não leva a lugar nenhum.`, a.id);
    if (a.tipo === "decisao") {
      if (saem.length === 1) alerta(`A decisão ${n} tem só um caminho.`, a.id);
      if (saem.length > 1 && saem.some((c) => !c.condicao?.trim())) erro(`A decisão ${n} tem caminho sem condição escrita.`, a.id);
    }
    if (a.tipo === "subprocesso" && !a.processo_ref) alerta(`O subprocesso ${n} não aponta para nenhum processo.`, a.id);
    if (a.tipo === "atividade" && !a.instrucoes?.trim() && !a.descricao?.trim() && !a.checklist.length) alerta(`${n} está sem instruções.`, a.id);
    if (a.documentos.some((d) => !docValido(d))) erro(`${n} tem documento sem título ou com link que não começa com https://.`, a.id);
  }
  return p.sort((a, b) => Number(b.nivel === "erro") - Number(a.nivel === "erro"));
}
export const docValido = (d: { titulo: string; url: string }) => !!d.titulo.trim() && /^https:\/\/\S+$/i.test(d.url.trim());

/** Um modelo pode ter partes (assunto, texto, resposta), separadas por uma linha "---". A primeira linha da parte, se terminar com dois-pontos, é o título dela. */
export function partesDoModelo(modelo: string | null | undefined): { titulo: string; texto: string }[] {
  return (modelo ?? "").split(/^\s*---\s*$/m).map((parte) => {
    const [primeira, ...resto] = parte.trim().split("\n");
    return /^[^:]{1,40}:$/.test(primeira.trim()) && resto.length ? { titulo: primeira.trim().slice(0, -1), texto: resto.join("\n").trim() } : { titulo: "Texto", texto: parte.trim() };
  }).filter((x) => x.texto);
}
/** O Outlook cola com a letra do padrão de e-mails do escritório: Verdana 10. */
export function modeloEmHtml(texto: string): string {
  const seguro = texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
  return `<div style="font-family:Verdana,Geneva,sans-serif;font-size:10pt;color:#000">${seguro}</div>`;
}
