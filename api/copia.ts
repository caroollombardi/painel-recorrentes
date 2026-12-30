import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createHash } from "node:crypto";
import { conexao, exigirAdmin, gravarCopia, Recusado, supabaseServidor } from "./_lib/acesso.js";
import {
  cabeNoEditor, diaDaCopia, emOrdem, encolheram, leiaMe, montarZip, nomeDoArquivo, quaisApagar, sqlDasPessoas, sqlDaTabela,
  type Arquivo, type Encolheu, type Pessoa, type Tabela,
} from "./_lib/copia-core.js";

// =====================================================================
// Cópia de segurança do painel. O plano gratuito do Supabase não guarda nenhuma.
// Toda madrugada: lê o banco inteiro, monta um .zip e guarda em uma tarefa privada do Asana, fora do Supabase.
// Depois baixa o arquivo de volta e confere se é igual ao que saiu daqui.
//   GET              → a rotina da madrugada. São duas chamadas: a segunda só trabalha se a primeira falhou. Desligada, não faz nada
//   GET ?lista=1     → as cópias guardadas e, com ela desligada, de quem seria a tarefa (administrador)
//   GET ?simular=1   → lê tudo e não guarda nada (administrador)
//   POST { acao: "ligar" }    → faz a primeira cópia e deixa a rotina ligada; { acao: "desligar" } para (administrador)
//   POST { acao: "copiar" }   → faz uma cópia agora (administrador)
//   POST { acao: "aceitar" }  → as linhas que sumiram foram apagadas de propósito (administrador)
// Precisa do supabase/sql/13_copia_de_seguranca.sql.
// =====================================================================

export const config = { maxDuration: 60 };

const ASANA = "https://app.asana.com/api/1.0";
const ESTADO = "__copia__"; // linha de dashboard_data que as telas leem
const TAREFA = "Cópia de segurança do Painel WSA";
const NOTA = "O painel guarda aqui, toda madrugada, uma cópia completa dele. Não apague esta tarefa nem os anexos.\n\nFicam as 14 cópias mais recentes e a primeira de cada mês, por um ano. O arquivo LEIA-ME, dentro de cada uma, explica como recuperar.\n\nA tarefa é privada: as cópias têm valores de contrato e valor-hora do time.";
const PAGINA = 1000, LIMITE_DOCUMENTOS = 40 * 1024 * 1024;

interface Estado {
  /** Ela leva valores de contrato e valor-hora: só roda depois que um administrador liga, na aba. */ ligada?: boolean;
  /** Onde ficam. */ tarefa?: string; url?: string; dono?: string;
  /** A última que deu certo. */ quando?: string; arquivo?: string; bytes?: number; linhas?: number; fora?: string[]; tabelas?: Record<string, number>;
  /** O tamanho normal de cada tabela, para notar se uma encolheu. */ referencia?: Record<string, number>; encolheram?: Encolheu[];
  erro?: { quando: string; texto: string } | null;
}
type Supa = ReturnType<typeof supabaseServidor>;

/** Erro que a pessoa pode entender e resolver: o texto vai para a tela. */
class Aviso extends Error {}
const diaDeHoje = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!process.env.ASANA_PAT || !process.env.ASANA_WORKSPACE) return res.status(500).json({ ok: false, erro: "Falta a chave do Asana na Vercel." });
  try {
    const supa = supabaseServidor(), quem = await exigirAdmin(req, supa);
    const estado: Estado = (await supa(`dashboard_data?select=data&file_name=eq.${ESTADO}&order=updated_at.desc&limit=1`))?.[0]?.data ?? {};

    if (req.method === "GET" && req.query.lista) {
      const copias = estado.tarefa ? await listar(estado.tarefa) : [];
      if (estado.ligada) return res.status(200).json({ ok: true, copias });
      const guardaria = await donoDoAsana(supa).then((d) => ({ guardaria: d.nome })).catch((e) => ({ aviso: textoDoErro(e) }));
      return res.status(200).json({ ok: true, copias, ...guardaria });
    }
    if (req.method === "GET" && req.query.simular) {
      const { zip, ...feita } = await lerTudo(supa);
      return res.status(200).json({ ok: true, simulado: true, guardaria: (await donoDoAsana(supa)).nome, bytes: zip.length, ...feita });
    }
    if (req.method === "POST" && req.body?.acao === "aceitar") {
      await gravarCopia(supa, ESTADO, { ...estado, referencia: estado.tabelas, encolheram: [] });
      return res.status(200).json({ ok: true });
    }
    if (req.method === "POST" && req.body?.acao === "desligar") {
      await gravarCopia(supa, ESTADO, { ...estado, ligada: false, erro: null });
      return res.status(200).json({ ok: true });
    }
    const ligar = req.method === "POST" && req.body?.acao === "ligar";
    if (!(req.method === "GET" && quem === "cron") && !ligar && !(req.method === "POST" && req.body?.acao === "copiar")) return res.status(405).json({ ok: false, erro: "Método não permitido" });
    if (quem === "cron" && !estado.ligada) return res.status(200).json({ ok: true, desligada: true });
    if (quem === "cron" && estado.arquivo === nomeDoArquivo(diaDeHoje())) return res.status(200).json({ ok: true, jaFeita: true });

    try {
      return res.status(200).json({ ok: true, ...(await copiar(supa, estado, ligar || !!estado.ligada)) });
    } catch (e) {
      await gravarCopia(supa, ESTADO, { ...estado, erro: { quando: new Date().toISOString(), texto: textoDoErro(e) } }).catch(() => {});
      throw e;
    }
  } catch (e: any) {
    if (e instanceof Recusado) return res.status(e.status).json({ ok: false, erro: e.message });
    console.error("[copia]", e);
    return res.status(500).json({ ok: false, erro: textoDoErro(e) });
  }
}

function textoDoErro(e: any): string {
  if (e instanceof Aviso) return e.message;
  return /rpc\/copia_\w+: 404/.test(String(e?.message)) ? "Falta rodar no Supabase o arquivo da cópia de segurança." : "Não deu para concluir a cópia. Tente de novo em alguns minutos.";
}

async function copiar(supa: Supa, estado: Estado, ligada: boolean) {
  const { zip, ...feita } = await lerTudo(supa);
  const dono = await donoDoAsana(supa), tarefa = await garantirTarefa(estado, dono.gid);
  Object.assign(estado, { tarefa: tarefa.gid, url: tarefa.url }); // se falhar daqui para a frente, a próxima tentativa usa a mesma tarefa

  const form = new FormData();
  form.append("parent", tarefa.gid);
  form.append("file", new Blob([new Uint8Array(zip)], { type: "application/zip" }), feita.arquivo);
  const anexo = await asana("/attachments", { method: "POST", form });
  if (!(await voltouIgual(anexo.gid, zip))) {
    await asana(`/attachments/${anexo.gid}`, { method: "DELETE" }).catch(() => {});
    throw new Aviso("A cópia chegou ao Asana, mas não voltou igual na conferência, e foi descartada. A anterior continua valendo.");
  }

  // Tabela que encolheu mantém o tamanho antigo como referência: o aviso continua até alguém dizer que está certo
  const perdas = encolheram(estado.referencia ?? {}, feita.tabelas);
  const novo: Estado = { ligada, tarefa: tarefa.gid, url: tarefa.url, dono: dono.nome, ...feita, bytes: zip.length, referencia: { ...feita.tabelas, ...Object.fromEntries(perdas.map((p) => [p.tabela, p.antes])) }, encolheram: perdas, erro: null };
  await gravarCopia(supa, ESTADO, novo);
  // Até lá nenhuma cópia antiga sai: ela pode ser a única com o que sumiu
  const saem = perdas.length ? [] : quaisApagar(await anexos(tarefa.gid));
  for (const a of saem) await asana(`/attachments/${a.id}`, { method: "DELETE" }).catch((e) => console.warn("[copia] não apagou", a.nome, e));
  return { arquivo: feita.arquivo, quando: feita.quando, bytes: zip.length, encolheram: perdas, apagadas: saem.length };
}

// ---------------------------------------------------------------------
// Ler: o banco, os documentos anexados e quem tem acesso
// ---------------------------------------------------------------------

async function lerTudo(supa: Supa) {
  const agora = new Date();
  const [estrutura, lista] = await Promise.all([supa("rpc/copia_estrutura", { method: "POST", body: {} }) as Promise<string>, supa("rpc/copia_tabelas", { method: "POST", body: {} }) as Promise<Tabela[]>]);
  if (!lista?.length || !estrutura) throw new Aviso("O banco não devolveu nenhuma tabela. Nada foi guardado.");

  const lidas = new Map<string, string[]>(), fila = [...lista];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let t = fila.shift(); t; t = fila.shift()) {
      const linhas: string[] = [];
      for (;;) {
        const pagina = await supa("rpc/copia_linhas", { method: "POST", body: { p_tabela: t.tabela, p_de: linhas.length, p_quantas: PAGINA } }) as string;
        const novas = pagina ? pagina.split(",\n") : []; // dentro de uma linha não há quebra solta: o JSON escreve \n
        linhas.push(...novas);
        if (novas.length < PAGINA) break;
      }
      // Uma ou outra pode ter saído no meio da leitura; mais que isso é leitura pela metade
      if (linhas.length < t.linhas * 0.99 - 1) throw new Aviso(`A tabela ${t.tabela} veio pela metade (${linhas.length} de ${t.linhas} linhas). Nada foi guardado.`);
      lidas.set(t.tabela, linhas);
    }
  }));

  const dados: Arquivo[] = [], grandes: string[] = [], tabelas: Record<string, number> = {};
  emOrdem(lista).forEach((t, i) => {
    const linhas = lidas.get(t.tabela)!, partes = sqlDaTabela({ ...t, linhas: linhas.length }, linhas);
    tabelas[t.tabela] = linhas.length;
    partes.forEach((sql, k) => {
      const nome = `2-dados/${String(i + 1).padStart(2, "0")}-${t.tabela}${partes.length > 1 ? `-parte-${String(k + 1).padStart(2, "0")}` : ""}.sql`;
      if (!cabeNoEditor(sql)) grandes.push(nome);
      dados.push({ nome, dados: Buffer.from(sql, "utf8") });
    });
  });

  const [pessoas, { documentos, fora }] = await Promise.all([lerPessoas(), lerDocumentos()]);
  const linhas = Object.values(tabelas).reduce((s, v) => s + v, 0);
  const resumo = { quando: agora.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }), tabelas: lista.length, linhas, documentos: documentos.length, fora, grandes };
  const zip = montarZip([
    { nome: "LEIA-ME.txt", dados: Buffer.from(`\ufeff${leiaMe(resumo)}`, "utf8") },
    { nome: "1-estrutura.sql", dados: Buffer.from(estrutura, "utf8") },
    ...dados,
    { nome: "3-pessoas.sql", dados: Buffer.from(sqlDasPessoas(pessoas), "utf8") },
    ...documentos,
  ], agora);
  return { zip, arquivo: nomeDoArquivo(diaDeHoje(agora)), quando: agora.toISOString(), linhas, tabelas, fora };
}

async function supabase(caminho: string, corpo?: unknown): Promise<Response> {
  const { url, cabecalhos } = conexao();
  const r = await fetch(`${url}${caminho}`, { method: corpo ? "POST" : "GET", headers: cabecalhos, body: corpo ? JSON.stringify(corpo) : undefined });
  if (!r.ok) throw new Error(`Supabase ${caminho.split("?")[0]}: ${r.status}`);
  return r;
}

async function lerPessoas(): Promise<Pessoa[]> {
  const j = await (await supabase("/auth/v1/admin/users?per_page=1000")).json();
  return (j?.users ?? []).map((u: any) => ({ id: u.id, email: u.email, nome: u.user_metadata?.name ?? null, criado_em: u.created_at, bloqueado_ate: u.banned_until ?? null }));
}

/** Os arquivos anexados no painel. Se um não vier, a cópia sai sem ele e diz qual foi. */
async function lerDocumentos(): Promise<{ documentos: Arquivo[]; fora: string[] }> {
  const documentos: Arquivo[] = [], fora: string[] = [];
  let total = 0;
  try {
    for (const { id: balde } of await (await supabase("/storage/v1/bucket")).json() as { id: string }[]) {
      const pastas = [""];
      for (let pasta = pastas.shift(); pasta !== undefined; pasta = pastas.shift()) {
        for (let de = 0; ; de += PAGINA) {
          const itens = await (await supabase(`/storage/v1/object/list/${encodeURIComponent(balde)}`, { prefix: pasta, limit: PAGINA, offset: de })).json() as { id: string | null; name: string; metadata?: { size?: number } | null }[];
          for (const i of itens) {
            const caminho = pasta ? `${pasta}/${i.name}` : i.name, nome = `4-documentos/${balde}/${caminho}`, tamanho = i.metadata?.size ?? 0;
            if (!i.id) { pastas.push(caminho); continue; } // sem id é uma pasta
            if (total + tamanho > LIMITE_DOCUMENTOS) { fora.push(`${nome} (grande demais)`); continue; }
            try {
              const r = await supabase(`/storage/v1/object/${encodeURIComponent(balde)}/${caminho.split("/").map(encodeURIComponent).join("/")}`);
              documentos.push({ nome, dados: Buffer.from(await r.arrayBuffer()) });
              total += tamanho;
            } catch (e) { console.warn("[copia]", nome, e); fora.push(nome); }
          }
          if (itens.length < PAGINA) break;
        }
      }
    }
  } catch (e) { console.warn("[copia] documentos", e); fora.push("4-documentos (não deu para listar)"); }
  return { documentos, fora };
}

// ---------------------------------------------------------------------
// Guardar: uma tarefa privada do Asana
// ---------------------------------------------------------------------

async function asana(caminho: string, init: { method?: string; body?: unknown; form?: FormData } = {}, tentativa = 1): Promise<any> {
  const r = await fetch(`${ASANA}${caminho}`, {
    method: init.method ?? "GET", headers: { Authorization: `Bearer ${process.env.ASANA_PAT}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    body: init.form ?? (init.body ? JSON.stringify({ data: init.body }) : undefined),
  });
  if (r.status === 429 && tentativa < 3) {
    await new Promise((ok) => setTimeout(ok, Math.min(Number(r.headers.get("retry-after")) || 2 ** tentativa, 10) * 1000));
    return asana(caminho, init, tentativa + 1);
  }
  if (!r.ok) throw Object.assign(new Error(`Asana ${caminho.split("?")[0]}: ${r.status} ${(await r.text()).slice(0, 300)}`), { status: r.status });
  return (await r.json()).data;
}
const seExistir = (e: any) => { if (e.status === 404 || e.status === 403) return null; throw e; };

interface Anexo { id: string; nome: string; em: string; bytes: number; url: string | null }
const anexos = async (tarefa: string): Promise<Anexo[]> => ((await asana(`/attachments?parent=${tarefa}&limit=100&opt_fields=name,created_at,size,permanent_url`).catch(seExistir)) ?? [])
  .map((a: any) => ({ id: a.gid, nome: a.name, em: a.created_at, bytes: a.size ?? 0, url: a.permanent_url ?? null }));

const listar = async (tarefa: string) => (await anexos(tarefa)).filter((a) => diaDaCopia(a.nome)).sort((a, b) => b.em.localeCompare(a.em)).map(({ em, bytes, url }) => ({ em, bytes, url }));

/** A tarefa é privada de quem é dono do acesso do Asana: só segue se essa pessoa administra o painel hoje. */
async function donoDoAsana(supa: Supa): Promise<{ gid: string; nome: string }> {
  const eu = await asana("/users/me?opt_fields=name,email"), email = String(eu.email ?? "").toLowerCase();
  const [perfis, admins] = await Promise.all([supa("profiles?select=user_id,email,is_active"), supa("user_roles?select=user_id&role=eq.admin")]) as [{ user_id: string; email: string | null; is_active: boolean | null }[], { user_id: string }[]];
  if (!perfis.some((p) => p.email?.toLowerCase() === email && p.is_active !== false && admins.some((a) => a.user_id === p.user_id)))
    throw new Aviso(`O acesso ao Asana que o painel usa é de ${eu.name}, que não administra o painel. Nada foi guardado.`);
  return { gid: eu.gid, nome: eu.name };
}

/** Sem projeto, a tarefa só aparece para quem é responsável por ela. */
async function garantirTarefa(estado: Estado, dono: string): Promise<{ gid: string; url: string }> {
  const t = (estado.tarefa ? await asana(`/tasks/${estado.tarefa}?opt_fields=permalink_url`).catch(seExistir) : null)
    ?? await asana("/tasks?opt_fields=permalink_url", { method: "POST", body: { workspace: process.env.ASANA_WORKSPACE, assignee: dono, name: TAREFA, notes: NOTA } });
  return { gid: t.gid, url: t.permalink_url };
}

/** Cópia que não volta igual não é cópia. */
async function voltouIgual(anexo: string, zip: Buffer): Promise<boolean> {
  const digital = (b: Buffer) => createHash("sha256").update(b).digest("hex"), certa = digital(zip);
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise((ok) => setTimeout(ok, 1500));
    const { download_url } = await asana(`/attachments/${anexo}?opt_fields=download_url`);
    const r = download_url ? await fetch(download_url).catch(() => null) : null;
    if (r?.ok && digital(Buffer.from(await r.arrayBuffer())) === certa) return true;
  }
  return false;
}
