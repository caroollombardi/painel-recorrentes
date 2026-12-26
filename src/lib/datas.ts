/** O banco guarda a hora de Londres: depois das 21h, lá já é o dia seguinte. Aqui vale o dia de Curitiba. */
export const diaLocal = (quando: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(quando));
/** Aceita só a data (AAAA-MM-DD) ou data com hora. */
export const dataBR = (d: string | null | undefined) => (!d ? "" : d.length > 10 ? diaLocal(d) : d.split("-").reverse().join("/"));
/** Do login ao início, a mesma saudação. Vale a hora do aparelho de quem abre. */
export const saudacao = (hora = new Date().getHours()) => (hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite");
export const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
/** "seg 28/12": o dia da semana é o que diz se dá tempo. */
export const diaDaSemana = (dia: string, hoje = hojeSP()) => (dia === hoje ? "hoje" : `${["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][new Date(`${dia}T12:00:00Z`).getUTCDay()]} ${dataBR(dia).slice(0, 5)}`);
