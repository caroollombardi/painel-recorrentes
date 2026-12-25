import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, Download, Plus, Search, X } from "lucide-react";
import { Abas, Acao, CEL, Escolha, LINHA, Pagina, VERMELHO } from "@/components/minimal";
import { dataBR, hoje, Migalhas, NovoProcesso, revisaoVencida, statusDe, TelaHub, textoStatus } from "@/components/processos/comum";
import { useHub, usePermissoes, type ProcessoLista } from "@/lib/processos/dados";
import { cn } from "@/lib/utils";
import { AUTOMACAO, CRITICIDADE, NIVEL, STATUS, TIPO_MACRO, type StatusVersao } from "@/lib/processos/tipos";
import { Arvore } from "./Cadeia";

type Ver = "tabela" | "cards" | "arvore" | "quadro";
const POR_VEZ = 60;
const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const FALTA: Record<string, [string, (p: ProcessoLista) => boolean]> = {
  revisao: ["Revisão vencida", revisaoVencida], responsavel: ["Sem responsável", (p) => !p.responsavel_id],
  leitura: ["Falta você ler", (p) => p.faltaLer], sugestao: ["Sugestão para responder", (p) => p.sugestoes.some((s) => s.status === "nova")],
  critico: ["Críticos sem publicação", (p) => p.criticidade === "critica" && !p.vigente], automacao: ["Automação possível", (p) => p.automatizavel],
};
const PESO = { baixa: 0, media: 1, alta: 2, critica: 3 };
const COLUNAS: [string, string, (p: ProcessoLista) => string | number][] = [
  ["codigo", "Código", (p) => p.codigo], ["nome", "Processo", (p) => norm(p.nome)], ["area", "Área", (p) => p.area?.nome ?? ""], ["macro", "Macroprocesso", (p) => p.macro?.nome ?? "~"],
  ["responsavel", "Responsável", (p) => p.responsavel?.nome ?? "~"], ["status", "Status", (p) => textoStatus(p)], ["criticidade", "Criticidade", (p) => -PESO[p.criticidade]], ["revisao", "Próxima revisão", (p) => p.proxima_revisao ?? "9999"],
];

/** Biblioteca e inventário na mesma tela: a tabela é o inventário. Os filtros ficam no endereço, para poder compartilhar. */
export default function Biblioteca() {
  const hub = useHub();
  const navegar = useNavigate();
  const { edita, veTudo } = usePermissoes();
  const [params, setParams] = useSearchParams();
  const [busca, setBusca] = useState("");
  const [novo, setNovo] = useState(false);
  const [limite, setLimite] = useState(POR_VEZ);
  const [ordem, setOrdem] = useState<{ c: string; desc: boolean }>({ c: "codigo", desc: false });
  const v = (k: string) => params.get(k) ?? "";
  const por = (k: string, valor: string) => { const n = new URLSearchParams(params); if (valor) n.set(k, valor); else n.delete(k); setParams(n, { replace: true }); setLimite(POR_VEZ); };
  const ver = (v("ver") || "tabela") as Ver;

  const lista = useMemo(() => {
    const st = params.get("status"), falta = FALTA[params.get("falta") ?? ""];
    const f = hub.processos.filter((p) =>
      (st === "arquivado" ? !!p.arquivado_em : !p.arquivado_em) &&
      (!st || st === "arquivado" || (st === "aberto" ? !!p.aberta : st === "publicado" ? !!p.vigente : p.aberta?.status === st)) &&
      (!falta || falta[1](p)) && (["area:area_id", "macro:macroprocesso_id", "responsavel:responsavel_id", "criticidade:criticidade", "automacao:automacao", "nivel:nivel"].every((x) => { const [k, c] = x.split(":"); return !params.get(k) || (p as any)[c] === params.get(k); })) &&
      (!params.get("tag") || p.tags.includes(params.get("tag")!)) &&
      (!busca.trim() || norm(`${p.codigo} ${p.nome} ${p.tags.join(" ")} ${p.responsavel?.nome ?? ""}`).includes(norm(busca.trim()))));
    const col = COLUNAS.find(([c]) => c === ordem.c)![2];
    return f.sort((a, b) => { const x = col(a), y = col(b); return (typeof x === "number" ? x - (y as number) : x.localeCompare(y as string, "pt-BR")) * (ordem.desc ? -1 : 1) || a.codigo.localeCompare(b.codigo); });
  }, [hub.processos, params, busca, ordem]);

  const tags = [...new Set(hub.processos.flatMap((p) => p.tags))].sort();
  const filtrando = [...params.keys()].some((k) => k !== "ver") || !!busca;
  const exportar = async () => {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(lista.map((p) => ({
      Código: p.codigo, Processo: p.nome, Nível: NIVEL[p.nivel], Área: p.area?.nome ?? "", Macroprocesso: p.macro?.nome ?? "", Responsável: p.responsavel?.nome ?? "", Status: textoStatus(p), Versão: p.versao?.numero ?? "",
      Criticidade: CRITICIDADE[p.criticidade], Automação: AUTOMACAO[p.automacao], "Próxima revisão": dataBR(p.proxima_revisao), Tags: p.tags.join(", "), Exemplo: p.demonstrativo ? "Sim" : "",
    })));
    ws["!cols"] = [10, 44, 22, 24, 34, 30, 26, 8, 12, 24, 16, 24, 10].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Processos"); XLSX.writeFile(wb, `WSA - Processos - ${hoje()}.xlsx`);
  };
  const visiveis = lista.slice(0, limite);
  const nomeLink = (p: ProcessoLista) => <Link to={`/processos/${p.id}`} className="text-foreground hover:underline underline-offset-4">{p.nome}{p.demonstrativo && <span className="text-muted-foreground"> (exemplo)</span>}</Link>;

  return (
    <TelaHub hub={hub}>
      <Pagina titulo="Biblioteca" caminho={<Migalhas itens={[["Processos", "/processos"], ["Biblioteca"]]} />} apoio="Todos os processos do escritório em uma lista só"
        acoes={<>{lista.length > 0 && <Acao icone={Download} onClick={exportar}>Excel</Acao>}{edita && <Acao icone={Plus} onClick={() => setNovo(true)}>Novo processo</Acao>}</>}>
        <div className="space-y-4">
          <Abas<Ver> rotulo="Visualização" valor={ver} onChange={(x) => por("ver", x === "tabela" ? "" : x)} opcoes={[["tabela", "Tabela"], ["cards", "Cards"], ["arvore", "Árvore"], ...(veTudo ? [["quadro", "Quadro por status"] as const] : [])]} />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border pb-2">
            <label className="flex items-center gap-2 flex-1 min-w-[180px]"><Search className="w-4 h-4 text-muted-foreground shrink-0" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar" aria-label="Buscar processo" className="w-full h-8 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none" /></label>
            <Escolha rotulo="Área" valor={v("area")} onChange={(x) => por("area", x)} opcoes={hub.areas.map((a) => [a.id, a.nome])} />
            <Escolha rotulo="Macroprocesso" valor={v("macro")} onChange={(x) => por("macro", x)} opcoes={hub.macros.map((m) => [m.id, `${m.nome} (${TIPO_MACRO[m.tipo].toLowerCase()})`])} />
            <Escolha rotulo="Responsável" valor={v("responsavel")} onChange={(x) => por("responsavel", x)} opcoes={hub.pessoas.filter((g) => hub.processos.some((p) => p.responsavel_id === g.id)).map((g) => [g.id, g.nome])} />
            {veTudo && <Escolha rotulo="Status" valor={v("status")} onChange={(x) => por("status", x)} opcoes={[["publicado", "Publicado"], ["aberto", "Em construção"], ...(["rascunho", "mapeamento", "revisao", "aprovacao", "arquivado"] as StatusVersao[]).map((s) => [s, STATUS[s]] as [string, string])]} />}
            <Escolha rotulo="Criticidade" valor={v("criticidade")} onChange={(x) => por("criticidade", x)} opcoes={Object.entries(CRITICIDADE)} />
            <Escolha rotulo="Automação" valor={v("automacao")} onChange={(x) => por("automacao", x)} opcoes={Object.entries(AUTOMACAO)} />
            {tags.length > 0 && <Escolha rotulo="Tag" valor={v("tag")} onChange={(x) => por("tag", x)} opcoes={tags.map((t) => [t, t])} />}
            {veTudo && <Escolha rotulo="Pendência" valor={v("falta")} onChange={(x) => por("falta", x)} opcoes={Object.entries(FALTA).map(([k, [t]]) => [k, t])} />}
            {filtrando && <Acao icone={X} onClick={() => { setBusca(""); setParams(ver === "tabela" ? {} : { ver }); }}>Limpar</Acao>}
          </div>
        </div>

        {!lista.length ? <p role="status" className="text-sm text-muted-foreground py-8 text-center">{filtrando ? "Nenhum processo com esses filtros." : edita ? "Nenhum processo ainda. Comece em Novo processo." : "Ainda não há processos publicados."}</p>
          : ver === "arvore" ? <Arvore processos={lista} status={veTudo} />
          : ver === "quadro" ? (
            <div className="grid grid-flow-col auto-cols-[minmax(210px,1fr)] gap-6 overflow-x-auto pb-2">
              {(["rascunho", "mapeamento", "revisao", "aprovacao", "publicado"] as StatusVersao[]).map((s) => { const itens = lista.filter((p) => (p.aberta?.status ?? statusDe(p)) === s); return (
                <section key={s}><h2 className="text-[13px] font-semibold text-foreground border-b border-border pb-2">{STATUS[s]} <span className="font-normal text-muted-foreground">{itens.length}</span></h2>
                  <ul>{itens.map((p) => <li key={p.id} className="py-2.5 border-b border-border/60 text-[13px]">{nomeLink(p)}<span className="block text-xs text-muted-foreground mt-0.5">{[p.codigo, p.responsavel?.nome ?? "sem responsável"].join(" · ")}</span></li>)}</ul></section>); })}
            </div>
          ) : ver === "cards" ? (
            <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-10">{visiveis.map((p) => (
              <li key={p.id} className="py-4 border-b border-border/60"><span className="text-xs text-muted-foreground tabular-nums">{p.codigo} · {p.area?.nome}</span><span className="block text-sm mt-0.5">{nomeLink(p)}</span>
                <span className="block text-xs text-muted-foreground mt-1">{[p.responsavel?.nome ?? "Sem responsável", veTudo && textoStatus(p)].filter(Boolean).join(" · ")}</span></li>))}</ul>
          ) : (
            <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-[13px]">
              <thead><tr>{COLUNAS.filter(([c]) => veTudo || c !== "status").map(([c, t]) => (
                <th key={c} aria-sort={ordem.c === c ? (ordem.desc ? "descending" : "ascending") : undefined} className="py-2 pr-4 text-left font-normal text-xs text-muted-foreground border-b border-border whitespace-nowrap">
                  <button onClick={() => setOrdem({ c, desc: ordem.c === c && !ordem.desc })} className="inline-flex items-center gap-1 hover:text-foreground">{t}{ordem.c === c && (ordem.desc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}</button></th>))}</tr></thead>
              <tbody>{visiveis.map((p) => (
                <tr key={p.id} className={LINHA}>
                  <td className={cn(CEL, "tabular-nums text-muted-foreground whitespace-nowrap")}>{p.codigo}</td>
                  <td className={CEL}>{nomeLink(p)}{p.nivel !== "processo" && <span className="block text-xs text-muted-foreground">{NIVEL[p.nivel]}</span>}</td>
                  <td className={cn(CEL, "text-muted-foreground")}>{p.area?.nome}</td><td className={cn(CEL, "text-muted-foreground")}>{p.macro?.nome}</td>
                  <td className={cn(CEL, p.responsavel ? "text-muted-foreground" : "italic text-muted-foreground")}>{p.responsavel?.nome ?? "sem responsável"}</td>
                  {veTudo && <td className={cn(CEL, "text-muted-foreground")}>{textoStatus(p)}</td>}
                  <td className={cn(CEL, "text-muted-foreground")}>{CRITICIDADE[p.criticidade]}</td>
                  <td className={cn(CEL, "tabular-nums whitespace-nowrap", revisaoVencida(p) ? VERMELHO : "text-muted-foreground")}>{dataBR(p.proxima_revisao)}</td>
                </tr>))}</tbody>
            </table></div>
          )}
        {(ver === "tabela" || ver === "cards") && lista.length > limite && <button onClick={() => setLimite(limite + POR_VEZ)} className="text-[13px] text-muted-foreground hover:text-foreground">Mostrar mais ({lista.length - limite})</button>}
      </Pagina>
      {novo && <NovoProcesso hub={hub} aberto inicial={{ area: v("area"), macro: v("macro") }} aoFechar={() => setNovo(false)} aoCriar={(id) => navegar(`/processos/${id}`)} />}
    </TelaHub>
  );
}
