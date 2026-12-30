import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { Abas, Aviso, Pagina } from "@/components/minimal";
import ClientesManager from "@/components/settings/ClientesManager";
import CopiaSeguranca from "@/components/settings/CopiaSeguranca";
import EquipeManager from "@/components/settings/EquipeManager";
import MetasAlertasManager from "@/components/settings/MetasAlertasManager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import Users from "./Users";

const ABAS = [["clientes", "Clientes"], ["equipe", "Equipe"], ["usuarios", "Usuários"], ["limites", "Limites gerais"], ["metas", "Limites por cliente"], ["copia", "Cópia de segurança"]] as const;
type Aba = (typeof ABAS)[number][0];

export default function Settings() {
  const [params, setParams] = useSearchParams();
  const aba = ABAS.find(([id]) => id === params.get("aba"))?.[0] ?? "clientes";
  return (
    <AppShell>
      <Pagina titulo="Configurações">
        <Abas<Aba> rotulo="Configurações" valor={aba} onChange={(a) => setParams(a === "clientes" ? {} : { aba: a }, { replace: true })} opcoes={ABAS} />
        {aba === "clientes" && <ClientesManager />}
        {aba === "equipe" && <EquipeManager />}
        {aba === "usuarios" && <Users />}
        {aba === "limites" && <LimitesGerais />}
        {aba === "metas" && <MetasAlertasManager />}
        {aba === "copia" && <CopiaSeguranca />}
      </Pagina>
    </AppShell>
  );
}

const CAMPOS = [
  ["threshold_attention", "Atenção", "O cliente começa a pedir acompanhamento"],
  ["threshold_risk", "Risco", "Entra em alerta na tela inicial"],
  ["threshold_overflow", "Estouro", "Passou do crédito contratado"],
] as const;
type Campo = (typeof CAMPOS)[number][0];

/** Percentuais do crédito consumido que valem para todos os clientes sem limite próprio. */
function LimitesGerais() {
  const { toast } = useToast();
  const [id, setId] = useState<string | null>(null);
  const [v, setV] = useState<Record<Campo, string> | null>(null);
  const [erro, setErro] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    supabase.from("alert_settings").select("id, threshold_attention, threshold_risk, threshold_overflow").limit(1).maybeSingle()
      .then(({ data, error }) => {
        if (error || !data) { setErro(true); return; }
        setId(data.id);
        setV({ threshold_attention: String(data.threshold_attention), threshold_risk: String(data.threshold_risk), threshold_overflow: String(data.threshold_overflow) });
      });
  }, []);

  if (erro) return <Aviso>Não foi possível carregar os limites. Recarregue a página.</Aviso>;
  if (!v) return <p className="text-sm text-muted-foreground">Carregando…</p>;

  const [a, r, e] = CAMPOS.map(([c]) => Number(v[c]));
  const emOrdem = a > 0 && a < r && r < e;

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!emOrdem) return;
    setSalvando(true);
    const { error } = await supabase.from("alert_settings").update({ threshold_attention: a, threshold_risk: r, threshold_overflow: e }).eq("id", id!);
    setSalvando(false);
    if (error) { toast({ title: "Não foi possível salvar", description: error.message, variant: "destructive" }); return; }
    // O painel reclassifica os clientes com os novos limites
    window.dispatchEvent(new Event("alertLimitsUpdated"));
    toast({ title: "Limites salvos" });
  };

  return (
    <form onSubmit={salvar} className="max-w-xl">
      <p className="text-[13px] text-muted-foreground mb-3">Percentual do crédito consumido no mês. Vale para todos os clientes sem limite próprio.</p>
      {CAMPOS.map(([c, nome, ajuda]) => (
        <label key={c} className="flex items-center justify-between gap-6 py-3 border-b border-border/60">
          <span><span className="block text-sm text-foreground">{nome}</span><span className="block text-xs text-muted-foreground">{ajuda}</span></span>
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Input type="number" min={1} max={500} value={v[c]} onChange={(x) => setV({ ...v, [c]: x.target.value })} className="w-20 h-9 text-right tabular-nums" />%
          </span>
        </label>
      ))}
      {!emOrdem && <p role="alert" className="text-xs text-destructive dark:text-red-400 mt-3">Atenção precisa ser menor que risco, e risco menor que estouro.</p>}
      <Button type="submit" disabled={salvando || !emOrdem} className="mt-5">{salvando ? "Salvando…" : "Salvar"}</Button>
    </form>
  );
}
