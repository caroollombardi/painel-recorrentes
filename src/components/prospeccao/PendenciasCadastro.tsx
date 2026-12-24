import { useMemo, useState } from "react";
import { Abas, CEL, Externo, LINHA, Tabela } from "@/components/minimal";
import { cn } from "@/lib/utils";
import type { PlacarReunioes, ProspeccaoItem } from "@/hooks/use-prospeccao-data";

type Aba = "semMotivo" | "semData" | "semTarefa" | "modeloAntigo";

interface Linha {
  gid: string;
  href: string;
  nome: string;
  responsavel: string | null;
  detalhe: string;
}

const primeiroNome = (n: string | null) => (n ? n.split(" ")[0] : "Sem responsável");

/**
 * Tudo que é "lição de casa" no Asana fica aqui, recolhido por padrão.
 * São cadastros incompletos que distorcem os números da tela, não indicadores de negócio.
 */
export function PendenciasCadastro({ items, placar }: { items: ProspeccaoItem[]; placar?: PlacarReunioes }) {
  const [escolhida, setEscolhida] = useState<Aba>("semMotivo");

  const grupos = useMemo(() => {
    const semMotivo: Linha[] = items
      .filter((i) => i.statusGeral === "concluido" && (i.desfecho === "vazio" || i.desfecho === "generico" || !i.desfecho))
      .map((i) => ({
        gid: i.gid,
        href: `https://app.asana.com/0/${i.gid}`,
        nome: i.name,
        responsavel: i.owner,
        detalhe: i.desfecho === "generico" ? "Motivo genérico" : "Sem ganho ou perda registrado",
      }));

    const semData: Linha[] = (placar?.agendadasSemData ?? []).map((a) => ({
      gid: a.taskGid,
      href: `https://app.asana.com/0/${a.projetoGid}/${a.taskGid}`,
      nome: a.projeto,
      responsavel: a.agendadaPor,
      detalhe: a.temTarefaReuniao ? 'Falta a data na "Reunião Comercial"' : 'Projeto sem a tarefa "Reunião Comercial"',
    }));

    const semTarefa: Linha[] = (placar?.semTarefaAgendamento ?? []).map((s) => ({
      gid: s.projetoGid,
      href: `https://app.asana.com/0/${s.projetoGid}`,
      nome: s.projeto,
      responsavel: s.dono,
      detalhe: 'Sem "Agendar reunião comercial" e sem "Reunião Comercial"',
    }));

    const modeloAntigo: Linha[] = items
      .filter((i) => i.etapaAtual === "Sem estrutura de funil" && i.statusGeral !== "concluido")
      .map((i) => ({
        gid: i.gid,
        href: `https://app.asana.com/0/${i.gid}`,
        nome: i.name,
        responsavel: i.owner,
        detalhe: "Aberto sem as tarefas do funil",
      }));

    const ordenar = (l: Linha[]) => l.sort((a, b) => (a.responsavel ?? "").localeCompare(b.responsavel ?? "") || a.nome.localeCompare(b.nome));
    return {
      semMotivo: ordenar(semMotivo),
      semData: ordenar(semData),
      semTarefa: ordenar(semTarefa),
      modeloAntigo: ordenar(modeloAntigo),
    };
  }, [items, placar]);

  const abas: { k: Aba; rotulo: string }[] = [
    { k: "semMotivo", rotulo: "Encerrados sem resultado" },
    { k: "semData", rotulo: "Reunião sem data" },
    { k: "semTarefa", rotulo: "Sem tarefa de reunião" },
    { k: "modeloAntigo", rotulo: "Abertos sem funil" },
  ];
  const total = abas.reduce((s, a) => s + grupos[a.k].length, 0);
  if (total === 0) return null;
  const comItens = abas.filter((a) => grupos[a.k].length);
  const aba = grupos[escolhida].length ? escolhida : comItens[0].k;

  return (
    <details>
      <summary className="cursor-pointer w-fit text-sm text-foreground hover:underline underline-offset-4 decoration-border">
        <span className="font-display font-semibold">Pendências de cadastro no Asana</span> <span className="text-muted-foreground tabular-nums">{total}</span>
      </summary>
      <div className="mt-4 space-y-2">
        <Abas<Aba> rotulo="Tipo de pendência" valor={aba} onChange={setEscolhida} opcoes={comItens.map((a) => [a.k, a.rotulo, grupos[a.k].length] as const)} />
        <Tabela rolar colunas={["Projeto", "Responsável", "O que falta"]}>
          {grupos[aba].map((l) => (
            <tr key={l.gid} className={LINHA}>
              <td className={CEL}><Externo href={l.href}>{l.nome}</Externo></td>
              <td className={cn(CEL, "text-muted-foreground")}>{primeiroNome(l.responsavel)}</td>
              <td className={cn(CEL, "text-muted-foreground")}>{l.detalhe}</td>
            </tr>
          ))}
        </Tabela>
      </div>
    </details>
  );
}
