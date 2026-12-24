import { describe, expect, it } from "vitest";
import { absoluto, CABECA, emOrdem, encaixar, inicioDaRaia, moverRaia, novaAtividade, raiaNoPonto, semAtividades, validar, virar } from "@/lib/processos/fluxo";
import type { Atividade, Fluxo, TipoForma } from "@/lib/processos/tipos";

const at = (id: string, tipo: TipoForma, raia: string, x: number, extra: Partial<Atividade> = {}): Atividade => ({ ...novaAtividade(tipo, raia), id, nome: id, x, y: 40, ...extra });
const c = (origem: string, destino: string, condicao: string | null = null) => ({ id: `${origem}-${destino}`, origem, destino, origem_lado: "d" as const, destino_lado: "e" as const, condicao });
const fluxo = (): Fluxo => ({
  orientacao: "horizontal",
  raias: [{ id: "r1", nome: "Cliente", tipo: "participante", ordem: 1, tamanho: 150 }, { id: "r2", nome: "Jurídico", tipo: "area", ordem: 2, tamanho: 200 }],
  atividades: [at("ini", "inicio", "r1", 60), at("fazer", "atividade", "r2", 200, { instrucoes: "Como fazer" }), at("ok", "decisao", "r2", 400), at("fim", "fim", "r1", 600)],
  conexoes: [c("ini", "fazer"), c("fazer", "ok"), c("ok", "fim", "Sim"), c("ok", "fazer", "Não")],
});

describe("fluxo em raias", () => {
  it("fluxo completo não tem problema", () => expect(validar(fluxo())).toEqual([]));
  it("acha a raia pelo ponto e prende a atividade dentro dela", () => {
    const f = fluxo();
    expect(raiaNoPonto(f, 0, 149)?.id).toBe("r1"); expect(raiaNoPonto(f, 0, 150)?.id).toBe("r2"); expect(raiaNoPonto(f, 0, 351)).toBeNull();
    const a = encaixar(f, f.atividades[1], f.raias[0], { x: -50, y: 140 });
    expect(a).toMatchObject({ raia_id: "r1", x: CABECA + 10, y: 150 - 60 - 10 });
  });
  it("reordenar raias leva junto o que está nelas", () => {
    const f = moverRaia(fluxo(), "r2", -1);
    expect(inicioDaRaia(f, "r1")).toBe(200);
    expect(absoluto(f, f.atividades[1])).toEqual({ x: 200, y: 40 });
    expect(moverRaia(f, "r2", -1)).toBe(f);
  });
  it("virar duas vezes volta ao mesmo desenho", () => {
    const f = fluxo(), v = virar(virar(f));
    expect(v.atividades).toEqual(f.atividades); expect(v.conexoes).toEqual(f.conexoes);
  });
  it("lê na ordem das setas, mesmo com volta", () => expect(emOrdem(fluxo()).map((a) => a.id)).toEqual(["ini", "fazer", "ok", "fim"]));
  it("apagar uma atividade apaga as setas dela", () => expect(semAtividades(fluxo(), new Set(["ok"])).conexoes.map((x) => x.id)).toEqual(["ini-fazer"]));
  it("aponta o que falta", () => {
    const f = fluxo();
    f.conexoes = [c("ini", "fazer"), c("fazer", "ok"), c("ok", "fim"), c("ok", "fazer", "Não"), c("fim", "ini")];
    f.atividades.push(at("solta", "atividade", "r2", 700), at("sub", "subprocesso", "r2", 800));
    f.atividades[1].documentos = [{ tipo: "documento", titulo: "Minuta", url: "http://x" }];
    const t = validar(f).map((p) => `${p.nivel}: ${p.texto}`).join("\n");
    for (const x of ["caminho sem condição", "sai do fim", '"solta" não está ligada', "link que não começa", "não aponta para nenhum processo", '"solta" está sem instruções']) expect(t).toContain(x);
    expect(validar({ ...f, atividades: [], conexoes: [] }).map((p) => p.texto)).toEqual(expect.arrayContaining(["Falta o início do fluxo.", "Falta o fim do fluxo."]));
  });
});
