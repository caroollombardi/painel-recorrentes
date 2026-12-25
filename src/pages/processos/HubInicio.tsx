import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, Plus, Search } from "lucide-react";
import { Acao, FOCO, Numero, Pagina, Titulo } from "@/components/minimal";
import { NovoProcesso, revisaoVencida, TelaHub, textoStatus } from "@/components/processos/comum";
import { linkDoAchado, useBusca } from "@/lib/processos/busca";
import { useHub, usePermissoes, type ProcessoLista } from "@/lib/processos/dados";
import { STATUS_SUGESTAO } from "@/lib/processos/tipos";
import { cn } from "@/lib/utils";

const GRUPO = { processo: "Processos", atividade: "Atividades", documento: "Documentos" };

export default function HubInicio() {
  const hub = useHub();
  const navegar = useNavigate();
  const { edita, veTudo } = usePermissoes();
  const [novo, setNovo] = useState(false);
  const [q, setQ] = useState("");
  const { achados, falhou } = useBusca(q);

  const ativos = hub.processos.filter((p) => !p.arquivado_em), reais = ativos.filter((p) => !p.demonstrativo), exemplos = ativos.length - reais.length;
  const conta = (f: (p: ProcessoLista) => boolean) => reais.filter(f).length;
  const pendencias = ([
    ["aguardando aprovação", conta((p) => p.aberta?.status === "aprovacao"), "status=aprovacao", true],
    ["com revisão vencida", conta(revisaoVencida), "falta=revisao", true],
    ["críticos sem nada publicado", conta((p) => p.criticidade === "critica" && !p.vigente), "falta=critico", true],
    ["com sugestão para responder", conta((p) => p.sugestoes.some((s) => s.status === "nova")), "falta=sugestao"],
    ["sem responsável", conta((p) => !p.responsavel_id), "falta=responsavel"],
    ["em mapeamento", conta((p) => p.aberta?.status === "mapeamento"), "status=mapeamento"],
    ["em revisão", conta((p) => p.aberta?.status === "revisao"), "status=revisao"],
    ["com oportunidade de automação", conta((p) => p.automatizavel), "falta=automacao"],
  ] as [string, number, string, boolean?][]).filter(([, n]) => n > 0);
  const favoritos = ativos.filter((p) => p.favorito), paraLer = ativos.filter((p) => p.faltaLer);
  const minhas = ativos.flatMap((p) => p.sugestoes.filter((s) => s.minha).map((s) => ({ ...s, p }))).sort((a, b) => b.criado_em.localeCompare(a.criado_em)).slice(0, 5);
  const recentes = [...ativos].sort((a, b) => (b.aberta ?? b.versao)?.atualizado_em.localeCompare((a.aberta ?? a.versao)?.atualizado_em ?? "") ?? 0).slice(0, 6);
  const linha = (p: ProcessoLista) => (
    <li key={p.id} className="border-b border-border/60"><Link to={`/processos/${p.id}`} className={cn("group flex items-baseline gap-3 py-2 text-[13px]", FOCO)}>
      <span className="w-[62px] shrink-0 text-xs text-muted-foreground tabular-nums">{p.codigo}</span>
      <span className="flex-1 min-w-0 truncate text-foreground group-hover:underline underline-offset-4 decoration-border">{p.nome}{p.demonstrativo && <span className="text-muted-foreground"> (exemplo)</span>}</span>
      {veTudo && <span className="hidden sm:inline text-xs text-muted-foreground">{textoStatus(p)}</span>}
    </Link></li>
  );

  return (
    <TelaHub hub={hub}>
      <Pagina titulo="Processos" apoio="Como o escritório funciona e como cada atividade é feita" acoes={edita && <Acao icone={Plus} onClick={() => setNovo(true)}>Novo processo</Acao>}>
        <section>
          <label className="flex items-center gap-3 border-b border-foreground/30 focus-within:border-primary pb-2">
            <Search className="w-5 h-5 text-muted-foreground shrink-0" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="O que você precisa fazer?" aria-label="Buscar processos, atividades e documentos" className="w-full h-9 bg-transparent text-lg text-foreground placeholder:text-muted-foreground focus:outline-none" />
          </label>
          {falhou && <p role="alert" className="text-[13px] text-destructive dark:text-red-400 mt-3">A busca falhou. Tente de novo.</p>}
          {achados && !falhou && (
            <div role="status" className="mt-4 space-y-5">
              {!achados.length && <p className="text-sm text-muted-foreground">Nada encontrado para "{q}".</p>}
              {(["processo", "atividade", "documento"] as const).map((t) => {
                const itens = achados.filter((a) => a.tipo === t);
                return itens.length > 0 && (
                  <div key={t}><Titulo>{GRUPO[t]}</Titulo><ul className="mt-1">{itens.map((a, i) => (
                    <li key={i} className="border-b border-border/60 py-2 text-[13px]">
                      <Link to={linkDoAchado(a)} className="text-foreground hover:underline underline-offset-4">{a.titulo}</Link>
                      <span className="block text-xs text-muted-foreground">{a.codigo} · {a.detalhe}</span>
                    </li>
                  ))}</ul></div>
                );
              })}
            </div>
          )}
        </section>

        {!achados && (
          <>
            {veTudo && (
              <section>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-8 gap-y-6">
                  <Numero rotulo="Cadastrados" valor={reais.length} onClick={() => navegar("/processos/biblioteca")} />
                  <Numero rotulo="Publicados" valor={conta((p) => !!p.vigente)} onClick={() => navegar("/processos/biblioteca?status=publicado")} />
                  <Numero rotulo="Em construção" valor={conta((p) => !!p.aberta)} ajuda="Têm uma versão aberta, ainda não publicada" onClick={() => navegar("/processos/biblioteca?status=aberto")} />
                  <Numero rotulo="Críticos" valor={conta((p) => p.criticidade === "critica")} onClick={() => navegar("/processos/biblioteca?criticidade=critica")} />
                </div>
                {exemplos > 0 && <p className="text-xs text-muted-foreground mt-3">{exemplos === 1 ? "O processo de exemplo não entra" : `Os ${exemplos} processos de exemplo não entram`} na conta.</p>}
              </section>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-16 gap-y-10 items-start">
              {paraLer.length > 0 && <section><Titulo>Falta você ler</Titulo><ul className="mt-2">{paraLer.slice(0, 5).map(linha)}</ul>
                {paraLer.length > 5 && <Link to="/processos/biblioteca?falta=leitura" className={cn("inline-block mt-2 text-[13px] text-muted-foreground hover:text-foreground underline underline-offset-4", FOCO)}>Ver os {paraLer.length}</Link>}</section>}
              {veTudo && pendencias.length > 0 && (
                <section><Titulo>Pede atenção</Titulo><div className="mt-2">{pendencias.map(([t, n, para, urgente]) => (
                  <Link key={t} to={`/processos/biblioteca?${para}`} className={cn("group flex items-center gap-4 py-2.5 border-b border-border/60", FOCO, "rounded-none")}>
                    <span className={cn("w-9 text-right text-base font-semibold tabular-nums", urgente ? "text-destructive dark:text-red-400" : "text-foreground")}>{n}</span>
                    <span className="flex-1 text-sm text-foreground group-hover:underline underline-offset-4 decoration-border">{t}</span><ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                  </Link>
                ))}</div></section>
              )}
              {favoritos.length > 0 && <section><Titulo>Favoritos</Titulo><ul className="mt-2">{favoritos.map(linha)}</ul></section>}
              {recentes.length > 0 && <section><Titulo>Últimas atualizações</Titulo><ul className="mt-2">{recentes.map(linha)}</ul></section>}
              {minhas.length > 0 && <section><Titulo>Suas sugestões</Titulo><ul className="mt-2">{minhas.map((s) => (
                <li key={s.id} className="border-b border-border/60"><Link to={`/processos/${s.p.id}?aba=sugestoes`} className={cn("group flex items-baseline gap-3 py-2 text-[13px]", FOCO)}>
                  <span className="w-[62px] shrink-0 text-xs text-muted-foreground tabular-nums">{s.p.codigo}</span>
                  <span className="flex-1 min-w-0 truncate text-foreground group-hover:underline underline-offset-4 decoration-border">{s.texto}</span>
                  <span className={cn("text-xs", s.status === "nova" ? "text-muted-foreground" : "text-foreground")}>{STATUS_SUGESTAO[s.status]}</span>
                </Link></li>))}</ul></section>}
              <section><Titulo>Áreas</Titulo><ul className="mt-2">{hub.areas.filter((a) => a.ativa).map((a) => {
                const n = ativos.filter((p) => p.area_id === a.id).length;
                return <li key={a.id} className="border-b border-border/60"><Link to={`/processos/biblioteca?area=${a.id}`} className={cn("group flex justify-between py-2 text-[13px]", FOCO)}><span className="text-foreground group-hover:underline underline-offset-4 decoration-border">{a.nome}</span><span className="tabular-nums text-muted-foreground">{n || ""}</span></Link></li>;
              })}</ul></section>
            </div>
          </>
        )}
        {!ativos.length && !veTudo && <p className="text-sm text-muted-foreground">Ainda não há processos publicados.</p>}
      </Pagina>
      {novo && <NovoProcesso hub={hub} aberto aoFechar={() => setNovo(false)} aoCriar={(id) => navegar(`/processos/${id}`)} />}
    </TelaHub>
  );
}
