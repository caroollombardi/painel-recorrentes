import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Command } from "cmdk";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { linkDoAchado, semAcento, useBusca } from "@/lib/processos/busca";

const GRUPOS = [["processo", "Processos"], ["atividade", "Atividades"], ["documento", "Documentos"]] as const;
const POR_GRUPO = 6;
export const ATALHO = typeof navigator !== "undefined" && /mac/i.test(navigator.platform) ? "⌘K" : "Ctrl K";

/** Busca de qualquer tela (Ctrl K): telas do painel, processos, atividades e documentos. */
export function Busca({ aberta, abrir, fechar, telas }: { aberta: boolean; abrir: () => void; fechar: () => void; telas: { label: string; path: string }[] }) {
  const navegar = useNavigate();
  const [q, setQ] = useState("");
  const { achados, falhou } = useBusca(aberta ? q : "");
  useEffect(() => { if (aberta) setQ(""); }, [aberta]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); abrir(); } };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abrir]);

  const ir = (para: string) => { fechar(); navegar(para); };
  const daqui = telas.filter((t) => semAcento(t.label).includes(semAcento(q)));
  const noTitulo = (tipo: string) => (achados?.some((a) => a.tipo === tipo && semAcento(a.titulo).includes(semAcento(q))) ? 0 : 1);
  const item = (valor: string, titulo: string, detalhe: string | null, para: string) => (
    <Command.Item key={valor} value={valor} onSelect={() => ir(para)} className="px-3 py-2 text-[13px] cursor-pointer rounded-sm data-[selected=true]:bg-muted">
      <span className="block text-foreground truncate">{titulo}</span>{detalhe && <span className="block text-xs text-muted-foreground truncate">{detalhe}</span>}
    </Command.Item>
  );
  const TITULO = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground";
  return (
    <Dialog open={aberta} onOpenChange={(v) => !v && fechar()}>
      <DialogContent aria-describedby={undefined} className="p-0 gap-0 max-w-[560px] top-[12%] translate-y-0 overflow-hidden [&>button]:hidden">
        <DialogTitle className="sr-only">Buscar no painel</DialogTitle>
        <Command shouldFilter={false} label="Buscar no painel">
          <div className="flex items-center gap-3 px-4 border-b border-border">
            <Search aria-hidden className="w-4 h-4 text-muted-foreground shrink-0" />
            <Command.Input value={q} onValueChange={setQ} placeholder="O que você precisa?" className="w-full h-12 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none" />
          </div>
          <Command.List className="max-h-[56vh] overflow-y-auto p-2 pt-0">
            {daqui.length > 0 && <Command.Group heading="Telas" className={TITULO}>{daqui.map((t) => item(`tela ${t.path}`, t.label, null, t.path))}</Command.Group>}
            {achados && [...GRUPOS].sort((a, b) => noTitulo(a[0]) - noTitulo(b[0])).map(([tipo, titulo]) => {
              const itens = achados.filter((a) => a.tipo === tipo).slice(0, POR_GRUPO);
              return itens.length > 0 && <Command.Group key={tipo} heading={titulo} className={TITULO}>{itens.map((a, i) => item(`${tipo} ${i} ${a.processo_id} ${a.atividade_id ?? ""}`, a.titulo, `${a.codigo} · ${a.detalhe}`, linkDoAchado(a)))}</Command.Group>;
            })}
            {falhou ? <p role="alert" className="px-3 py-3 text-[13px] text-muted-foreground">A busca nos processos falhou. Tente de novo.</p>
              : achados && !achados.length && !daqui.length && <p role="status" className="px-3 py-3 text-[13px] text-muted-foreground">Nada encontrado para "{q}".</p>}
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
