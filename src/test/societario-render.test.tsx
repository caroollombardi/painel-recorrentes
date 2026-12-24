import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
// Data fixa: as contas dependem de "hoje" e o teste passaria a falhar com o passar dos dias
vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-15T15:00:00Z") });
const projetos = [
  { projeto_gid:"1", projeto_nome:"IW EVENTO DIGITAL", url:null, aberto_em:"2026-06-01", kickoff_em:"2026-06-17", cronograma_em:"2026-07-08", primeira_entrega_em:"2026-07-28", ultima_entrega_em:"2026-08-14", entregas:4, assinatura_em:null, encerrado_em:null, encerrado:false, pausado:false, ultima_movimentacao_em:"2026-10-28", fups:6, ultimo_fup_em:"2026-10-28", du_abertura_kickoff:12, du_kickoff_cronograma:15, du_kickoff_primeira_entrega:29, dc_kickoff_encerramento:null, du_sem_movimentacao:13, com_quem:"cliente", origem_com_quem:"regra", aguardando_desde:"2026-10-28", fups_na_espera:1, dias_espera_cliente:0, du_aguardando_cliente:13 },
  { projeto_gid:"2", projeto_nome:"MOVARTE - Holding", url:null, aberto_em:"2026-10-27", kickoff_em:"2026-10-28", cronograma_em:null, primeira_entrega_em:"2026-11-05", ultima_entrega_em:"2026-11-09", entregas:3, assinatura_em:null, encerrado_em:null, encerrado:false, pausado:false, ultima_movimentacao_em:"2026-11-13", fups:0, ultimo_fup_em:null, du_abertura_kickoff:1, du_kickoff_cronograma:null, du_kickoff_primeira_entrega:6, dc_kickoff_encerramento:null, du_sem_movimentacao:1 },
  { projeto_gid:"3", projeto_nome:"ALLIE - Subsidiária", url:null, aberto_em:"2026-06-01", kickoff_em:"2026-06-10", cronograma_em:null, primeira_entrega_em:"2026-09-22", ultima_entrega_em:"2026-09-22", entregas:1, assinatura_em:null, encerrado_em:null, encerrado:false, pausado:false, ultima_movimentacao_em:"2026-10-19", fups:7, ultimo_fup_em:"2026-10-19", du_abertura_kickoff:7, du_kickoff_cronograma:null, du_kickoff_primeira_entrega:74, dc_kickoff_encerramento:null, du_sem_movimentacao:20, com_quem:"cliente", origem_com_quem:"marcador", aguardando_desde:"2026-09-22", fups_na_espera:7, dias_espera_cliente:56, du_aguardando_cliente:40 },
];
const esperas = [
  { id:"e1", projeto_gid:"3", projeto_nome:"ALLIE - Subsidiária", tarefa:"Aguardando cliente · retorno", inicio:"2026-09-22", fim:null, url:null, aberta:true, du_espera:40 },
  { id:"e2", projeto_gid:"3", projeto_nome:"ALLIE - Subsidiária", tarefa:"Aguardando cliente · docs", inicio:"2026-06-15", fim:"2026-06-26", url:null, aberta:false, du_espera:9 },
  { id:"e3", projeto_gid:"1", projeto_nome:"IW EVENTO DIGITAL", tarefa:"Aguardando cliente · minuta", inicio:"2026-08-03", fim:"2026-08-10", url:null, aberta:false, du_espera:5 },
];
const hoje = new Date().toISOString().slice(0, 10);
const base = [
  // aberto antes do fluxo: não conta
  { projeto_gid:"1", projeto_nome:"IW EVENTO DIGITAL", url:null, aberto_em:"2026-06-01", kickoff_em:"2026-06-17", cronograma_em:"2026-07-08", primeira_entrega_em:"2026-07-28", encerrado:false, pausado:false, com_quem:"cliente", origem_com_quem:"regra" },
  // kickoff, sem cronograma, entrega ok, sem marcador: 2 de 4
  { projeto_gid:"4", projeto_nome:"POSTO TESTE", url:null, aberto_em:"2026-07-20", kickoff_em:"2026-07-22", cronograma_em:null, primeira_entrega_em:"2026-08-10", encerrado:false, pausado:false, com_quem:"cliente", origem_com_quem:"regra" },
  // sem kickoff há tempo: 0 de 1
  { projeto_gid:"5", projeto_nome:"SEM KICKOFF LTDA", url:null, aberto_em:"2026-08-01", kickoff_em:null, cronograma_em:null, primeira_entrega_em:null, encerrado:false, pausado:false, com_quem:"wsa", origem_com_quem:"regra" },
  // aberto hoje: nada cobrado ainda
  { projeto_gid:"6", projeto_nome:"NOVO", url:null, aberto_em:hoje, kickoff_em:null, cronograma_em:null, primeira_entrega_em:null, encerrado:false, pausado:false, com_quem:"wsa", origem_com_quem:"regra" },
];
const radar = [{ projeto_gid:"9", projeto_nome:"J8 IMÓVEIS - Modelo das Unidades J8 - Ato", url:null, time_nome:null, responsavel:"Luiza Rafaela Ribeiro", tarefas_societario:19, tarefas_atribuidas:23, tarefas_documento:8, documentos:["Elaboração do Contrato Social"] }];
const docs = [{ id:"2:CCVQ", projeto_nome:"MOVARTE", documento:"Alteração contratual", produzido_em:"2026-11-04", esqueleto_validado:false, exigido:true, url:null },
  { id:"2:CS", projeto_nome:"MOVARTE", documento:"Contrato social", produzido_em:"2026-11-03", esqueleto_validado:true, exigido:true, url:null }];
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: (t: string) => ({ select: async () => ({ data: ({ vw_societario_projetos: projetos, vw_societario_esperas: esperas, societario_projetos: base, societario_fora_radar: radar } as any)[t] ?? docs, error: null }) }),
  storage: { from: () => ({ list: async () => ({ data: [] }), createSignedUrl: async () => ({}) }) },
}}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, hasRole: () => true }) }));
import { IndicadoresSocietario } from "@/components/indicadores/IndicadoresSocietario";
describe("render societário", () => {
  it("mostra os indicadores", async () => {
    render(<IndicadoresSocietario />);
    await waitFor(() => expect(screen.getByText("Abertura → kickoff")).toBeTruthy());
    expect(screen.getAllByText("50%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("6,7 d").length).toBeGreaterThan(0);
    expect(screen.getAllByText("IW EVENTO DIGITAL").length).toBeGreaterThan(0);
  });

  it("S7: média até o cliente responder e média das esperas em aberto", async () => {
    render(<IndicadoresSocietario />);
    await waitFor(() => expect(screen.getByText("Tempo em aguardo do cliente")).toBeTruthy());
    expect(screen.getByText("7 d")).toBeTruthy();   // (9 + 5) / 2 respondidas no ano
    expect(screen.getByText("40 d")).toBeTruthy();  // 1 em aberto
  });
  it("filtro da tabela e coluna da tarefa Aguardando cliente", async () => {
    render(<IndicadoresSocietario />);
    await waitFor(() => expect(screen.getByText("Tempo em aguardo do cliente")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Aguardando cliente sem tarefa/ }));
    expect(screen.getByText("falta criar")).toBeTruthy();          // IW: cliente pela regra, sem tarefa
    expect(screen.queryByText(/aberta desde/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Com tarefa/ }));
    expect(screen.getByText("aberta desde 22/09")).toBeTruthy();   // Allie
    expect(screen.queryByText("falta criar")).toBeNull();
  });

  it("S0: aderência ao fluxo conta só os marcos que já deveriam existir", async () => {
    render(<IndicadoresSocietario />);
    await waitFor(() => expect(screen.getByText("Aderência ao fluxo")).toBeTruthy());
    expect(screen.getByText("40%")).toBeTruthy();  // 2 de 5 marcos
    expect(screen.getByText(/2 de 5 marcos registrados/)).toBeTruthy();
  });
  it("alerta de projeto fora do radar", async () => {
    render(<IndicadoresSocietario />);
    await waitFor(() => expect(screen.getByText(/parece ser de Societário mas está fora do time/)).toBeTruthy());
    fireEvent.click(screen.getByText(/parece ser de Societário/));
    expect(screen.getByText("J8 IMÓVEIS - Modelo das Unidades J8 - Ato")).toBeTruthy();
    expect(screen.getByText(/19 de 23 tarefas com o time de Societário/)).toBeTruthy();
  });

  it("S0 lista os projetos tratados como sem kickoff", async () => {
    render(<IndicadoresSocietario />);
    await waitFor(() => expect(screen.getByText("Aderência ao fluxo")).toBeTruthy());
    expect(screen.getByText(/2 projetos tratados/)).toBeTruthy();   // SEM KICKOFF LTDA e NOVO
  });
});
