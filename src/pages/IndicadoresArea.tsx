import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { Abas, dataHora, Pagina } from "@/components/minimal";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { aoAtualizar } from "@/lib/atualizar-tudo";
import { IndicadoresContratos } from "@/components/indicadores/IndicadoresContratos";
import { IndicadoresSocietario } from "@/components/indicadores/IndicadoresSocietario";

const Registros = lazy(() => import("./RegistrosDashboard"));
const Eficiencia = lazy(() => import("./processos/Eficiencia"));

type Ver = "contratos" | "societario" | "registros" | "eficiencia";

/** Todos os indicadores em um lugar só. A aba fica no endereço, para dar para mandar o link dela. */
export default function IndicadoresArea() {
  const { somenteIndicadores } = useAuth();
  const [params, setParams] = useSearchParams();
  const [versao, setVersao] = useState(0);
  const [lidoEm, setLidoEm] = useState<string | null>(null);
  // O perfil "Indicadores e processos" já não via os registros na junta: continua sem ver
  const abas: [Ver, string][] = [["contratos", "Contratos"], ["societario", "Societário"], ...(somenteIndicadores ? [] : [["registros", "Registros na junta"] as [Ver, string]]), ["eficiencia", "Eficiência"]];
  const ver = abas.find(([id]) => id === params.get("ver"))?.[0] ?? "contratos";
  const aoLer = useCallback((quando: string | null) => setLidoEm(quando), []);

  useEffect(() => aoAtualizar(() => setVersao((v) => v + 1)), []);

  // Hora da última leitura da aba aberta. Registros e Eficiência avisam a própria hora
  useEffect(() => {
    let vivo = true;
    setLidoEm(null);
    if (ver !== "contratos" && ver !== "societario") return;
    (async () => {
      const db = supabase as any;
      const r = ver === "societario"
        ? await db.from("indicadores_sincronizacao").select("atualizado_em").eq("area", "societario").maybeSingle()
        : await db.from("contratos_tarefas").select("sincronizado_em").order("sincronizado_em", { ascending: false }).limit(1).maybeSingle();
      if (vivo) setLidoEm(r.data?.atualizado_em ?? r.data?.sincronizado_em ?? null);
    })();
    return () => { vivo = false; };
  }, [ver, versao]);

  return (
    <AppShell>
      <Pagina titulo="Indicadores" apoio={lidoEm ? `Asana, ${dataHora(lidoEm)}` : "\u00a0"}>
        <Abas<Ver> rotulo="Indicadores" valor={ver} onChange={(v) => setParams(v === "contratos" ? {} : { ver: v }, { replace: true })} opcoes={abas} />
        <Suspense fallback={<p className="text-sm text-muted-foreground py-16 text-center">Carregando…</p>}>
          {ver === "contratos" && <IndicadoresContratos versao={versao} />}
          {ver === "societario" && <IndicadoresSocietario versao={versao} />}
          {ver === "registros" && <Registros aoLer={aoLer} />}
          {ver === "eficiencia" && <Eficiencia aoLer={aoLer} />}
        </Suspense>
      </Pagina>
    </AppShell>
  );
}
