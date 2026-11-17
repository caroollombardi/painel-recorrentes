import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
const projetos = [
  { projeto_gid:"1", projeto_nome:"IW EVENTO DIGITAL", url:null, aberto_em:"2026-06-01", kickoff_em:"2026-06-17", cronograma_em:"2026-07-08", primeira_entrega_em:"2026-07-28", ultima_entrega_em:"2026-08-14", entregas:4, assinatura_em:null, encerrado_em:null, encerrado:false, pausado:false, ultima_movimentacao_em:"2026-10-28", fups:6, ultimo_fup_em:"2026-10-28", du_abertura_kickoff:12, du_kickoff_cronograma:15, du_kickoff_primeira_entrega:29, dc_kickoff_encerramento:null, du_sem_movimentacao:13, com_quem:"cliente", origem_com_quem:"regra", aguardando_desde:"2026-10-28", fups_na_espera:1, dias_espera_cliente:0, du_aguardando_cliente:13 },
  { projeto_gid:"2", projeto_nome:"MOVARTE - Holding", url:null, aberto_em:"2026-10-27", kickoff_em:"2026-10-28", cronograma_em:null, primeira_entrega_em:"2026-11-05", ultima_entrega_em:"2026-11-09", entregas:3, assinatura_em:null, encerrado_em:null, encerrado:false, pausado:false, ultima_movimentacao_em:"2026-11-13", fups:0, ultimo_fup_em:null, du_abertura_kickoff:1, du_kickoff_cronograma:null, du_kickoff_primeira_entrega:6, dc_kickoff_encerramento:null, du_sem_movimentacao:1 },
];
const docs = [{ id:"2:CCVQ", projeto_nome:"MOVARTE", documento:"Alteração contratual", produzido_em:"2026-11-04", esqueleto_validado:false, exigido:true, url:null },
  { id:"2:CS", projeto_nome:"MOVARTE", documento:"Contrato social", produzido_em:"2026-11-03", esqueleto_validado:true, exigido:true, url:null }];
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: (t: string) => ({ select: async () => ({ data: t === "vw_societario_projetos" ? projetos : docs, error: null }) }),
  storage: { from: () => ({ list: async () => ({ data: [] }), createSignedUrl: async () => ({}) }) },
}}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, hasRole: () => true }) }));
import { IndicadoresSocietario } from "@/components/indicadores/IndicadoresSocietario";
describe("render societário", () => {
  it("mostra os indicadores", async () => {
    render(<IndicadoresSocietario />);
    await waitFor(() => expect(screen.getByText("Abertura → kickoff")).toBeTruthy());
    expect(screen.getAllByText("50%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("6,5 d").length).toBeGreaterThan(0);
    expect(screen.getAllByText("IW EVENTO DIGITAL").length).toBeGreaterThan(0);
  });
});
