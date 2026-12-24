import type { VercelRequest, VercelResponse } from "@vercel/node";
// extensão .js obrigatória: o projeto é "type": "module" e a Vercel roda o JS compilado
import {
  calcularRecorrentes, clientesDoProjeto, contratoNoMes, diaSP, mesAnterior, norm, ultimoDia, vigenteEm,
  type ClienteCadastro, type Pessoa, type TarefaFeita, type TarefaPrevista,
} from "./_lib/recorrentes-core.js";
import { exigirEquipe, gravarCopia, Recusado, supabaseServidor } from "./_lib/acesso.js";

// =====================================================================
// Clientes recorrentes: lê as horas no Asana, calcula com o cadastro de
// Configurações (valor-hora e contratos por vigência) e grava no Supabase.
//
// GET /api/asana-recorrentes               → mês corrente (rotina diária e botão do painel)
// GET /api/asana-recorrentes?mes=anterior  → fecha o mês anterior; para pegar horas lançadas depois da virada. A rotina
//                                            só age nos 10 primeiros dias; o botão do painel, sempre
// GET /api/asana-recorrentes?mes=AAAA-MM   → refaz um mês passado (só o histórico)
// &simular=1 só devolve o resultado · &forcar=1 aceita fechar com menos horas do que o gravado
// =====================================================================

export const config = { maxDuration: 60 };

const WORKSPACE_GID = "1209757363771221";
const ASANA = "https://app.asana.com/api/1.0";
const PARALELO = 5;
const DIAS_DE_FECHAMENTO = 10;
const OUTROS_NOMES: Record<string, string[]> = { SUPLOS: ["SUPLOS (ALMOX)"] };
const ARQUIVO_CONTRATOS = "__contract_values_config__";
const ARQUIVO_DADOS = "asana-sync";

let limite = 0; // hora em que é preciso parar de esperar o Asana
async function asana(caminho: string, pat: string): Promise<any> {
  for (let tentativa = 1; ; tentativa++) {
    const r = await fetch(`${ASANA}${caminho}`, { headers: { Authorization: `Bearer ${pat}` } });
    if (r.status === 429 && tentativa < 5) {
      const espera = Math.min(Number(r.headers.get("retry-after")) || 2 ** tentativa, 20) * 1000;
      if (Date.now() + espera < limite) { await new Promise((ok) => setTimeout(ok, espera)); continue; }
    }
    if (!r.ok) throw new Error(r.status === 429 ? "O Asana pediu uma pausa. Aguarde 1 minuto e atualize de novo." : `Asana ${r.status}`);
    return r.json();
  }
}
async function todas(caminho: string, pat: string): Promise<any[]> {
  const out: any[] = [];
  let offset = "";
  do {
    const j = await asana(`${caminho}&limit=100${offset ? `&offset=${encodeURIComponent(offset)}` : ""}`, pat);
    out.push(...j.data);
    offset = j.next_page?.offset ?? "";
  } while (offset);
  return out;
}

const campo = (t: any, nomes: string[]) => (t.custom_fields ?? []).find((f: any) => nomes.includes(norm(f.name)));
// "CONTRATO" aceita mais de um valor ("Mensal, Ato")
const ehMensal = (t: any) => String(campo(t, ["CONTRATO"])?.display_value ?? "").split(",").some((v) => norm(v) === "MENSAL");
function estimativa(t: any): number | null {
  // O campo nativo do Asana vem sempre em minutos; "Horas estimadas", quando não é duração, vem em horas
  const nativo = campo(t, ["ESTIMATED TIME", "TEMPO ESTIMADO"]);
  if (nativo?.number_value > 0) return nativo.number_value;
  const h = campo(t, ["HORAS ESTIMADAS"]);
  return h?.number_value > 0 ? (/\d+\s*h/i.test(h.display_value ?? "") ? h.number_value : h.number_value * 60) : null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    limite = Date.now() + 42_000;
    const pat = process.env.ASANA_PAT;
    if (!pat) throw new Error("ASANA_PAT não configurado na Vercel.");
    const supa = supabaseServidor();
    const quem = await exigirEquipe(req, supa);

    const hoje = diaSP(new Date());
    const mesHoje = hoje.slice(0, 7);
    const q = String(req.query.mes ?? "");
    const mes = q === "anterior" ? mesAnterior(mesHoje) : /^\d{4}-(0[1-9]|1[0-2])$/.test(q) ? q : mesHoje;
    if (mes > mesHoje) return res.status(400).json({ ok: false, erro: "Esse mês ainda não começou." });
    const corrente = mes === mesHoje;
    if (quem === "cron" && q === "anterior" && Number(hoje.slice(8)) > DIAS_DE_FECHAMENTO) return res.status(200).json({ ok: true, mes, fechado: true });
    const [ano, m] = mes.split("-").map(Number);

    const [cadastro, equipe, historico] = await Promise.all([
      supa("clientes?select=nome,apelidos,ativo,cliente_contratos(valor_mensal,valor_credito,vigencia_inicio,vigencia_fim)") as Promise<ClienteCadastro[]>,
      supa("equipe?select=nome,apelidos,equipe_taxas(valor_hora,vigencia_inicio,vigencia_fim)") as Promise<Pessoa[]>,
      supa(`monthly_snapshots?select=total_horas,total_valor,client_data&month=eq.${m}&year=eq.${ano}`),
    ]);
    const gravado = historico[0] ?? null;
    // Mês passado também inclui quem já saiu, se estava no retrato daquele mês
    const estavam = new Set<string>((gravado?.client_data ?? []).map((c: any) => norm(c.project)));
    const ate = corrente ? hoje : ultimoDia(mes);
    const clientes = cadastro.filter((c) => contratoNoMes(c, mes, ate) && (c.ativo || (!corrente && estavam.has(norm(c.nome)))));
    if (!clientes.length || !equipe.length) throw new Error("O cadastro de clientes ou da equipe voltou vazio. Nada foi alterado.");
    const nomes = clientes.map((c) => ({ nome: c.nome, chaves: [c.nome, ...(c.apelidos ?? []), ...(OUTROS_NOMES[norm(c.nome)] ?? [])].map(norm) }));

    // Projeto arquivado entra se foi mexido a partir do início do mês: as horas dele também são do mês
    const inicio = `${mes}-01T00:00:00-03:00`;
    const projetos = (await todas(`/workspaces/${WORKSPACE_GID}/projects?opt_fields=name,archived,modified_at`, pat))
      .filter((p) => !p.archived || Date.parse(p.modified_at) >= Date.parse(inicio))
      .map((p) => ({ ...p, clientes: clientesDoProjeto(p.name, nomes) }))
      .filter((p) => p.clientes.length);
    const comProjeto = new Set(projetos.flatMap((p) => p.clientes));

    const feitas: TarefaFeita[] = [], previstas: TarefaPrevista[] = [];
    const ler = async (p: any) => {
      const tarefas = await todas(`/projects/${p.gid}/tasks?completed_since=${encodeURIComponent(new Date(inicio).toISOString())}` +
        "&opt_fields=name,completed,completed_at,due_on,actual_time_minutes,assignee.name,completed_by.name,custom_fields.name,custom_fields.display_value,custom_fields.number_value", pat);
      for (const t of tarefas.filter(ehMensal)) for (const cliente of p.clientes) {
        // Quem sai do Asana some do campo responsável das tarefas antigas: nesse caso vale quem concluiu
        const pessoa = (t.assignee?.name ?? (t.completed ? t.completed_by?.name : null) ?? "").trim();
        const base = { taskId: t.gid, taskName: t.name, cliente, pessoa };
        if (t.completed) {
          if (t.actual_time_minutes > 0 && diaSP(t.completed_at).startsWith(mes)) feitas.push({ ...base, minutos: t.actual_time_minutes, concluidaEm: t.completed_at });
        } else if (corrente && t.due_on?.startsWith(mes)) previstas.push({ ...base, minutos: estimativa(t), prazo: t.due_on });
      }
    };
    let falhas: any[] = [];
    const rodar = async (lista: any[], paralelo: number) => {
      const fila = [...lista], ruins: any[] = [];
      await Promise.all(Array.from({ length: paralelo }, async () => {
        for (let p = fila.shift(); p; p = fila.shift()) try { await ler(p); } catch (err) { console.error("[recorrentes]", p.name, err); ruins.push(p); }
      }));
      return ruins;
    };
    falhas = await rodar(projetos, PARALELO);
    if (falhas.length && Date.now() < limite) falhas = await rodar(falhas, 2);

    const dados = calcularRecorrentes({
      mes, hoje, clientes, equipe, feitas, previstas,
      semProjeto: nomes.filter((c) => !comProjeto.has(c.nome)).map((c) => c.nome),
      comErro: [...new Set(falhas.flatMap((p) => p.clientes as string[]))],
    });
    const resumo = {
      ok: true, mes, clientes: dados.clients.length, projetos: projetos.length, horas: dados.totalHoras, valor: dados.totalValor,
      antes: gravado && { horas: Number(gravado.total_horas), valor: Number(gravado.total_valor) },
      incompletos: dados.clients.filter((c) => c.erroAsana).map((c) => c.project),
      semProjeto: dados.clients.filter((c) => c.semProjetoAsana).map((c) => c.project),
      semValor: dados.semValor,
      emMaisDeUm: projetos.filter((p) => p.clientes.length > 1).map((p) => p.name),
    };
    if (req.query.simular) return res.status(200).json({ ...resumo, simulado: true, porCliente: dados.clients.map((c) => [c.project, c.horasMensal, c.valorMensal]) });

    // Mês passado: nunca troca um retrato por outro incompleto
    if (!corrente && falhas.length) return res.status(200).json({ ...resumo, ok: false, erro: "O Asana não devolveu todos os projetos. O histórico foi mantido." });
    const perde = (novo: number, antigo: unknown) => novo < Number(antigo) * 0.95;
    if (!corrente && gravado && (perde(dados.totalHoras, gravado.total_horas) || perde(dados.totalValor, gravado.total_valor)) && !req.query.forcar) {
      return res.status(200).json({ ...resumo, mantido: true, motivo: "A nova leitura tem menos horas ou menos valor do que o histórico. O histórico foi mantido." });
    }

    // Mês corrente: leitura com falha não substitui uma mais completa do mesmo mês
    if (corrente && falhas.length) {
      const [atual] = await supa(`dashboard_data?select=mes:data->>mes,horas:data->totalHoras&file_name=eq.${ARQUIVO_DADOS}&limit=1`);
      if (atual?.mes === mes && dados.totalHoras < Number(atual.horas)) {
        return res.status(200).json({ ...resumo, ok: false, erro: "O Asana não devolveu todos os projetos. Os dados anteriores foram mantidos." });
      }
    }

    const agora = new Date().toISOString();
    if (corrente) {
      // A lista de contratos que as telas usam é sempre a do cadastro
      await gravarCopia(supa, ARQUIVO_CONTRATOS, cadastro.filter((c) => c.ativo).flatMap((c) => {
        const v = vigenteEm(c.cliente_contratos, hoje);
        return v ? [{ cliente: c.nome, valorMensalPago: Number(v.valor_mensal), valorMensalCredito: Number(v.valor_credito) }] : [];
      }));
      await gravarCopia(supa, ARQUIVO_DADOS, dados);
    }
    // Leitura com falha atualiza a tela (com aviso no cliente), mas não o histórico
    if (!falhas.length) {
      await supa("monthly_snapshots?on_conflict=month,year", {
        method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
        body: {
          month: m, year: ano, total_horas: dados.totalHoras, total_valor: dados.totalValor, updated_at: agora,
          client_data: dados.clients.filter((c) => c.valorMensal > 0).map((c) => ({ project: c.project, horasMensal: c.horasMensal, valorMensal: c.valorMensal })),
        },
      });
    }
    return res.status(200).json(resumo);
  } catch (err) {
    if (err instanceof Recusado) return res.status(err.status).json({ ok: false, erro: err.message });
    console.error("[recorrentes]", err);
    return res.status(500).json({ ok: false, erro: err instanceof Error ? err.message : "Não foi possível atualizar." });
  }
}
