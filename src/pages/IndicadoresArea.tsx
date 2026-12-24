import { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Abas, dataHora, Pagina } from "@/components/minimal";
import { supabase } from "@/integrations/supabase/client";
import { aoAtualizar } from "@/lib/atualizar-tudo";
import { IndicadoresContratos } from "@/components/indicadores/IndicadoresContratos";
import { IndicadoresSocietario } from "@/components/indicadores/IndicadoresSocietario";

type Area = "contratos" | "societario";

export default function IndicadoresArea() {
  const [area, setArea] = useState<Area>("contratos");
  const [versao, setVersao] = useState(0);
  const [atualizadoEm, setAtualizadoEm] = useState<string | null>(null);

  useEffect(() => aoAtualizar(() => setVersao((v) => v + 1)), []);

  // Hora da última leitura da área aberta
  useEffect(() => {
    let vivo = true;
    (async () => {
      const db = supabase as any;
      const r = area === "societario"
        ? await db.from("indicadores_sincronizacao").select("atualizado_em").eq("area", "societario").maybeSingle()
        : await db.from("contratos_tarefas").select("sincronizado_em").order("sincronizado_em", { ascending: false }).limit(1).maybeSingle();
      if (vivo) setAtualizadoEm(r.data?.atualizado_em ?? r.data?.sincronizado_em ?? null);
    })();
    return () => { vivo = false; };
  }, [area, versao]);

  return (
    <AppShell>
      <Pagina titulo="Indicadores por área" apoio={atualizadoEm && `Asana, ${dataHora(atualizadoEm)}`}>
        <Abas<Area> rotulo="Área" valor={area} onChange={setArea} opcoes={[["contratos", "Contratos"], ["societario", "Societário"]]} />
        {area === "contratos" ? <IndicadoresContratos versao={versao} /> : <IndicadoresSocietario versao={versao} />}
      </Pagina>
    </AppShell>
  );
}
