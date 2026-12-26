import { useHub } from "@/lib/processos/dados";
import { semResposta } from "@/lib/processos/situacao";

/** Quantas perguntas esperam resposta, ao lado de Decisões no menu. */
export default function FaltaDecidir() {
  const hub = useHub(), n = semResposta(hub.decisoes, hub.processos).length;
  if (!n) return null;
  return <span className="text-xs font-normal tabular-nums opacity-85"><span aria-hidden>{n}</span><span className="sr-only">, {n === 1 ? "1 pergunta em aberto" : `${n} perguntas em aberto`}</span></span>;
}
