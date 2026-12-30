import { useCallback, useEffect, useState } from "react";
import { Check, DatabaseBackup, Power } from "lucide-react";
import { Acao, Aviso, Como, Externo, FOCO, Titulo } from "@/components/minimal";
import { chamarCopia, nomeDaTabela, quandoFoi, tamanho, useCopia, type AcaoDaCopia, type CopiaGuardada } from "@/lib/copia";
import { diaLocal } from "@/lib/datas";
import { cn } from "@/lib/utils";

/** Aba "Cópia de segurança" de Configurações: ligar, quando foi a última, as que estão guardadas e onde. */
export default function CopiaSeguranca() {
  const { data: estado, isError, refetch } = useCopia(true);
  const [copias, setCopias] = useState<CopiaGuardada[] | null>(null);
  const [quem, setQuem] = useState<{ guardaria?: string; aviso?: string }>({});
  const [fazendo, setFazendo] = useState<AcaoDaCopia | null>(null);
  const [mensagem, setMensagem] = useState<{ texto: string; erro?: boolean } | null>(null);

  // A lista vem do Asana: se ele não responder, a tela segue com o que o painel já sabe
  const listar = useCallback(() => chamarCopia().then((j) => { setCopias(j.copias ?? []); setQuem({ guardaria: j.guardaria, aviso: j.aviso }); }).catch(() => setCopias([])), []);
  useEffect(() => { listar(); }, [listar]);

  const fazer = async (acao: AcaoDaCopia) => {
    setFazendo(acao);
    setMensagem(null);
    try {
      await chamarCopia(acao);
      if (acao === "copiar" || acao === "ligar") setMensagem({ texto: acao === "ligar" ? "Ligada. A primeira cópia já foi feita e conferida." : "Cópia feita e conferida agora." });
    } catch (e) {
      setMensagem({ texto: e instanceof Error ? e.message : "Não foi possível concluir. Tente de novo.", erro: true });
    }
    await Promise.all([refetch(), listar()]);
    setFazendo(null);
  };

  if (isError) return <Aviso>Não foi possível carregar a cópia de segurança. Recarregue a página.</Aviso>;
  const { ligada, quando, url, dono = quem.guardaria, erro, encolheram = [], fora = [] } = estado ?? {};
  const copiando = fazendo === "copiar" || fazendo === "ligar";
  const situacao = copiando ? "Copiando o painel inteiro. Leva menos de um minuto."
    : mensagem?.texto ?? (!estado ? "Carregando…" : `${ligada ? "" : "Desligada. "}${quando ? `Última cópia ${quandoFoi(quando)}, conferida.` : "Nenhuma cópia foi feita ainda."}`);

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p role="status" className={cn("text-[13px]", mensagem?.erro && !fazendo ? "text-destructive dark:text-red-400" : "text-muted-foreground")}>{situacao}</p>
        {estado && (ligada
          ? <Acao icone={DatabaseBackup} onClick={() => fazer("copiar")} disabled={!!fazendo}>{copiando ? "Copiando" : "Copiar agora"}</Acao>
          : <Acao icone={Power} onClick={() => fazer("ligar")} disabled={!!fazendo || !!quem.aviso}>{copiando ? "Copiando" : "Ligar a cópia diária"}</Acao>)}
      </header>

      <div className={cn("grid gap-x-16 gap-y-12 items-start", copias?.length && "lg:grid-cols-[minmax(0,1fr)_400px]")}>
        <div className="space-y-8 max-w-[62ch]">
          {quem.aviso && !ligada && <Aviso>{quem.aviso}</Aviso>}
          {erro && !mensagem && !fazendo && <Aviso>A tentativa de {quandoFoi(erro.quando)}, não deu certo. {erro.texto}</Aviso>}

          {encolheram.length > 0 && (
            <section>
              <Titulo>Sumiram linhas desde a cópia anterior</Titulo>
              <ul className="mt-3 space-y-1 text-sm text-foreground">{encolheram.map((e) => <li key={e.tabela}>{nomeDaTabela(e.tabela)}: {e.agora}, eram {e.antes}</li>)}</ul>
              <p className="mt-3 text-[13px] text-muted-foreground">Se foi de propósito, confirme. Até lá, nenhuma cópia antiga é apagada.</p>
              <div className="mt-2"><Acao icone={Check} onClick={() => fazer("aceitar")} disabled={!!fazendo}>Está certo</Acao></div>
            </section>
          )}

          <section>
            <Titulo>O que é guardado</Titulo>
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-foreground">
              <p>A cópia roda toda madrugada e leva o banco inteiro, os documentos anexados e a lista de quem tem acesso. Isso inclui os valores de contrato e o valor-hora do time.</p>
              <p>O arquivo fica fora do Supabase, em {url ? <a href={url} target="_blank" rel="noopener noreferrer" className={cn("underline underline-offset-4 decoration-border hover:decoration-primary", FOCO)}>uma tarefa privada do Asana</a> : "uma tarefa privada do Asana"} que só {dono ?? "quem administra"} vê. Ficam as 14 cópias mais recentes e a primeira de cada mês, por um ano. Se uma noite falhar, a tela inicial avisa.</p>
              {fora.length > 0 && <p>Ficou de fora da última: {fora.map((f) => f.replace(/^4-documentos\//, "")).join(", ")}.</p>}
              {ligada && <button type="button" disabled={!!fazendo} onClick={() => fazer("desligar")} className={cn("text-[13px] text-muted-foreground hover:text-foreground underline underline-offset-4 decoration-border", FOCO)}>Desligar a cópia diária</button>}
            </div>
          </section>

          <Como titulo="Como recuperar">
            <li>Abra uma cópia e baixe o arquivo. Dentro dele, o LEIA-ME explica cada passo.</li>
            <li>Sumiu algo de uma tela: cole o arquivo daquela tabela no SQL Editor do Supabase. Volta só o que sumiu.</li>
            <li>Perdeu o projeto do Supabase: os mesmos arquivos refazem tudo em um projeto novo.</li>
          </Como>
        </div>

        {!!copias?.length && (
          <section>
            <Titulo>Cópias guardadas <span className="font-normal text-muted-foreground tabular-nums">{copias.length}</span></Titulo>
            <ul className="mt-2 text-[13px] tabular-nums">{copias.map((c) => (
              <li key={c.em} className="border-b border-border/60 grid grid-cols-[1fr_1fr_64px] gap-4 py-2.5 text-muted-foreground">
                <Externo href={c.url}>{diaLocal(c.em)}</Externo><span>{quandoFoi(c.em).split("às ")[1]}</span><span className="text-right">{tamanho(c.bytes)}</span>
              </li>
            ))}</ul>
          </section>
        )}
      </div>
    </div>
  );
}
