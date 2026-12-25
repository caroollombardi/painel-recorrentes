import { useEffect, useState } from "react";
import { rpc } from "@/lib/processos/dados";

export interface Achado { tipo: "processo" | "atividade" | "documento"; processo_id: string; atividade_id: string | null; codigo: string; titulo: string; detalhe: string }
/** Atividade abre no passo a passo, já expandida. */
export const linkDoAchado = (a: Pick<Achado, "processo_id" | "atividade_id">) => `/processos/${a.processo_id}${a.atividade_id ? `?atividade=${a.atividade_id}` : ""}`;

export const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
/** Quem tem o que foi digitado no título vem antes de quem só tem no texto. */
export function porRelevancia<T extends { titulo: string }>(achados: T[], q: string): T[] {
  const noTitulo = (a: T) => (semAcento(a.titulo).includes(semAcento(q)) ? 0 : 1);
  return [...achados].sort((a, b) => noTitulo(a) - noTitulo(b));
}

/** Procura processos, atividades e documentos enquanto a pessoa digita. Com menos de 2 letras não procura. */
export function useBusca(q: string) {
  const [achados, setAchados] = useState<Achado[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) { setAchados(null); setFalhou(false); return; }
    let vivo = true;
    const t = setTimeout(() => rpc<Achado[]>("ph_buscar", { q }).then((r) => { if (vivo) { setAchados(porRelevancia(r ?? [], q)); setFalhou(false); } }).catch(() => vivo && setFalhou(true)), 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [q]);
  return { achados, falhou };
}
