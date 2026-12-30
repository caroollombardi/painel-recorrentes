import { deflateRawSync } from "node:zlib";

// Cópia de segurança: tudo o que não depende de rede. O arquivo é um .zip comum, para abrir em qualquer computador,
// e os dados vão como SQL: devolver uma tabela é colar o arquivo dela no SQL Editor do Supabase.

export interface Tabela { tabela: string; linhas: number; colunas: string[]; seriais: string[]; depende: string[] }
export interface Pessoa { id: string; email: string; nome: string | null; criado_em: string; bloqueado_ate: string | null }
export interface Arquivo { nome: string; dados: Buffer }
export interface Encolheu { tabela: string; antes: number; agora: number }

const n = (v: number) => v.toLocaleString("pt-BR");
const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const LIMITE_SQL = 900_000; // o SQL Editor do Supabase recusa consulta de perto de 1 MB

/** Texto entre cifrões: nada do que está dentro precisa de tratamento, nem aspas nem quebras de linha. */
function entreCifroes(texto: string): string {
  let marca = "$copia$";
  for (let i = 1; texto.includes(marca); i++) marca = `$copia${i}$`;
  return `${marca}${texto}${marca}`;
}
// Parados, os gatilhos não mudam nada no caminho, e uma tabela pode voltar antes da outra que ela cita
const INICIO = "begin;\nset local session_replication_role = replica;";

/** Quem é citado por outra tabela vem antes dela, para voltar na ordem certa. */
export function emOrdem(tabelas: Tabela[]): Tabela[] {
  const falta = new Map([...tabelas].sort((a, b) => a.tabela.localeCompare(b.tabela)).map((t) => [t.tabela, t])), pronta: Tabela[] = [];
  while (falta.size) {
    const livres = [...falta.values()].filter((t) => !t.depende.some((d) => falta.has(d)));
    for (const t of livres.length ? livres : [...falta.values()]) { pronta.push(t); falta.delete(t.tabela); } // uma citando a outra: vão como der
  }
  return pronta;
}

/** O SQL que devolve as linhas de uma tabela. Se não couber de uma vez no SQL Editor, sai em partes, e cada parte roda sozinha. Tabela vazia não tem arquivo. */
export function sqlDaTabela(t: Tabela, linhas: string[]): string[] {
  const alvo = `public.${q(t.tabela)}`, colunas = t.colunas.map(q).join(", "), partes: string[][] = [];
  let tamanho = Infinity;
  for (const l of linhas) {
    const bytes = Buffer.byteLength(l) + 2;
    if (tamanho + bytes > LIMITE_SQL) { partes.push([]); tamanho = 0; }
    partes.at(-1)!.push(l); tamanho += bytes;
  }
  return partes.map((p, i) => [
    `-- ${t.tabela}: ${n(t.linhas)} linha${t.linhas === 1 ? "" : "s"}${partes.length > 1 ? `, parte ${i + 1} de ${partes.length}` : ""}`,
    "-- Recoloca o que sumiu. Linha que ainda existe na tabela fica como está.",
    INICIO,
    `insert into ${alvo} (${colunas}) overriding system value\nselect ${colunas} from jsonb_populate_recordset(null::${alvo}, ${entreCifroes(`[\n${p.join(",\n")}\n]`)})\non conflict do nothing;`,
    // A numeração segue do maior número que existir, e nunca volta para trás
    ...t.seriais.map((c) => { const s = `pg_get_serial_sequence('${alvo}', '${c}')`; return `select setval(${s}, greatest((select max(${q(c)}) from ${alvo}), nextval(${s})));`; }),
    "commit;", "",
  ].join("\n"));
}

/** Quem tinha acesso, com o mesmo id, para os perfis continuarem valendo. A senha não sai do Supabase: cada um cria outra. */
export function sqlDasPessoas(pessoas: Pessoa[]): string {
  return `-- Quem tinha acesso ao painel: ${n(pessoas.length)}. Só para um projeto novo do Supabase. Todos voltam sem senha.
${INICIO}
create temp table pessoas on commit drop as select * from jsonb_to_recordset(${entreCifroes(JSON.stringify(pessoas, null, 1))}) as p(id uuid, email text, nome text, criado_em timestamptz, bloqueado_ate timestamptz);
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, banned_until, confirmation_token, recovery_token, email_change, email_change_token_new)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, criado_em, '{"provider": "email", "providers": ["email"]}', jsonb_build_object('name', nome), criado_em, now(), bloqueado_ate, '', '', '', ''
from pessoas on conflict do nothing;
insert into auth.identities (provider_id, user_id, provider, identity_data, created_at, updated_at)
select id::text, id, 'email', jsonb_build_object('sub', id, 'email', email, 'email_verified', true), criado_em, now()
from pessoas on conflict do nothing;
commit;
`;
}

// Estas se refazem sozinhas, com o que está no Asana: encolher faz parte
const DO_ASANA = new Set(["carteira_projetos", "contratos_tarefas", "indicadores_sincronizacao", "societario_documentos", "societario_esperas", "societario_fora_radar", "societario_projetos", "time_entries"]);
/** Tabela preenchida por gente que perdeu mais de um terço das linhas. As muito pequenas oscilam e não contam. */
export function encolheram(antes: Record<string, number>, agora: Record<string, number>): Encolheu[] {
  return Object.entries(antes).filter(([t, a]) => a >= 5 && !DO_ASANA.has(t) && (agora[t] ?? 0) < (a * 2) / 3).map(([tabela, a]) => ({ tabela, antes: a, agora: agora[tabela] ?? 0 }));
}

const NOME = /^copia-painel-(\d{4}-\d{2}-\d{2})\.zip$/;
export const nomeDoArquivo = (dia: string) => `copia-painel-${dia}.zip`;
export const diaDaCopia = (nome: string) => NOME.exec(nome)?.[1] ?? null;

/**
 * O que já pode sair: ficam as 14 cópias mais recentes e a primeira de cada mês, por um ano.
 * Só entra na conta arquivo com nome de cópia: qualquer outro que alguém ponha ali não é tocado.
 */
export function quaisApagar<T extends { nome: string; em: string }>(guardadas: T[], recentes = 14, meses = 12): T[] {
  const copias = guardadas.filter((g) => diaDaCopia(g.nome)).sort((a, b) => diaDaCopia(b.nome)!.localeCompare(diaDaCopia(a.nome)!) || b.em.localeCompare(a.em));
  const vistos = new Set<string>(), porDia = copias.filter((c) => !vistos.has(c.nome) && vistos.add(c.nome)); // refeita no mesmo dia: vale a última
  const primeiras = new Map<string, T>();
  for (const c of porDia) primeiras.set(diaDaCopia(c.nome)!.slice(0, 7), c); // a lista vai da mais nova à mais velha
  const fica = new Set([...porDia.slice(0, recentes), ...[...primeiras.values()].slice(0, meses)]);
  return copias.filter((c) => !fica.has(c));
}

const CRC = Uint32Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Um .zip comum, com os nomes em UTF-8. */
export function montarZip(arquivos: Arquivo[], em = new Date()): Buffer {
  const local = new Date(em.getTime() - 3 * 36e5); // horário de Brasília
  const hora = (local.getUTCHours() << 11) | (local.getUTCMinutes() << 5) | (local.getUTCSeconds() >> 1);
  const data = ((local.getUTCFullYear() - 1980) << 9) | ((local.getUTCMonth() + 1) << 5) | local.getUTCDate();
  const corpo: Buffer[] = [], indice: Buffer[] = [];
  let pos = 0;
  for (const a of arquivos) {
    const nome = Buffer.from(a.nome, "utf8"), z = deflateRawSync(a.dados, { level: 9 }), comum = Buffer.alloc(26);
    comum.writeUInt16LE(20, 0); comum.writeUInt16LE(0x0800, 2); comum.writeUInt16LE(8, 4); comum.writeUInt16LE(hora, 6); comum.writeUInt16LE(data, 8);
    comum.writeUInt32LE(crc32(a.dados), 10); comum.writeUInt32LE(z.length, 14); comum.writeUInt32LE(a.dados.length, 18); comum.writeUInt16LE(nome.length, 22);
    const cauda = Buffer.alloc(14); cauda.writeUInt32LE(pos, 10);
    corpo.push(Buffer.from([0x50, 0x4b, 3, 4]), comum, nome, z);
    indice.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), comum, cauda, nome);
    pos += 30 + nome.length + z.length;
  }
  const dir = Buffer.concat(indice), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10); fim.writeUInt32LE(dir.length, 12); fim.writeUInt32LE(pos, 16);
  return Buffer.concat([...corpo, dir, fim]);
}

export function leiaMe(p: { quando: string; tabelas: number; linhas: number; documentos: number; fora: string[]; grandes: string[] }): string {
  return `CÓPIA DE SEGURANÇA DO PAINEL WSA
Feita em ${p.quando}, com ${n(p.tabelas)} tabelas, ${n(p.linhas)} linhas e ${n(p.documentos)} documento${p.documentos === 1 ? "" : "s"}.
Tem valores de contrato e valor-hora do time. Não encaminhe.

O QUE TEM AQUI
1-estrutura.sql   refaz as tabelas, as funções e as regras de acesso
2-dados           as linhas de cada tabela. Os números dão a ordem em que voltam
3-pessoas.sql     quem tinha acesso, sem senha
4-documentos      os arquivos anexados no painel

SUMIU ALGUMA COISA
1. No Supabase do painel, abra o SQL Editor.
2. Cole o arquivo da tabela, que está em 2-dados, e clique em Run. Se ela tiver mais de uma parte, rode todas.
Volta só o que sumiu. O que ainda existe fica como está, mesmo que tenha mudado: nesse caso, procure o valor antigo no arquivo e corrija na tela.
O que depende de algo apagado some junto. Apagou um cliente? Rode também cliente_contratos e cliente_alertas. Apagou um processo? Rode todos os que começam com ph_.

PERDEU O PROJETO INTEIRO
1. Crie um projeto novo no Supabase.
2. No SQL Editor, rode 1-estrutura.sql, os arquivos de 2-dados na ordem dos números e, por fim, 3-pessoas.sql.
3. Em Storage, suba os arquivos de 4-documentos nas pastas de mesmo nome.
4. Em Authentication, desligue "Allow new users to sign up" e escreva o endereço do painel em Site URL.
5. Na Vercel, troque o endereço e as chaves do Supabase e publique de novo.
6. Todos voltam sem senha. Em Authentication, abra o seu usuário e mande a recuperação de senha. Dentro do painel, gere o link dos outros em Configurações, Usuários.
O que vem do Asana (carteira, contratos, prospecção e horas do mês) também se refaz no botão Atualizar.
${p.grandes.length ? `\nARQUIVOS QUE NÃO CABEM NO SQL EDITOR (rodar com o psql)\n${p.grandes.join("\n")}\n` : ""}${p.fora.length ? `\nFICOU DE FORA DESTA CÓPIA\n${p.fora.join("\n")}\n` : ""}`.replace(/\n/g, "\r\n"); // o Bloco de Notas antigo só quebra linha assim
}
export const cabeNoEditor = (sql: string) => Buffer.byteLength(sql) < LIMITE_SQL * 1.05;
