import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { IndicadoresContratos } from "@/components/indicadores/IndicadoresContratos";
import { IndicadoresSocietario } from "@/components/indicadores/IndicadoresSocietario";

type Area = "contratos" | "societario";

const SYNC: Record<Area, string> = {
  contratos: "/api/sync-contratos",
  societario: "/api/sync-societario",
};

export default function IndicadoresArea() {
  const { toast } = useToast();
  const [area, setArea] = useState<Area>("contratos");
  const [sincronizando, setSincronizando] = useState(false);
  const [versao, setVersao] = useState(0);
  const [atualizadoEm, setAtualizadoEm] = useState<string | null>(null);

  // Hora da última atualização da área aberta
  useEffect(() => {
    let vivo = true;
    (async () => {
      const db = supabase as any;
      const r = area === "societario"
        ? await db.from("indicadores_sincronizacao").select("atualizado_em").eq("area", "societario").maybeSingle()
        : await db.from("contratos_tarefas").select("sincronizado_em").order("sincronizado_em", { ascending: false }).limit(1).maybeSingle();
      if (!vivo) return;
      setAtualizadoEm(r.data?.atualizado_em ?? r.data?.sincronizado_em ?? null);
    })();
    return () => { vivo = false; };
  }, [area, versao]);

  const fmtAtualizado = (v: string) => {
    const d = new Date(v);
    const dia = d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
    const hora = d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
    return `Atualizado em ${dia} às ${hora}`;
  };

  // Puxa do Asana na hora a área aberta (o mesmo que o cron faz todo dia às 6h).
  const atualizar = async () => {
    setSincronizando(true);
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch(SYNC[area], {
        headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` },
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.erro || `Erro ${r.status}`);
      toast({
        title: "Indicadores atualizados",
        description: area === "contratos"
          ? `${j.tarefas} tarefas de ${j.projetos} projetos lidas do Asana.`
          : j.pendentes
            ? `${j.atualizados} projetos atualizados. Faltam ${j.pendentes}: clique em "Atualizar do Asana" de novo para continuar.`
            : `${j.atualizados} projetos atualizados, ${j.semMudanca} sem mudança desde a última leitura.`,
      });
      setVersao((v) => v + 1);
    } catch (e) {
      toast({ title: "Não foi possível atualizar", description: (e as Error).message, variant: "destructive" });
    } finally {
      setSincronizando(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-display font-semibold text-foreground">Indicadores por área</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Resultado de cada área, calculado a partir do Asana</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Button variant="outline" size="sm" onClick={atualizar} disabled={sincronizando}>
              <RefreshCw className={sincronizando ? "w-4 h-4 mr-2 animate-spin" : "w-4 h-4 mr-2"} />
              {sincronizando ? "Atualizando…" : "Atualizar do Asana"}
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums">
              {atualizadoEm ? fmtAtualizado(atualizadoEm) : "Ainda não atualizado"}
            </span>
          </div>
        </div>
        <Tabs value={area} onValueChange={(v) => setArea(v as Area)}>
          <TabsList>
            <TabsTrigger value="contratos">Contratos</TabsTrigger>
            <TabsTrigger value="societario">Societário</TabsTrigger>
          </TabsList>
          <TabsContent value="contratos" className="mt-5">
            <IndicadoresContratos versao={versao} />
          </TabsContent>
          <TabsContent value="societario" className="mt-5">
            <IndicadoresSocietario versao={versao} />
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}
