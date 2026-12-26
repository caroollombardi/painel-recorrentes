/** Sem nome no cadastro, "carolina.l@…" aparece como "Carolina L." */
export const nomeDoEmail = (email: string) => email.split("@")[0].split(/[._-]+/).filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1) + (p.length === 1 ? "." : "")).join(" ");
/** Nome como está no cadastro; se for só o começo do e-mail, fica legível. */
export const nomeLegivel = (nome: string) => (/\s/.test(nome.trim()) ? nome.trim() : nomeDoEmail(nome.trim()));
/** "Ana Beatriz Moraes Lima" vira "Ana Beatriz"; "Ana da Silva Prado", "Ana da Silva". */
export const nomeCurto = (nome: string) => { const n = nome.trim().split(/\s+/); return n.slice(0, /^(d[aeo]s?|e)$/i.test(n[1] ?? "") ? 3 : 2).join(" "); };
