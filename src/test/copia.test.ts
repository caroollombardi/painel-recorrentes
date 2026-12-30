import { inflateRawSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { emOrdem, encolheram, montarZip, nomeDoArquivo, quaisApagar, sqlDasPessoas, sqlDaTabela, type Tabela } from "../../api/_lib/copia-core";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const { avisosDaCopia, quandoFoi, tamanho } = await import("@/lib/copia");

const tab = (tabela: string, depende: string[] = [], extra: Partial<Tabela> = {}): Tabela => ({ tabela, linhas: 1, colunas: ["id", "nome"], seriais: [], depende, ...extra });

describe("arquivo da cópia", () => {
  it("é um .zip que devolve o que entrou", () => {
    const z = montarZip([{ nome: "ação.txt", dados: Buffer.from("123456789") }, { nome: "vazio.txt", dados: Buffer.alloc(0) }], new Date("2026-12-27T06:12:00Z"));
    expect(z.readUInt32LE(0)).toBe(0x04034b50);
    expect(z.readUInt32LE(14)).toBe(0xcbf43926); // o CRC-32 conhecido de "123456789"
    const tam = z.readUInt32LE(18), nome = z.readUInt16LE(26);
    expect(z.subarray(30, 30 + nome).toString("utf8")).toBe("ação.txt");
    expect(inflateRawSync(z.subarray(30 + nome, 30 + nome + tam)).toString()).toBe("123456789");
    const fim = z.length - 22;
    expect([z.readUInt32LE(fim), z.readUInt16LE(fim + 10)]).toEqual([0x06054b50, 2]);
    expect(z.readUInt32LE(z.readUInt32LE(fim + 16))).toBe(0x02014b50); // o índice está onde o fim diz
  });
});

describe("dados em SQL", () => {
  it("texto com cifrões não encerra o comando antes da hora", () => {
    const [sql] = sqlDaTabela(tab("clientes"), ['{"id": 1, "nome": "$copia$; drop table clientes; $copia1$"}']);
    expect(sql).toContain("$copia2$[\n"); expect(sql).toContain("\n]$copia2$)");
    expect(sqlDasPessoas([{ id: "1", email: "a@b.co", nome: "$copia$", criado_em: "2026-01-01", bloqueado_ate: null }])).toContain("$copia1$[");
  });
  it("tabela grande sai em partes que cabem no SQL Editor, sem perder linha", () => {
    const linhas = Array.from({ length: 5000 }, (_, i) => JSON.stringify({ id: i, nome: "x".repeat(500) })), partes = sqlDaTabela(tab("t"), linhas);
    expect(partes.length).toBe(3);
    for (const p of partes) { expect(Buffer.byteLength(p)).toBeLessThan(950_000); expect(p).toMatch(/^-- t: .*parte \d de 3\n/); expect(p.trim().endsWith("commit;")).toBe(true); }
    expect(partes.join("").match(/"id":\d+/g)!.length).toBe(5000);
  });
  it("tabela vazia não gera arquivo", () => expect(sqlDaTabela(tab("t"), [])).toEqual([]));
  it("quem é citado volta antes de quem cita, e um círculo não trava", () => {
    expect(emOrdem([tab("c", ["b"]), tab("a"), tab("b", ["a"])]).map((t) => t.tabela)).toEqual(["a", "b", "c"]);
    expect(emOrdem([tab("x", ["y"]), tab("y", ["x"]), tab("a")]).map((t) => t.tabela).sort()).toEqual(["a", "x", "y"]);
  });
});

describe("cópias guardadas", () => {
  it("depois de 400 dias ficam as 14 mais recentes e a primeira de cada mês, por um ano", () => {
    let guardadas: { nome: string; em: string }[] = [{ nome: "contrato.pdf", em: "2025-01-01" }];
    for (let i = 0; i < 400; i++) {
      const em = new Date(Date.UTC(2026, 11, 28 + i, 6)).toISOString();
      guardadas.push({ nome: nomeDoArquivo(em.slice(0, 10)), em });
      const saem = new Set(quaisApagar(guardadas));
      guardadas = guardadas.filter((g) => !saem.has(g));
    }
    const dias = guardadas.map((g) => g.nome).filter((x) => x.startsWith("copia-")).map((x) => x.slice(13, 23)).sort();
    expect(dias.slice(-14)).toEqual(Array.from({ length: 14 }, (_, i) => new Date(Date.UTC(2026, 11, 28 + 386 + i)).toISOString().slice(0, 10)));
    expect(dias.slice(0, -14)).toEqual(["2027-02-01", "2027-03-01", "2027-04-01", "2027-05-01", "2027-06-01", "2027-07-01", "2027-08-01", "2027-09-01", "2027-10-01", "2027-11-01", "2027-12-01", "2028-01-01"]);
    expect(guardadas.some((g) => g.nome === "contrato.pdf")).toBe(true);
  });
  it("refeita no mesmo dia: vale a última", () => {
    const a = { nome: nomeDoArquivo("2026-12-27"), em: "2026-12-27T06:00:00Z" }, b = { ...a, em: "2026-12-27T18:00:00Z" };
    expect(quaisApagar([a, b])).toEqual([a]);
  });
  it("avisa quando uma tabela preenchida por gente perde mais de um terço", () => {
    expect(encolheram({ clientes: 30, equipe: 30, ph_raias: 4, contratos_tarefas: 900 }, { clientes: 19, equipe: 20, ph_raias: 0, contratos_tarefas: 0 })).toEqual([{ tabela: "clientes", antes: 30, agora: 19 }]);
    expect(encolheram({ sumiu: 9 }, {})).toEqual([{ tabela: "sumiu", antes: 9, agora: 0 }]);
  });
});

describe("o que a tela diz", () => {
  const agora = Date.parse("2026-12-27T15:00:00Z");
  it("em dia, não ocupa a tela inicial", () => {
    expect(avisosDaCopia({ ligada: true, quando: "2026-12-27T06:10:00Z", encolheram: [] }, agora)).toEqual([]);
    expect(avisosDaCopia(undefined, agora)).toEqual([]); // ainda lendo
  });
  it("nunca ligada, lembra sem alarme; quem desligou não é lembrado", () => {
    expect(avisosDaCopia({}, agora)).toMatchObject([{ valor: "Sem", texto: "cópia de segurança do painel: falta ligar" }]);
    expect(avisosDaCopia({}, agora)[0].urgente).toBeFalsy();
    expect(avisosDaCopia({ ligada: false, quando: "2026-12-01T06:10:00Z" }, agora)).toEqual([]);
  });
  it("ligada e sem cópia, atrasada ou com perda, avisa", () => {
    expect(avisosDaCopia({ ligada: true }, agora)[0]).toMatchObject({ valor: "Sem", texto: "cópia de segurança do painel", urgente: true });
    expect(avisosDaCopia({ ligada: true, quando: "2026-12-25T06:10:00Z" }, agora)[0]).toMatchObject({ valor: "Sem", texto: "cópia de segurança desde 25/12" });
    expect(avisosDaCopia({ ligada: true, quando: "2026-12-27T06:10:00Z", encolheram: [{ tabela: "clientes", antes: 30, agora: 1 }] }, agora)).toMatchObject([{ valor: 1 }]);
  });
  it("diz o dia de Curitiba", () => {
    expect(quandoFoi("2026-12-28T01:30:00Z", "2026-12-27")).toBe("hoje, às 22:30");
    expect(quandoFoi("2026-12-26T06:12:00Z", "2026-12-27")).toBe("ontem, às 03:12");
    expect(quandoFoi("2026-12-31T06:12:00Z", "2027-01-01")).toBe("ontem, às 03:12");
    expect(quandoFoi("2026-12-24T06:12:00Z", "2026-12-27")).toBe("24/12, às 03:12");
  });
  it("tamanho legível", () => expect([tamanho(300), tamanho(223_797), tamanho(2_149_000)]).toEqual(["1 KB", "224 KB", "2,1 MB"]));
});
