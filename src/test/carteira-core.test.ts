import { afterEach, describe, expect, it, vi } from "vitest";
import { clientePeloNome, lerNome, linhaDaCarteira, resumoDoDia, type CarTarefa } from "../../api/_lib/carteira-core";
import handler from "../../api/sync-carteira";

const HOJE = "2026-12-23";
const t = (name: string, due_on: string | null, quem: string | null = "Ana Souza"): CarTarefa =>
  ({ gid: name, name, due_on, assignee: quem ? { gid: quem, name: quem } : null });
const linha = (tarefas: CarTarefa[], extra = {}) =>
  linhaDaCarteira({ gid: "1", name: "ACME - Contrato X - Mensal", owner: { name: "Ana Souza" }, ...extra }, tarefas, "ACME", HOJE, (p) => p.name === "Bia Saiu");

describe("nome do projeto", () => {
  it("separa demanda e contrato", () => {
    expect(lerNome("ACME - Contrato X - Mensal ", "ACME")).toEqual({ demanda: "Contrato X", contrato: "Mensal", continuo: false });
    expect(lerNome("ACME - Aviso - Pró-Bono", "ACME LTDA").contrato).toBe("Pró-Bono");
    expect(lerNome("ACME G200 - Gestão de Demandas - Mensal", "ACME")).toEqual({ demanda: "G200 - Gestão de Demandas", contrato: "Mensal", continuo: true });
    expect(lerNome("OUTRA MARCA - Contrato - Ato", "ACME").demanda).toBe("OUTRA MARCA - Contrato");
    expect(lerNome("ACME - Vesting - Ato", "GRUPO (ACME)").demanda).toBe("Vesting");
    expect(lerNome("ACME - Partnership", "ACME")).toEqual({ demanda: "Partnership", contrato: null, continuo: false });
  });
  it("reconhece cliente fora do portfólio e ignora interno e modelo", () => {
    expect(clientePeloNome("NOVO CLIENTE - Vesting - Ato")).toBe("NOVO CLIENTE");
    expect(clientePeloNome("WSA - Fulano - Ato")).toBeNull();
    expect(clientePeloNome("[NOME DO CLIENTE] - [DEMANDA] - Ato")).toBeNull();
    expect(clientePeloNome("Registro de Marcas - Vários - Sem Contrato")).toBeNull();
    expect(clientePeloNome("Pessoas & Cultura")).toBeNull();
  });
});

describe("situação", () => {
  it("segue a ordem das regras", () => {
    expect(linha([]).situacao).toBe("sem_tarefa");
    expect(linha([t("Minuta", null)]).situacao).toBe("sem_data");
    expect(linha([t("Minuta", HOJE)]).situacao).toBe("em_dia"); // vence hoje: ainda no prazo
    expect(linha([t("FUP - cliente", "2027-01-05")]).situacao).toBe("aguardando");
    expect(linha([t("FUP - cliente", "2027-01-05"), t("Minuta", "2026-12-20")])).toMatchObject({ situacao: "atrasado", atrasadas: 1, proxima: "Minuta", atraso_desde: "2026-12-20" });
    expect(linha([t("Minuta", "2026-12-20")], { current_status_update: { status_type: "on_hold" } }).situacao).toBe("em_espera");
  });
  it("marca quem saiu e conta sem dono", () => {
    const l = linha([t("Minuta", HOJE, "Bia Saiu")], { owner: { name: "Bia Saiu" } });
    expect(l).toMatchObject({ dono_saiu: true, com_quem_saiu: true });
    expect(resumoDoDia([l, linha([], { owner: null }), linha([])])).toMatchObject({ abertos: 3, sem_dono: 2, parados: 2 });
  });
});

describe("rota de sincronização", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  const rodar = async (perfil: string | null, clientes = [{ gid: "c1", name: "ACME", resource_type: "portfolio" }]) => {
    for (const [k, v] of Object.entries({ ASANA_PAT: "p", ASANA_WORKSPACE: "w", VITE_SUPABASE_URL: "https://s", VITE_SUPABASE_PUBLISHABLE_KEY: "a", SUPABASE_SECRET_KEY: "sb_x" })) vi.stubEnv(k, v);
    vi.stubEnv("SUPABASE_URL", "");
    const escritas: { url: string; metodo: string; corpo: any }[] = [];
    const proj = (gid: string, name: string, x = {}) => ({ gid, name, resource_type: "project", completed: false, archived: false, owner: { gid: "u1", name: "Ana Souza" }, ...x });
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any = {}) => {
      const ok = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
      if (url.includes("/auth/v1/user")) return perfil ? ok({ id: "eu" }) : new Response("", { status: 401 });
      if (url.includes("user_roles")) return ok([{ role: perfil }]);
      if (init.method) { escritas.push({ url, metodo: init.method, corpo: init.body ? JSON.parse(init.body) : null }); return new Response(null, { status: 201 }); }
      if (url.includes("dashboard_data?select")) return ok([]);
      if (url.includes("/equipe?")) return ok([{ nome: "Bia Saiu", apelidos: [], ativo: false }]);
      if (url.includes("carteira_projetos?select=projeto_gid")) return ok([{ projeto_gid: "velho", sincronizado_em: "2026-01-01T00:00:00+00:00" }]);
      if (url.includes("carteira_projetos?select=*")) return ok(escritas[0]?.corpo ?? []);
      if (url.includes("/portfolios/1211533229884728/items")) return ok({ data: clientes });
      if (url.includes("/portfolios/c1/items")) return ok({ data: [proj("1", "ACME - Contrato X - Mensal"), proj("2", "ACME - Fechado - Ato", { completed: true })] });
      if (url.includes("/workspaces/w/projects")) return ok({ data: [proj("1", "ACME - Contrato X - Mensal"), proj("2", "ACME - Fechado - Ato"), proj("3", "NOVO - Vesting - Ato"), proj("4", "WSA - Lead - Ato")] });
      if (url.includes("/users")) return ok({ data: [{ gid: "u1", name: "Ana Souza" }] });
      if (url.includes("/tasks")) return ok({ data: [{ gid: "t", name: "Minuta", completed: false, due_on: "2020-01-01", assignee: { gid: "u9", name: "Fora do Asana" } }] });
      throw new Error(`url inesperada: ${url}`);
    }));
    let status = 0; let corpo: any;
    const res: any = { status: (s: number) => { status = s; return res; }, json: (c: any) => { corpo = c; return res; } };
    await handler({ headers: { authorization: "Bearer x" }, query: {} } as any, res);
    return { status, corpo, escritas };
  };

  it("grava os abertos, tira os que saíram e registra o dia", async () => {
    const { status, corpo, escritas } = await rodar("gestao");
    expect(status).toBe(200);
    expect(corpo).toMatchObject({ abertos: 2, lidos: 2, pendentes: 0, removidos: 1 });
    expect(escritas[0].corpo.map((l: any) => [l.cliente, l.demanda, l.fora_portfolio]).sort()).toEqual([["ACME", "Contrato X", false], ["NOVO", "Vesting", true]]);
    expect(escritas[0].corpo[0]).toMatchObject({ situacao: "atrasado", com_quem_saiu: true, dono_saiu: false });
    expect(escritas.find((e) => e.metodo === "DELETE")!.url).toContain("in.(velho)");
    expect(escritas.find((e) => e.corpo?.file_name === "__carteira_avancos__")!.corpo.data).toEqual({ 1: null, 3: null });
    expect(escritas.at(-1)!.corpo[0]).toMatchObject({ abertos: 2, atrasados: 2 });
  });
  it("recusa quem não está logado e o perfil indicadores", async () => {
    expect((await rodar(null)).status).toBe(401);
    expect((await rodar("indicadores")).status).toBe(403);
  });
  it("não apaga nada se o Asana voltar vazio", async () => {
    const { status, escritas } = await rodar("gestao", []);
    expect(status).toBe(500);
    expect(escritas).toHaveLength(0);
  });
});
