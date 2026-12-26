/** "há 14h": de minutos a dias, do jeito que se fala. */
export function ha(quando: Date | string | number, agora = Date.now()): string {
  const min = Math.max(0, Math.floor((agora - new Date(quando).getTime()) / 6e4)), h = Math.floor(min / 60), d = Math.floor(h / 24);
  return min < 60 ? `há ${min} min` : h < 24 ? `há ${h}h` : d === 1 ? "há 1 dia" : `há ${d} dias`;
}

const FOLGA = 26 * 36e5; // as leituras rodam toda manhã, com até duas horas entre a primeira e a última
/**
 * De quando são os números da tela. Vale a leitura mais antiga, para não prometer mais do que há.
 * Parte que ficou mais de um dia para trás das outras é dita pelo nome.
 */
export function ultimaLeitura(partes: [nome: string, quando: Date | string | null | undefined][], agora = Date.now()): string {
  const lidas = partes.flatMap(([nome, q]) => (q ? [{ nome, t: new Date(q).getTime() }] : [])).sort((a, b) => b.t - a.t);
  if (!lidas.length) return "Sem dados do Asana para mostrar agora";
  const emDia = lidas.filter((l) => lidas[0].t - l.t <= FOLGA), ficou = lidas.slice(emDia.length);
  return [`Atualizado ${ha(emDia.at(-1)!.t, agora)}`, ...ficou.map((l) => `${l.nome}, ${ha(l.t, agora)}`)].join(". ");
}

/** "ALFA 201%, BETA 193%, GAMA 182% e mais 8" */
export function emLista(nomes: string[], mostra = 3): string {
  const n = nomes.slice(0, mostra), resto = nomes.length - n.length;
  return resto > 0 ? `${n.join(", ")} e mais ${resto}` : n.length > 1 ? `${n.slice(0, -1).join(", ")} e ${n.at(-1)}` : n[0] ?? "";
}
