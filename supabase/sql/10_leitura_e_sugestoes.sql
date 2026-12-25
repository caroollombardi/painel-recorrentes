-- =====================================================================
-- Painel WSA · Processos: "Li e entendi" e "Sugerir melhoria"
-- Rodar inteiro no SQL Editor do Supabase. Pode rodar de novo: não apaga nada.
--
-- Leitura: cada pessoa confirma uma vez por versão publicada. Saiu versão nova, confirma de novo.
-- Sugestão: cada um sugere no que consegue ver; administrador, gestão e sócios respondem.
-- As duas tabelas ficam fechadas: tudo passa pelas funções abaixo, que conferem o perfil.
-- =====================================================================

create table if not exists ph_leituras (
  versao_id uuid not null references ph_versoes(id) on delete cascade,
  user_id uuid not null,
  lido_em timestamptz not null default now(),
  primary key (versao_id, user_id)
);
create table if not exists ph_sugestoes (
  id uuid primary key default gen_random_uuid(),
  processo_id uuid not null references ph_processos(id) on delete cascade,
  versao int not null,        -- número da versão que a pessoa estava lendo
  atividade_chave uuid,       -- a mesma atividade em versões diferentes; vazio = o processo inteiro
  passo text,                 -- nome do passo no dia da sugestão
  texto text not null check (length(trim(texto)) between 3 and 2000),
  autor_id uuid not null, criado_em timestamptz not null default now(),
  status text not null default 'nova' check (status in ('nova','aceita','recusada')),
  resposta text, respondido_por uuid, respondido_em timestamptz
);
create index if not exists ph_sug_processo on ph_sugestoes (processo_id);
create index if not exists ph_sug_autor    on ph_sugestoes (autor_id);
create index if not exists ph_leitura_user on ph_leituras (user_id);
do $$ declare t text; begin
  foreach t in array array['ph_leituras','ph_sugestoes'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from public, anon, authenticated', t);
  end loop;
end $$;

-- ---------- Leitura ----------
create or replace function ph_minhas_leituras() returns table (versao_id uuid) language sql stable security definer set search_path = public as $$
  select l.versao_id from ph_leituras l where l.user_id = auth.uid() $$;

create or replace function ph_confirmar_leitura(p_versao uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if ph_papel() is null or not exists (select 1 from ph_versoes v where v.id = p_versao and v.status = 'publicado' and ph_publicado(v.processo_id)) then
    raise exception 'Só dá para confirmar a leitura de um processo publicado.'; end if;
  insert into ph_leituras (versao_id, user_id) values (p_versao, auth.uid()) on conflict do nothing;   -- vale a primeira confirmação
end $$;

-- Quem cuida dos processos vê todo mundo; os demais, só a própria linha
create or replace function ph_leitores(p_versao uuid) returns table (nome text, eu boolean, lido_em timestamptz) language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(p.name), ''), p.email), p.user_id = auth.uid(), l.lido_em
  from profiles p left join ph_leituras l on l.user_id = p.user_id and l.versao_id = p_versao
  where (select ph_versao_visivel(p_versao)) and p.is_active and exists (select 1 from user_roles r where r.user_id = p.user_id)
    and (p.user_id = auth.uid() or (select ph_ve_tudo())) $$;

-- ---------- Sugestões ----------
create or replace function ph_sugerir(p_versao uuid, p_atividade uuid, p_texto text) returns uuid language plpgsql security definer set search_path = public as $$
declare v ph_versoes; a ph_atividades; novo uuid; t text := trim(coalesce(p_texto, ''));
begin
  if not ph_versao_visivel(p_versao) then raise exception 'Seu perfil não vê este processo.'; end if;
  if length(t) < 3 then raise exception 'Escreva a sugestão.'; end if;
  if length(t) > 2000 then raise exception 'A sugestão passou de 2.000 letras. Resuma um pouco.'; end if;
  select * into v from ph_versoes where id = p_versao;
  if p_atividade is not null then select * into a from ph_atividades where id = p_atividade and versao_id = p_versao; end if;
  insert into ph_sugestoes (processo_id, versao, atividade_chave, passo, texto, autor_id)
    values (v.processo_id, v.numero, a.chave, nullif(trim(a.nome), ''), t, auth.uid()) returning id into novo;
  return novo;
end $$;

-- Quem cuida dos processos vê todas; os demais, só as próprias
create or replace function ph_ver_sugestoes() returns table (id uuid, processo_id uuid, versao int, atividade_chave uuid, passo text, texto text, autor text, minha boolean,
  criado_em timestamptz, status text, resposta text, respondido_em timestamptz) language sql stable security definer set search_path = public as $$
  select s.id, s.processo_id, s.versao, s.atividade_chave, s.passo, s.texto, coalesce(nullif(trim(p.name), ''), p.email, 'Pessoa removida'), s.autor_id = auth.uid(),
    s.criado_em, s.status, s.resposta, s.respondido_em
  from ph_sugestoes s left join profiles p on p.user_id = s.autor_id
  where (select ph_papel()) is not null and ((select ph_ve_tudo()) or (s.autor_id = auth.uid() and ph_publicado(s.processo_id)))
  order by (s.status = 'nova') desc, s.criado_em desc limit 2000 $$;

create or replace function ph_responder_sugestao(p_id uuid, p_status text, p_resposta text) returns void language plpgsql security definer set search_path = public as $$
declare r text := nullif(trim(coalesce(p_resposta, '')), '');
begin
  if not ph_ve_tudo() then raise exception 'Só quem cuida dos processos responde sugestões.'; end if;
  if p_status = 'recusada' and r is null then raise exception 'Escreva o motivo: quem sugeriu vai ler.'; end if;
  if p_status = 'nova' then   -- desfaz a resposta
    update ph_sugestoes set status = 'nova', resposta = null, respondido_por = null, respondido_em = null where id = p_id;
  else
    update ph_sugestoes set status = p_status, resposta = r, respondido_por = auth.uid(), respondido_em = now() where id = p_id;
  end if;
  if not found then raise exception 'Sugestão não encontrada.'; end if;
end $$;

create or replace function ph_retirar_sugestao(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from ph_sugestoes where id = p_id and autor_id = auth.uid() and status = 'nova' and ph_papel() is not null;
  if not found then raise exception 'Só dá para retirar uma sugestão sua que ainda não foi respondida.'; end if;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as nome from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
      and p.proname in ('ph_minhas_leituras','ph_confirmar_leitura','ph_leitores','ph_sugerir','ph_ver_sugestoes','ph_responder_sugestao','ph_retirar_sugestao') loop
    execute format('revoke all on function %s from public, anon', f.nome); execute format('grant execute on function %s to authenticated, service_role', f.nome);
  end loop;
end $$;
notify pgrst, 'reload schema';

select 'Pronto: Li e entendi e Sugerir melhoria ligados' as resultado, (select count(*) from ph_leituras) as leituras, (select count(*) from ph_sugestoes) as sugestoes;
