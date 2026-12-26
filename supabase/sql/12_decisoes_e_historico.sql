-- =====================================================================
-- Painel WSA · Processos: decisões em aberto, histórico de versões e quem cobre
-- Rodar inteiro no SQL Editor do Supabase. Pode rodar de novo: não apaga nada.
--
-- Decisão: uma pergunta que segura o processo, com quem decide e respostas prontas.
-- Vê e registra quem cuida dos processos (administrador, gestão e sócios); criar e apagar, só quem edita.
-- A tabela fica fechada: tudo passa pelas funções abaixo, que conferem o perfil.
-- =====================================================================

create table if not exists ph_decisoes (
  id uuid primary key default gen_random_uuid(),
  processo_id uuid not null references ph_processos(id) on delete cascade,
  pergunta text not null check (length(trim(pergunta)) between 5 and 500),
  contexto text,                        -- como é hoje ou o que o processo propõe
  opcoes text[] not null default '{}',  -- respostas prontas
  quem text not null,                   -- quem decide: Sócio, Pessoas e Cultura...
  prazo date, ordem int not null default 100,
  status text not null default 'aberta' check (status in ('aberta','decidida','aplicada')),  -- aplicada: já está no texto do processo
  resposta text, decidido_por text, respondido_por uuid, respondido_em timestamptz,
  criado_por uuid default auth.uid(), criado_em timestamptz not null default now()
);
create index if not exists ph_dec_processo on ph_decisoes (processo_id);
alter table ph_decisoes enable row level security;
revoke all on ph_decisoes from public, anon, authenticated;

-- Quem assume o processo quando a pessoa responsável não está
alter table ph_processos add column if not exists substituto_id uuid references equipe(id) on delete set null;

create or replace function ph_ver_decisoes() returns table (id uuid, processo_id uuid, pergunta text, contexto text, opcoes text[], quem text, prazo date, status text,
  resposta text, decidido_por text, respondido_em timestamptz) language sql stable security definer set search_path = public as $$
  select d.id, d.processo_id, d.pergunta, d.contexto, d.opcoes, d.quem, d.prazo, d.status, d.resposta, d.decidido_por, d.respondido_em
  from ph_decisoes d join ph_processos p on p.id = d.processo_id
  where (select ph_ve_tudo()) and p.arquivado_em is null
  order by d.prazo nulls last, d.ordem, d.criado_em limit 2000 $$;

create or replace function ph_decidir(p_id uuid, p_resposta text, p_decidido_por text) returns void language plpgsql security definer set search_path = public as $$
declare r text := trim(coalesce(p_resposta, '')); q text;
begin
  if not ph_ve_tudo() then raise exception 'Só quem cuida dos processos registra decisões.'; end if;
  if r = '' then raise exception 'Escreva a decisão.'; end if;
  if length(r) > 2000 then raise exception 'A decisão passou de 2.000 letras. Resuma um pouco.'; end if;
  update ph_decisoes set status = 'decidida', resposta = r, respondido_por = auth.uid(), respondido_em = now(),
    decidido_por = coalesce(nullif(trim(coalesce(p_decidido_por, '')), ''), (select coalesce(nullif(trim(p.name), ''), p.email) from profiles p where p.user_id = auth.uid()))
  where id = p_id returning pergunta || ' ' || resposta || ' (' || coalesce(decidido_por, 'sem nome') || ')' into q;
  if q is null then raise exception 'Decisão não encontrada.'; end if;
  insert into ph_auditoria (usuario, acao, tabela, registro, detalhe) values (auth.uid(), 'update', 'ph_decisoes', p_id, q);
end $$;

-- 'aberta' desfaz a decisão; 'aplicada' diz que o texto do processo já foi atualizado
create or replace function ph_situar_decisao(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare d ph_decisoes;
begin
  if not ph_ve_tudo() or (p_status = 'aplicada' and not ph_edita()) then raise exception 'Seu perfil não muda esta decisão.'; end if;
  if p_status not in ('aberta', 'decidida', 'aplicada') then raise exception 'Situação desconhecida.'; end if;
  select * into d from ph_decisoes where id = p_id for update;
  if d.id is null or d.status = 'aberta' then raise exception 'Esta pergunta ainda não tem decisão.'; end if;
  if p_status = 'aberta' then
    insert into ph_auditoria (usuario, acao, tabela, registro, detalhe) values (auth.uid(), 'update', 'ph_decisoes', p_id, 'Desfeita: ' || d.pergunta || ' ' || d.resposta);
    update ph_decisoes set status = 'aberta', resposta = null, decidido_por = null, respondido_por = null, respondido_em = null where id = p_id;
  else
    update ph_decisoes set status = p_status where id = p_id;
  end if;
end $$;

-- Sem p_id, cria a pergunta; com ele, corrige uma que ainda está em aberto
create or replace function ph_perguntar(p_processo uuid, p_pergunta text, p_quem text, p_contexto text, p_opcoes text[], p_prazo date, p_id uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare feita uuid; q text := trim(coalesce(p_pergunta, '')); c text := nullif(trim(coalesce(p_contexto, '')), '');
begin
  if not ph_edita() then raise exception 'Só quem edita os processos cria perguntas.'; end if;
  if length(q) not between 5 and 500 then raise exception 'Escreva a pergunta em até 500 letras.'; end if;
  if trim(coalesce(p_quem, '')) = '' then raise exception 'Diga quem decide.'; end if;
  if p_id is null then
    insert into ph_decisoes (processo_id, pergunta, quem, contexto, opcoes, prazo) values (p_processo, q, trim(p_quem), c, coalesce(p_opcoes, '{}'), p_prazo) returning id into feita;
  else
    update ph_decisoes set processo_id = p_processo, pergunta = q, quem = trim(p_quem), contexto = c, opcoes = coalesce(p_opcoes, '{}'), prazo = p_prazo where id = p_id and status = 'aberta' returning id into feita;
    if feita is null then raise exception 'Só dá para corrigir uma pergunta ainda em aberto.'; end if;
  end if;
  return feita;
end $$;

create or replace function ph_apagar_decisao(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare q text;
begin
  if not ph_edita() then raise exception 'Só quem edita os processos apaga perguntas.'; end if;
  delete from ph_decisoes where id = p_id and status = 'aberta' returning pergunta into q;
  if q is null then raise exception 'Só dá para apagar uma pergunta ainda em aberto.'; end if;
  insert into ph_auditoria (usuario, acao, tabela, registro, detalhe) values (auth.uid(), 'delete', 'ph_decisoes', p_id, q);
end $$;

-- O que mudou em cada versão e quem aprovou
create or replace function ph_historico(p_processo uuid) returns table (id uuid, numero int, status text, resumo text, aprovado_em timestamptz, aprovado_por text)
language sql stable security definer set search_path = public as $$
  select v.id, v.numero, v.status, v.resumo, v.aprovado_em, coalesce(nullif(trim(p.name), ''), p.email)
  from ph_versoes v left join profiles p on p.user_id = v.aprovado_por
  where v.processo_id = p_processo and (select ph_ve_tudo()) order by v.numero desc $$;

-- Quantos passos cada um faz: mostra de quem o escritório mais depende. O processo de exemplo não conta.
create or replace function ph_quem_faz() returns table (quem text, passos int, processos int) language sql stable security definer set search_path = public as $$
  with atual as (  -- a versão publicada; sem ela, a que está em edição
    select distinct on (v.processo_id) v.id, v.processo_id from ph_versoes v join ph_processos p on p.id = v.processo_id
    where v.status <> 'arquivado' and p.arquivado_em is null and not p.demonstrativo order by v.processo_id, (v.status = 'publicado') desc, v.numero desc)
  select r.nome, count(*)::int, count(distinct t.processo_id)::int
  from ph_atividades a join atual t on t.id = a.versao_id join ph_raias r on r.id = a.raia_id
  where a.tipo in ('atividade', 'subprocesso') and (select ph_ve_tudo()) group by r.nome order by 2 desc, 1 $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as nome from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
      and p.proname in ('ph_ver_decisoes','ph_decidir','ph_situar_decisao','ph_perguntar','ph_apagar_decisao','ph_historico','ph_quem_faz') loop
    execute format('revoke all on function %s from public, anon', f.nome); execute format('grant execute on function %s to authenticated, service_role', f.nome);
  end loop;
end $$;
notify pgrst, 'reload schema';
