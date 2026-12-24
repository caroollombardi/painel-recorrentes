import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) } } }));
import { aoAtualizar, atualizarTudo, estadoAtualizacao } from "@/lib/atualizar-tudo";

const resposta = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status });

describe("botão Atualizar", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lê todas as partes, continua a que veio incompleta e avisa as telas", async () => {
    const chamadas: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      chamadas.push(u);
      return resposta(u === "/api/sync-carteira" ? { ok: true, pendentes: 3, rodada: "2026-12-23T10:00:00.000Z" } : { ok: true, pendentes: 0 });
    }));
    const reler = vi.fn(); const parar = aoAtualizar(reler);
    await atualizarTudo(); parar();
    expect(chamadas).toContain("/api/sync-carteira?rodada=2026-12-23T10%3A00%3A00.000Z");
    expect(new Set(chamadas.map((c) => c.split("?")[0])).size).toBe(6);
    expect(reler).toHaveBeenCalledTimes(estadoAtualizacao().total);
    expect(estadoAtualizacao()).toMatchObject({ rodando: false, resultado: { erro: false } });
  });

  it("faz uma leitura por vez", async () => {
    let juntas = 0, maximo = 0;
    vi.stubGlobal("fetch", vi.fn(async () => { maximo = Math.max(maximo, ++juntas); await new Promise((ok) => setTimeout(ok, 2)); juntas--; return resposta({ ok: true }); }));
    await atualizarTudo();
    expect(maximo).toBe(1);
  });

  it("uma parte com erro não impede as outras e é citada pelo nome", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async (u: string) => (u.includes("prospeccao") ? resposta({ error: "x" }, 500) : resposta({ ok: true }))));
    vi.useFakeTimers();
    const fim = atualizarTudo(); await vi.runAllTimersAsync(); await fim; vi.useRealTimers();
    expect(estadoAtualizacao().feitas).toBe(estadoAtualizacao().total);
    expect(estadoAtualizacao().resultado).toMatchObject({ erro: true, texto: expect.stringContaining("prospecção") });
  });
});
