import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { explicar } from "@/lib/processos/cadeia-textos";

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
});
