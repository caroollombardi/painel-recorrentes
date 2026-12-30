import jsPDF from "jspdf";
import logo from "@/assets/wsa-logo.png";
import letraTitulo from "@/assets/fonts/pdf-titulo.ttf?url";
import letraTexto from "@/assets/fonts/pdf-texto.ttf?url";
import letraForte from "@/assets/fonts/pdf-forte.ttf?url";
import { dataBR } from "@/lib/datas";
import { ehPassoDeTrabalho, emOrdem, nomeDe, partesDoModelo } from "./fluxo";
import type { ProcessoLista } from "./dados";
import type { Medida } from "./medidas";
import { deQuem, type GrupoDecisoes } from "./situacao";
import type { Decisao, Fluxo, Versao } from "./tipos";

// PDFs de Processos, com as letras e a cor do manual da marca. Medidas em milímetros, letras em pontos.

const M = 20, L = 210 - M * 2, FIM = 297 - 20; // margem, largura útil e onde a página acaba
const PRETO = [10, 10, 10] as const, CINZA = [105, 99, 94] as const, LARANJA = [251, 116, 53] as const, FINO = [214, 209, 204] as const;
type Cor = readonly [number, number, number];
const ALTURA = 0.3528 * 1.42; // de pontos para milímetros, já com o espaço entre linhas

/** Troca os sinais que as letras do PDF não têm. */
export const semSinais = (t: string) => t.replace(/→|⇒/g, ">").replace(/⇔/g, "-").replace(/●/g, "•").replace(/≥ ?/g, "a partir de ").replace(/≤ ?/g, "até ").replace(/[^\n\u0020-\u007e\u00a0-\u00ff–—‘’“”•…€œŒ]/g, "");
export const nomeDeArquivo = (t: string) => t.replace(/(\d):(\d)/g, "$1-$2").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();

async function base64(url: string) {
  const b = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}
const imagem = (src: string) => new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = src; });

class Folha {
  y = M;
  private constructor(readonly doc: jsPDF) {}
  static async nova() {
    const f = new Folha(new jsPDF({ unit: "mm", format: "a4", compress: true }));
    for (const [url, nome] of [[letraTitulo, "titulo"], [letraTexto, "texto"], [letraForte, "forte"]]) { f.doc.addFileToVFS(`${nome}.ttf`, await base64(url)); f.doc.addFont(`${nome}.ttf`, nome, "normal"); }
    const i = await imagem(logo), alt = 9;
    f.doc.addImage(i, "PNG", M, M - 4, (alt * i.width) / i.height, alt);
    f.fonte("texto", 9, CINZA); f.doc.text(dataBR(new Date().toISOString()), 210 - M, M + 2, { align: "right" });
    f.y = M + 20;
    return f;
  }
  fonte(nome: string, tam: number, cor: Cor = PRETO) { this.doc.setFont(nome, "normal"); this.doc.setFontSize(tam); this.doc.setTextColor(...cor); }
  /** Muda de página se não couber. */
  cabe(altura: number) { if (this.y + altura > FIM) { this.doc.addPage(); this.y = M; } }
  texto(t: string, { tam = 10.5, cor = PRETO as Cor, letra = "texto", x = 0, larg = L - x, antes = 0, junto = 0 } = {}) {
    this.fonte(letra, tam, cor);
    const linhas = this.doc.splitTextToSize(semSinais(t).trim(), larg) as string[], h = tam * ALTURA;
    this.y += antes; this.cabe(Math.min(linhas.length, 3) * h + junto);
    for (const l of linhas) { this.cabe(h); this.fonte(letra, tam, cor); this.doc.text(l, M + x, this.y); this.y += h; }
  }
  titulo(t: string, apoio?: string) {
    this.texto(t, { letra: "titulo", tam: 25 }); this.y -= 2;
    if (apoio) this.texto(apoio, { tam: 10, cor: CINZA });
    this.y += 4;
  }
  secao(t: string, junto = 20) { this.texto(t, { letra: "forte", tam: 12, antes: 5, junto }); this.y += 1.5; }
  /** Linha entre um passo e outro. Vai junto com o passo de baixo: não sobra sozinha no fim da página nem abre a seguinte. */
  traco(junto: number) {
    this.cabe(junto); if (this.y <= M) return;
    this.doc.setDrawColor(...FINO); this.doc.setLineWidth(0.2); this.doc.line(M, this.y - 3.2, 210 - M, this.y - 3.2); this.y += 2.2;
  }
  /** Número e o que ele significa, na mesma linha. */
  numero(valor: string, t: string) {
    this.cabe(8); this.fonte("forte", 12); this.doc.text(valor, M + 13, this.y, { align: "right" });
    this.texto(t, { x: 18 }); this.y += 1.6;
  }
  fim(nome: string) {
    const n = this.doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      this.doc.setPage(i); this.doc.setFillColor(...LARANJA); this.doc.rect(0, 0, 210, 1.6, "F");
      this.fonte("texto", 8.5, CINZA); this.doc.text("Wolff e Scripes Advogados", M, 297 - 10); this.doc.text(`${i} de ${n}`, 210 - M, 297 - 10, { align: "right" });
    }
    this.doc.save(`${nomeDeArquivo(nome)}.pdf`);
  }

  /** Perguntas com lugar para marcar ou escrever a resposta: serve para levar à reunião. */
  decisoes(gs: GrupoDecisoes[], comQuem: boolean) {
    let i = 0;
    for (const { p, itens } of gs) {
      this.texto(p.nome, { letra: "forte", tam: 11, antes: 4, junto: 26 }); this.y += 0.8;
      for (const d of itens) this.pergunta(d, ++i, comQuem);
    }
  }
  private pergunta(d: Decisao, i: number, comQuem: boolean) {
    this.cabe(24); this.fonte("texto", 10.5, CINZA); this.doc.text(`${i}.`, M + 5, this.y, { align: "right" });
    this.texto(d.pergunta, { x: 8 });
    const nota = [comQuem && `Decide: ${d.quem}.`, d.prazo && `Até ${dataBR(d.prazo)}.`, d.contexto].filter(Boolean).join(" ");
    if (nota) this.texto(nota, { x: 8, tam: 9.5, cor: CINZA });
    this.y += 1.2; this.fonte("texto", 10); let x = M + 8;
    const quadrado = () => { this.doc.setDrawColor(...PRETO); this.doc.setLineWidth(0.25); this.doc.rect(x, this.y - 2.9, 3.2, 3.2); };
    for (const o of d.opcoes) {
      const t = semSinais(o), larg = this.doc.getTextWidth(t) + 5;
      if (x > M + 8 && x + larg > 210 - M) { x = M + 8; this.y += 6; }
      this.cabe(8); quadrado(); this.fonte("texto", 10); this.doc.text(t, x + 5, this.y); x += larg + 7;
    }
    if (x + 45 > 210 - M) { x = M + 8; this.y += 6.5; }
    const rotulo = d.opcoes.length ? "Outra:" : "Resposta:";
    if (d.opcoes.length) { quadrado(); x += 5; }
    this.fonte("texto", 10, d.opcoes.length ? PRETO : CINZA); this.doc.text(rotulo, x, this.y);
    this.doc.setDrawColor(...CINZA); this.doc.setLineWidth(0.15); this.doc.line(x + this.doc.getTextWidth(rotulo) + 2, this.y + 0.6, 210 - M, this.y + 0.6);
    this.y += 8.5;
  }
}

export async function pdfDecisoes(gs: GrupoDecisoes[], quem: string) {
  const f = await Folha.nova(), n = gs.reduce((s, g) => s + g.itens.length, 0);
  f.titulo("Decisões dos processos", `${quem ? `${quem}: ` : ""}${n} ${n === 1 ? "pergunta em aberto" : "perguntas em aberto"}`);
  f.decisoes(gs, !quem);
  f.fim(`WSA - Decisões${quem ? ` - ${quem}` : ""}`);
}

/** Uma folha para a conversa com o sócio: em que pé está, o que os números dizem, onde pode quebrar e o que ele decide. */
export async function pdfResumo({ frase, medidas, riscos, decisoes, quem, demais }: { frase: string; medidas: Medida[]; riscos: { valor: string; texto: string }[]; decisoes: GrupoDecisoes[]; quem: string; demais: { quem: string; n: number }[] }) {
  const f = await Folha.nova(), n = decisoes.reduce((s, g) => s + g.itens.length, 0);
  f.titulo("Processos do escritório"); f.y -= 3;
  f.texto(frase, { tam: 12 });
  const lidas = medidas.filter((m) => m.valor !== null);
  if (lidas.length) { f.secao("Como está indo"); for (const m of lidas) f.numero(m.valor!, m.antes ? `${m.texto} (${m.antes})` : m.texto); }
  if (riscos.length) { f.secao("Onde pode quebrar"); for (const r of riscos) f.numero(r.valor, r.texto); }
  if (n) { f.secao(`${n === 1 ? "1 decisão depende" : `${n} decisões dependem`} ${deQuem(quem)}`, 34); f.decisoes(decisoes, false); }
  if (demais.length) f.texto(`Também em aberto: ${demais.map((d) => `${d.quem} (${d.n})`).join(", ")}.`, { tam: 9.5, cor: CINZA, antes: 2 });
  f.fim("WSA - Processos - Resumo");
}

/** O processo inteiro para ler fora do painel. */
export async function pdfProcesso({ p, v, fluxo, situacao, documentos }: { p: ProcessoLista; v: Versao; fluxo: Fluxo; situacao: string; documentos: { titulo: string; url: string }[] }) {
  const f = await Folha.nova();
  f.titulo(p.nome, [p.codigo, p.area?.nome, p.responsavel?.nome ?? "sem responsável", situacao].filter(Boolean).join("  ·  "));
  const campo = (rotulo: string, t: string | null | undefined, x = 0) => { if (!t?.trim()) return; f.texto(rotulo, { tam: 9, cor: CINZA, x, antes: 1.4, junto: 17 }); f.texto(t, { x, tam: 10.5 }); }; // o rótulo nunca fica sozinho no fim da página
  const ligacao = (d: { titulo: string; url: string }, x: number) => { f.cabe(6); f.fonte("texto", 10.5); const t = semSinais(d.titulo); f.doc.textWithLink(t, M + x, f.y, { url: d.url }); f.doc.setDrawColor(...LARANJA); f.doc.setLineWidth(0.2); f.doc.line(M + x, f.y + 0.8, M + x + f.doc.getTextWidth(t), f.y + 0.8); f.y += 5.6; };
  campo("Objetivo", v.objetivo); campo("Descrição", v.descricao); campo("Quando começa", v.gatilho); campo("Prazo", v.sla);

  f.secao("Passo a passo", 28);
  const nome = (id: string) => { const a = fluxo.atividades.find((x) => x.id === id); return a ? nomeDe(a) : ""; };
  let n = 0;
  for (const a of emOrdem(fluxo).filter((x) => ehPassoDeTrabalho(x) || x.tipo === "decisao")) {
    const raia = fluxo.raias.find((r) => r.id === a.raia_id)?.nome;
    f.traco(24);
    if (a.tipo === "decisao") {
      f.texto(`${nomeDe(a)} (${raia})`, { x: 9, junto: 6 });
      if (a.descricao?.trim()) f.texto(a.descricao, { x: 9, tam: 10 });
      for (const c of fluxo.conexoes.filter((c) => c.origem === a.id)) f.texto(`${c.condicao || "Segue"}: ${nome(c.destino)}`, { x: 9, tam: 10, cor: CINZA });
      f.y += 2.5; continue;
    }
    f.cabe(18); f.fonte("texto", 11, CINZA); f.doc.text(String(++n), M + 5, f.y, { align: "right" });
    f.texto(nomeDe(a), { letra: "forte", tam: 11, x: 9, junto: 8 });
    f.texto([raia, a.sla && `prazo: ${a.sla}`].filter(Boolean).join("  ·  "), { x: 9, tam: 9.5, cor: CINZA });
    campo("Descrição", a.descricao, 9); campo("Como fazer", a.instrucoes, 9);
    if (a.checklist.length) campo("Conferir", a.checklist.map((t) => `• ${t}`).join("\n"), 9);
    campo("Critérios de qualidade", a.criterios, 9); campo("Regras", a.regras, 9); campo("Exceções", a.excecoes, 9); campo("Riscos", a.riscos, 9); campo("Oportunidade de automação", a.automacao, 9);
    for (const m of partesDoModelo(a.modelo)) campo(m.titulo === "Texto" ? "Modelo" : `Modelo: ${m.titulo}`, m.texto, 9);
    if (a.documentos.length) { f.texto("Documentos", { tam: 9, cor: CINZA, x: 9, antes: 1.4, junto: 6 }); for (const d of a.documentos) ligacao(d, 9); }
    f.y += 3;
  }
  if (documentos.length) { f.secao("Documentos do processo"); for (const d of documentos) ligacao(d, 0); }
  const abertas = p.decisoes.filter((d) => d.status === "aberta");
  if (abertas.length) { f.secao("Falta decidir", 30); f.decisoes([{ p, itens: abertas }], true); }
  f.fim(`${p.codigo} ${p.nome}`);
}
