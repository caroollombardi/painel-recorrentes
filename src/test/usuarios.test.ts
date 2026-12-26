import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler, { validarNovo } from "../../api/usuarios";

const EU = "11111111-1111-4111-8111-111111111111", OUTRO = "22222222-2222-4222-8222-222222222222";
let chamadas: { url: string; metodo: string; corpo: any }[];
let admin = true;

function pedir(method: string, body?: unknown) {
  const r: any = { status: (c: number) => { r.codigo = c; return r; }, json: (j: unknown) => { r.corpo = j; return r; } };
  return handler({ method, body, headers: { authorization: "Bearer x" } } as any, r).then(() => r);
}
beforeEach(() => {
  chamadas = []; admin = true;
  process.env.SUPABASE_URL = "https://s"; process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "a"; process.env.SUPABASE_SECRET_KEY = "sb_x";
  vi.stubGlobal("fetch", async (url: string, init: any = {}) => {
    chamadas.push({ url, metodo: init.method ?? "GET", corpo: init.body && JSON.parse(init.body) });
    const j = url.endsWith("/auth/v1/user") ? { id: EU } : url.includes("user_roles?select") ? (admin ? [{ role: "admin" }] : [])
      : url.includes("profiles?select") ? [{ is_active: true }] : url.endsWith("generate_link") ? { hashed_token: "chave123" } : url.endsWith(`/admin/users/${OUTRO}`) ? { id: OUTRO, email: "ana@wsa.adv.br" } : url.includes("per_page") ? { users: [{ id: OUTRO, last_sign_in_at: "2026-12-01", banned_until: "2099-01-01" }] } : { id: OUTRO };
    return new Response(JSON.stringify(j), { status: 200 });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("gestão de usuários", () => {
  const escritas = () => chamadas.filter((c) => c.metodo !== "GET");
  it("recusa quem não é administrador, sem gravar nada", async () => {
    admin = false;
    const r = await pedir("POST", { acao: "desativar", id: OUTRO });
    expect(r.codigo).toBe(403); expect(escritas()).toEqual([]);
  });
  it("não deixa desativar a si mesmo nem aceita id estranho", async () => {
    expect((await pedir("POST", { acao: "desativar", id: EU })).codigo).toBe(400);
    expect((await pedir("POST", { acao: "desativar", id: "x&or=1" })).codigo).toBe(400);
    expect(escritas()).toEqual([]);
  });
  it("desativar marca o perfil e bloqueia o login; ativar libera", async () => {
    await pedir("POST", { acao: "desativar", id: OUTRO });
    expect(escritas().map((c) => c.corpo)).toEqual([{ is_active: false }, { ban_duration: "876000h" }]);
    chamadas = []; await pedir("POST", { acao: "ativar", id: OUTRO });
    expect(escritas().map((c) => c.corpo)).toEqual([{ is_active: true }, { ban_duration: "none" }]);
  });
  it("cria já confirmado, com o acesso escolhido e devolve a chave do link, nunca a senha", async () => {
    const r = await pedir("POST", { acao: "criar", nome: "Ana", email: "Ana@wsa.adv.br", perfil: "viewer" });
    expect(r.corpo).toEqual({ ok: true, chave: "chave123", email: "ana@wsa.adv.br" });
    const senhas = escritas()[0].corpo.password; expect(senhas.length).toBeGreaterThan(30); expect(JSON.stringify(r.corpo)).not.toContain(senhas);
    expect(escritas()[0].corpo).toMatchObject({ email: "ana@wsa.adv.br", email_confirm: true });
    expect(escritas()[1].corpo).toEqual({ user_id: OUTRO, role: "viewer", assigned_by: EU });
  });
  it("gera o link de senha pelo id da pessoa, só para administradores", async () => {
    expect((await pedir("POST", { acao: "link", id: OUTRO })).corpo).toEqual({ ok: true, chave: "chave123", email: "ana@wsa.adv.br" });
    expect(escritas().map((c) => c.corpo)).toEqual([{ type: "recovery", email: "ana@wsa.adv.br" }]);
    expect((await pedir("POST", { acao: "link", id: "../users" })).codigo).toBe(400);
    admin = false; expect((await pedir("POST", { acao: "link", id: OUTRO })).codigo).toBe(403);
  });
  it("valida os campos", () => {
    expect(validarNovo({ nome: "Ana", email: "a@b", perfil: "viewer" })).toMatch(/E-mail/);
    expect(validarNovo({ nome: "Ana", email: "a@b.c", perfil: "dono" })).toMatch(/acesso/);
  });
  it("lista último acesso e bloqueio", async () => {
    expect((await pedir("GET")).corpo.usuarios[OUTRO]).toEqual({ ultimoAcesso: "2026-12-01", bloqueado: true });
  });
});
