import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { CADEIA, cobertura, explicar, PERGUNTAS } from "@/lib/processos/cadeia-textos";

describe("textos da cadeia de valor", () => {
  it("explica todos os macroprocessos cadastrados no SQL inicial", () => {
    const sql = readFileSync("supabase/sql/08_process_hub.sql", "utf8");
    const nomes = [...sql.matchAll(/\('(?:estrategico|finalistico|suporte)',\d+,'([^']+)'\)/g)].map((m) => m[1]);
    expect(nomes).toHaveLength(19);
    expect(nomes.filter((n) => !explicar(n))).toEqual([]);
  });
  it("continua explicando quando o nome é encurtado e não inventa para um nome novo", () => {
    expect(explicar("Prospecção")).toEqual(explicar("Prospecção e qualificação"));
    expect(explicar("Marketing")).toBeNull();
  });
  it("a tela responde também por que se chama cadeia de valor", () => {
    expect(PERGUNTAS[3]).toBe("Por que esse nome");
    expect(CADEIA).toHaveLength(4); expect(CADEIA.every(Boolean)).toBe(true);
  });
  it("conta só o que foi escrito de verdade: sem exemplo, sem arquivado e sem tema desativado", () => {
    const macros = [{ id: "a", ativo: true }, { id: "b", ativo: true }, { id: "c", ativo: false }];
    const p = (macroprocesso_id: string | null, extra = {}) => ({ macroprocesso_id, demonstrativo: false, arquivado_em: null, ...extra });
    const r = cobertura(macros, [p("a"), p("a"), p(null), p("b", { demonstrativo: true }), p("b", { arquivado_em: "2026-12-24" })]);
    expect(r).toMatchObject({ processos: 3, temas: 2, escritos: 1 }); expect(r.por("a")).toBe(2); expect(r.por("b")).toBe(0);
  });
});
