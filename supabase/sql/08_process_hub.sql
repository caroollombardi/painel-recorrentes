-- =====================================================================
-- Painel WSA · Process Hub, fase 1 (arquitetura, biblioteca e modelador)
-- Rodar no SQL Editor do Supabase. Pode rodar de novo: não apaga nada.
--
-- Perfis (os mesmos do painel):
--   admin                          → administra tudo
--   gestao                         → cria e edita processos, envia para aprovação
--   socio                          → vê tudo e aprova a publicação
--   viewer, operacional, indicadores → consultam só o que está publicado
-- As regras valem no banco: esconder um botão na tela não é a proteção.
--
-- Níveis: N1 cadeia de valor · N2 ph_macroprocessos · N3/N4/N5 ph_processos (campo nivel)
-- =====================================================================

create or replace function ph_papel() returns text language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from profiles p where p.user_id = auth.uid() and p.is_active = false) then null
    when exists (select 1 from user_roles where user_id = auth.uid() and role::text = 'admin')  then 'admin'
    when exists (select 1 from user_roles where user_id = auth.uid() and role::text = 'gestao') then 'gestor'
    when exists (select 1 from user_roles where user_id = auth.uid() and role::text = 'socio')  then 'executivo'
    when exists (select 1 from user_roles where user_id = auth.uid()) then 'leitor'
  end $$;
create or replace function ph_edita()   returns boolean language sql stable set search_path = public as $$ select coalesce(ph_papel() in ('admin','gestor'), false) $$;
create or replace function ph_ve_tudo() returns boolean language sql stable set search_path = public as $$ select coalesce(ph_papel() in ('admin','gestor','executivo'), false) $$;
create or replace function ph_aprova()  returns boolean language sql stable set search_path = public as $$ select coalesce(ph_papel() in ('admin','executivo'), false) $$;
create or replace function ph_norm(t text) returns text language sql immutable as $$
  select translate(lower(coalesce(t,'')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') $$;

-- ---------- Tabelas ----------
create table if not exists ph_areas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique, sigla text not null unique check (sigla ~ '^[A-Z]{2,5}$'),
  ordem int not null default 0, ativa boolean not null default true
);
create table if not exists ph_macroprocessos (
  id uuid primary key default gen_random_uuid(),
  nome text not null, tipo text not null check (tipo in ('estrategico','finalistico','suporte')),
  descricao text, ordem int not null default 0, ativo boolean not null default true,
  unique (tipo, nome)
);
create table if not exists ph_processos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[A-Z]{2,5}-[0-9]{3,}$'),
  nome text not null check (length(trim(nome)) > 0),
  nivel text not null default 'processo' check (nivel in ('processo','subprocesso','procedimento')),
  area_id uuid not null references ph_areas(id),
  macroprocesso_id uuid references ph_macroprocessos(id),
  pai_id uuid references ph_processos(id) check (pai_id <> id),
  responsavel_id uuid references equipe(id) on delete set null,
  criticidade text not null default 'media' check (criticidade in ('baixa','media','alta','critica')),
  automacao text not null default 'manual' check (automacao in ('manual','parcial','automatizado')),
  tags text[] not null default '{}',
  proxima_revisao date,
  demonstrativo boolean not null default false,
  arquivado_em timestamptz,
  criado_por uuid default auth.uid(), criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now()
);
create table if not exists ph_versoes (
  id uuid primary key default gen_random_uuid(),
  processo_id uuid not null references ph_processos(id) on delete cascade,
  numero int not null,
  status text not null default 'rascunho' check (status in ('rascunho','mapeamento','revisao','aprovacao','publicado','arquivado')),
  resumo text,                       -- o que mudou nesta versão
  devolucao text,                    -- por que voltou para revisão
  descricao text, objetivo text, gatilho text, entradas text, saidas text, clientes text,
  frequencia text, sla text, sistemas text[] not null default '{}',
  orientacao text not null default 'horizontal' check (orientacao in ('horizontal','vertical')),
  criado_por uuid default auth.uid(), criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now(),
  aprovado_por uuid, aprovado_em timestamptz,
  unique (processo_id, numero)
);
create unique index if not exists ph_uma_publicada on ph_versoes (processo_id) where status = 'publicado';
create unique index if not exists ph_uma_aberta    on ph_versoes (processo_id) where status not in ('publicado','arquivado');

create table if not exists ph_raias (
  id uuid primary key, versao_id uuid not null references ph_versoes(id) on delete cascade,
  nome text not null, tipo text not null default 'cargo' check (tipo in ('area','cargo','sistema','participante')),
  ordem int not null, tamanho int not null default 150 check (tamanho between 100 and 900),
  unique (id, versao_id)
);
create table if not exists ph_atividades (
  id uuid primary key, versao_id uuid not null references ph_versoes(id) on delete cascade,
  chave uuid not null default gen_random_uuid(),   -- a mesma atividade em versões diferentes
  raia_id uuid not null,
  tipo text not null check (tipo in ('inicio','fim','atividade','decisao','paralelo','espera','subprocesso','anotacao')),
  nome text not null default '', codigo text,
  x int not null, y int not null, largura int not null, altura int not null,   -- posição dentro da raia
  execucao text not null default 'manual' check (execucao in ('manual','automatizada')),
  descricao text, cargo text, aprovador text, instrucoes text, entradas text, saidas text, sla text,
  criterios text, regras text, excecoes text, riscos text, controles text, sistemas text, indicadores text, automacao text,
  processo_ref uuid references ph_processos(id) on delete set null,
  unique (id, versao_id),
  -- a raia é a responsável: não existe atividade fora de raia, nem em raia de outra versão
  foreign key (raia_id, versao_id) references ph_raias (id, versao_id) deferrable initially deferred
);
create table if not exists ph_conexoes (
  id uuid primary key, versao_id uuid not null references ph_versoes(id) on delete cascade,
  origem uuid not null, destino uuid not null, origem_lado text not null default 'd', destino_lado text not null default 'e',
  condicao text, check (origem <> destino),
  foreign key (origem, versao_id)  references ph_atividades (id, versao_id) on delete cascade,
  foreign key (destino, versao_id) references ph_atividades (id, versao_id) on delete cascade
);
create table if not exists ph_checklist (
  id uuid primary key default gen_random_uuid(),
  atividade_id uuid not null references ph_atividades(id) on delete cascade, ordem int not null, texto text not null
);
create table if not exists ph_documentos (
  id uuid primary key default gen_random_uuid(),
  versao_id uuid references ph_versoes(id) on delete cascade, atividade_id uuid references ph_atividades(id) on delete cascade,
  tipo text not null default 'documento' check (tipo in ('documento','template','politica','video','asana','sharepoint')),
  titulo text not null, url text not null check (url ~* '^https://'), ordem int not null default 0,
  check (num_nonnulls(versao_id, atividade_id) = 1)
);
create table if not exists ph_relacionados (
  processo_id uuid references ph_processos(id) on delete cascade, relacionado_id uuid references ph_processos(id) on delete cascade,
  primary key (processo_id, relacionado_id), check (processo_id <> relacionado_id)
);
create table if not exists ph_favoritos (
  user_id uuid not null default auth.uid(), processo_id uuid references ph_processos(id) on delete cascade, primary key (user_id, processo_id)
);
create table if not exists ph_auditoria (
  id bigint generated always as identity primary key, quando timestamptz not null default now(), usuario uuid,
  acao text not null, tabela text not null, registro uuid, detalhe text
);
create index if not exists ph_ativ_versao on ph_atividades (versao_id);
create index if not exists ph_raia_versao on ph_raias (versao_id);
create index if not exists ph_con_versao  on ph_conexoes (versao_id);
create index if not exists ph_chk_ativ    on ph_checklist (atividade_id);
create index if not exists ph_doc_ativ    on ph_documentos (atividade_id);
create index if not exists ph_doc_versao  on ph_documentos (versao_id);
create index if not exists ph_ver_proc    on ph_versoes (processo_id);

-- ---------- Datas e trilha de auditoria ----------
create or replace function ph_tocar() returns trigger language plpgsql as $$ begin new.atualizado_em = clock_timestamp(); return new; end $$;
create or replace function ph_registrar() returns trigger language plpgsql security definer set search_path = public as $$
declare n jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end; antes text := case when tg_op = 'UPDATE' then to_jsonb(old)->>'status' end; d text := coalesce(n->>'codigo' || ' ' || (n->>'nome'), n->>'nome', 'versão ' || (n->>'numero'));
begin
  if antes <> n->>'status' then d := d || ': ' || antes || ' → ' || (n->>'status'); end if;
  insert into ph_auditoria (usuario, acao, tabela, registro, detalhe) values (auth.uid(), lower(tg_op), tg_table_name, (n->>'id')::uuid, d);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['ph_processos','ph_versoes'] loop
    execute format('drop trigger if exists tocar on %I; create trigger tocar before update on %I for each row execute function ph_tocar()', t, t);
  end loop;
  foreach t in array array['ph_areas','ph_macroprocessos','ph_processos','ph_versoes'] loop
    execute format('drop trigger if exists registrar on %I; create trigger registrar after insert or update or delete on %I for each row execute function ph_registrar()', t, t);
  end loop;
end $$;

-- ---------- Permissões ----------
create or replace function ph_publicado(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from ph_versoes v join ph_processos q on q.id = v.processo_id where q.id = p and v.status = 'publicado' and q.arquivado_em is null) $$;
create or replace function ph_versao_visivel(v uuid) returns boolean language sql stable security definer set search_path = public as $$
  select ph_papel() is not null and exists (select 1 from ph_versoes x where x.id = v and (ph_ve_tudo() or (x.status = 'publicado' and ph_publicado(x.processo_id)))) $$;
create or replace function ph_versao_editavel(v uuid) returns boolean language sql stable security definer set search_path = public as $$
  select ph_edita() and exists (select 1 from ph_versoes x where x.id = v and x.status not in ('publicado','arquivado')) $$;
create or replace function ph_versao_da(a uuid) returns uuid language sql stable security definer set search_path = public as $$ select versao_id from ph_atividades where id = a $$;

do $$ declare t text; p record; begin
  foreach t in array array['ph_areas','ph_macroprocessos','ph_processos','ph_versoes','ph_raias','ph_atividades','ph_conexoes','ph_checklist','ph_documentos','ph_relacionados','ph_favoritos','ph_auditoria'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop execute format('drop policy %I on %I', p.policyname, t); end loop;
  end loop;
  revoke insert, update, delete on ph_auditoria from authenticated;
  foreach t in array array['ph_areas','ph_macroprocessos'] loop
    execute format('create policy ler on %I for select to authenticated using ((select ph_papel()) is not null)', t);
    execute format('create policy criar on %I for insert to authenticated with check (ph_edita())', t);
    execute format('create policy mudar on %I for update to authenticated using (ph_edita()) with check (ph_edita())', t);
  end loop;
  foreach t in array array['ph_raias','ph_atividades','ph_conexoes'] loop
    execute format('create policy ler on %I for select to authenticated using (ph_versao_visivel(versao_id))', t);
    execute format('create policy gravar on %I for all to authenticated using (ph_versao_editavel(versao_id)) with check (ph_versao_editavel(versao_id))', t);
  end loop;
end $$;
create policy ler on ph_processos for select to authenticated using ((select ph_ve_tudo()) or ((select ph_papel()) is not null and ph_publicado(id)));
create policy criar on ph_processos for insert to authenticated with check (ph_edita());
create policy mudar on ph_processos for update to authenticated using (ph_edita()) with check (ph_edita());
create policy ler on ph_versoes for select to authenticated using ((select ph_ve_tudo()) or (status = 'publicado' and (select ph_papel()) is not null and ph_publicado(processo_id)));
-- Criar versão e publicar só pelas funções abaixo; aqui, só editar a que está aberta
create policy mudar on ph_versoes for update to authenticated using (ph_edita() and status not in ('publicado','arquivado')) with check (ph_edita() and status not in ('publicado','arquivado'));
create policy ler on ph_checklist for select to authenticated using (ph_versao_visivel(ph_versao_da(atividade_id)));
create policy gravar on ph_checklist for all to authenticated using (ph_versao_editavel(ph_versao_da(atividade_id))) with check (ph_versao_editavel(ph_versao_da(atividade_id)));
create policy ler on ph_documentos for select to authenticated using (ph_versao_visivel(coalesce(versao_id, ph_versao_da(atividade_id))));
create policy gravar on ph_documentos for all to authenticated using (ph_versao_editavel(coalesce(versao_id, ph_versao_da(atividade_id)))) with check (ph_versao_editavel(coalesce(versao_id, ph_versao_da(atividade_id))));
create policy ler on ph_relacionados for select to authenticated using ((select ph_ve_tudo()) or ((select ph_papel()) is not null and ph_publicado(processo_id) and ph_publicado(relacionado_id)));
create policy gravar on ph_relacionados for all to authenticated using (ph_edita()) with check (ph_edita());
create policy meus on ph_favoritos for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy ler on ph_auditoria for select to authenticated using (ph_ve_tudo());

-- ---------- Operações ----------
-- Nome de quem responde, sem abrir a tabela equipe para todo mundo
create or replace function ph_pessoas() returns table (id uuid, nome text, ativo boolean) language sql stable security definer set search_path = public as $$
  select e.id, e.nome, e.ativo from equipe e where ph_ve_tudo() or exists (select 1 from ph_processos p where p.responsavel_id = e.id and ph_papel() is not null and ph_publicado(p.id)) $$;

create or replace function ph_criar_processo(p_nome text, p_area uuid, p_macro uuid, p_pai uuid, p_nivel text, p_responsavel uuid, p_criticidade text)
returns uuid language plpgsql security definer set search_path = public as $$
declare s text; n int; novo uuid;
begin
  if not ph_edita() then raise exception 'Seu perfil não cria processos.'; end if;
  select sigla into s from ph_areas where id = p_area for update;   -- trava a área: dois cadastros juntos não repetem código
  if s is null then raise exception 'Escolha a área.'; end if;
  select coalesce(max(split_part(codigo,'-',2)::int),0) + 1 into n from ph_processos where split_part(codigo,'-',1) = s;
  insert into ph_processos (codigo, nome, area_id, macroprocesso_id, pai_id, nivel, responsavel_id, criticidade)
  values (s || '-' || lpad(n::text, 3, '0'), trim(p_nome), p_area, p_macro, p_pai, p_nivel, p_responsavel, p_criticidade) returning id into novo;
  insert into ph_versoes (processo_id, numero) values (novo, 1);
  return novo;
end $$;

-- Copia textos, raias, atividades, conexões, checklist e documentos. Os ids novos derivam dos antigos.
create or replace function ph_copiar_versao(p_de uuid, p_para uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not ph_versao_editavel(p_para) then raise exception 'Esta versão não pode ser alterada.'; end if;
  update ph_versoes n set descricao = o.descricao, objetivo = o.objetivo, gatilho = o.gatilho, entradas = o.entradas, saidas = o.saidas,
    clientes = o.clientes, frequencia = o.frequencia, sla = o.sla, sistemas = o.sistemas, orientacao = o.orientacao
    from ph_versoes o where o.id = p_de and n.id = p_para;
  insert into ph_raias (id, versao_id, nome, tipo, ordem, tamanho)
    select md5(id::text || p_para)::uuid, p_para, nome, tipo, ordem, tamanho from ph_raias where versao_id = p_de;
  insert into ph_atividades (id, versao_id, chave, raia_id, tipo, nome, codigo, x, y, largura, altura, execucao, descricao, cargo, aprovador, instrucoes,
      entradas, saidas, sla, criterios, regras, excecoes, riscos, controles, sistemas, indicadores, automacao, processo_ref)
    select md5(id::text || p_para)::uuid, p_para, chave, md5(raia_id::text || p_para)::uuid, tipo, nome, codigo, x, y, largura, altura, execucao, descricao, cargo, aprovador, instrucoes,
      entradas, saidas, sla, criterios, regras, excecoes, riscos, controles, sistemas, indicadores, automacao, processo_ref
    from ph_atividades where versao_id = p_de;
  insert into ph_conexoes (id, versao_id, origem, destino, origem_lado, destino_lado, condicao)
    select md5(id::text || p_para)::uuid, p_para, md5(origem::text || p_para)::uuid, md5(destino::text || p_para)::uuid, origem_lado, destino_lado, condicao from ph_conexoes where versao_id = p_de;
  insert into ph_checklist (atividade_id, ordem, texto)
    select md5(c.atividade_id::text || p_para)::uuid, c.ordem, c.texto from ph_checklist c join ph_atividades a on a.id = c.atividade_id where a.versao_id = p_de;
  insert into ph_documentos (versao_id, atividade_id, tipo, titulo, url, ordem)
    select case when d.versao_id is null then null else p_para end, case when d.atividade_id is null then null else md5(d.atividade_id::text || p_para)::uuid end, d.tipo, d.titulo, d.url, d.ordem
    from ph_documentos d left join ph_atividades a on a.id = d.atividade_id where d.versao_id = p_de or a.versao_id = p_de;
end $$;

-- Editar um processo publicado abre uma versão nova; a publicada continua valendo
create or replace function ph_nova_versao(p_processo uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare atual uuid; nova uuid;
begin
  if not ph_edita() then raise exception 'Seu perfil não edita processos.'; end if;
  perform 1 from ph_processos where id = p_processo for update;
  select id into nova from ph_versoes where processo_id = p_processo and status not in ('publicado','arquivado');
  if nova is not null then return nova; end if;
  select id into atual from ph_versoes where processo_id = p_processo order by (status = 'publicado') desc, numero desc limit 1;
  insert into ph_versoes (processo_id, numero) select p_processo, coalesce(max(numero),0) + 1 from ph_versoes where processo_id = p_processo returning id into nova;
  if atual is not null then perform ph_copiar_versao(atual, nova); end if;
  return nova;
end $$;

create or replace function ph_duplicar(p_processo uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare p ph_processos; novo uuid; de uuid; para uuid;
begin
  select * into p from ph_processos where id = p_processo;
  novo := ph_criar_processo(p.nome || ' (cópia)', p.area_id, p.macroprocesso_id, p.pai_id, p.nivel, p.responsavel_id, p.criticidade);
  update ph_processos set automacao = p.automacao, tags = p.tags, demonstrativo = p.demonstrativo where id = novo;
  select id into de from ph_versoes where processo_id = p_processo order by numero desc limit 1;
  select id into para from ph_versoes where processo_id = novo;
  perform ph_copiar_versao(de, para);
  return novo;
end $$;

create or replace function ph_publicar(p_versao uuid, p_resumo text) returns void language plpgsql security definer set search_path = public as $$
declare v ph_versoes;
begin
  if not ph_aprova() then raise exception 'Só sócios e administradores publicam.'; end if;
  select * into v from ph_versoes where id = p_versao for update;
  if v.id is null or v.status <> 'aprovacao' then raise exception 'A versão precisa estar aguardando aprovação.'; end if;
  if not exists (select 1 from ph_atividades where versao_id = p_versao and tipo = 'inicio') or not exists (select 1 from ph_atividades where versao_id = p_versao and tipo = 'fim') then
    raise exception 'O fluxo precisa de um início e de um fim.'; end if;
  update ph_versoes set status = 'arquivado' where processo_id = v.processo_id and status = 'publicado';
  update ph_versoes set status = 'publicado', resumo = nullif(trim(p_resumo),''), aprovado_por = auth.uid(), aprovado_em = now() where id = p_versao;
  -- Sem data de revisão, ou com ela vencida: sugere 6 meses (dá para mudar na tela)
  update ph_processos set proxima_revisao = (current_date + interval '6 months')::date where id = v.processo_id and coalesce(proxima_revisao, current_date) <= current_date;
end $$;

create or replace function ph_devolver(p_versao uuid, p_motivo text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not ph_aprova() then raise exception 'Só sócios e administradores devolvem.'; end if;
  if coalesce(trim(p_motivo),'') = '' then raise exception 'Escreva o que precisa mudar.'; end if;
  update ph_versoes set status = 'revisao', devolucao = trim(p_motivo) where id = p_versao and status = 'aprovacao';
  if not found then raise exception 'A versão não está aguardando aprovação.'; end if;
end $$;

-- Grava o desenho inteiro de uma vez: ou salva tudo, ou nada. p_lido evita que duas pessoas se sobrescrevam.
create or replace function ph_salvar_fluxo(p_versao uuid, p_lido timestamptz, p_orientacao text, p_raias jsonb, p_atividades jsonb, p_conexoes jsonb)
returns timestamptz language plpgsql security invoker set search_path = public as $$
declare agora timestamptz;
begin
  if not ph_versao_editavel(p_versao) then raise exception 'Esta versão não pode ser alterada.'; end if;
  update ph_versoes set orientacao = p_orientacao where id = p_versao and atualizado_em = p_lido returning atualizado_em into agora;
  if agora is null then raise exception 'CONFLITO: outra pessoa alterou este fluxo. Recarregue a página para ver a versão atual.'; end if;
  delete from ph_conexoes where versao_id = p_versao;
  delete from ph_atividades where versao_id = p_versao;   -- leva junto checklist e documentos da atividade
  delete from ph_raias where versao_id = p_versao;
  insert into ph_raias (id, versao_id, nome, tipo, ordem, tamanho)
    select r.id, p_versao, r.nome, r.tipo, r.ordem, r.tamanho from jsonb_populate_recordset(null::ph_raias, p_raias) r;
  insert into ph_atividades (id, versao_id, chave, raia_id, tipo, nome, codigo, x, y, largura, altura, execucao, descricao, cargo, aprovador, instrucoes,
      entradas, saidas, sla, criterios, regras, excecoes, riscos, controles, sistemas, indicadores, automacao, processo_ref)
    select a.id, p_versao, coalesce(a.chave, gen_random_uuid()), a.raia_id, a.tipo, coalesce(a.nome,''), a.codigo, a.x, a.y, a.largura, a.altura, coalesce(a.execucao,'manual'), a.descricao, a.cargo, a.aprovador, a.instrucoes,
      a.entradas, a.saidas, a.sla, a.criterios, a.regras, a.excecoes, a.riscos, a.controles, a.sistemas, a.indicadores, a.automacao, a.processo_ref
    from jsonb_populate_recordset(null::ph_atividades, p_atividades) a;
  insert into ph_conexoes (id, versao_id, origem, destino, origem_lado, destino_lado, condicao)
    select c.id, p_versao, c.origem, c.destino, c.origem_lado, c.destino_lado, c.condicao from jsonb_populate_recordset(null::ph_conexoes, p_conexoes) c;
  insert into ph_checklist (atividade_id, ordem, texto)
    select (a->>'id')::uuid, i.n, i.t from jsonb_array_elements(p_atividades) a, jsonb_array_elements_text(coalesce(a->'checklist','[]')) with ordinality i(t, n);
  insert into ph_documentos (atividade_id, tipo, titulo, url, ordem)
    select (a->>'id')::uuid, i.d->>'tipo', i.d->>'titulo', i.d->>'url', i.n from jsonb_array_elements(p_atividades) a, jsonb_array_elements(coalesce(a->'documentos','[]')) with ordinality i(d, n);
  return agora;
end $$;

-- Busca em processos, atividades e documentos. Usa a versão publicada; sem ela, a aberta (para quem pode ver).
create or replace function ph_buscar(q text) returns table (tipo text, processo_id uuid, atividade_id uuid, codigo text, titulo text, detalhe text)
language sql stable security invoker set search_path = public as $$
  with termo as (select '%' || replace(replace(replace(ph_norm(trim(q)),'\','\\'),'%','\%'),'_','\_') || '%' as t where length(trim(q)) >= 2),
  vig as (select distinct on (v.processo_id) v.* from ph_versoes v join ph_processos p on p.id = v.processo_id where p.arquivado_em is null and v.status <> 'arquivado' order by v.processo_id, (v.status = 'publicado') desc)
  (select 'processo', p.id, null::uuid, p.codigo, p.nome, a.nome from termo, ph_processos p join vig on vig.processo_id = p.id join ph_areas a on a.id = p.area_id
     left join ph_macroprocessos m on m.id = p.macroprocesso_id
     left join ph_pessoas() e on e.id = p.responsavel_id
     where ph_norm(concat_ws(' ', p.codigo, p.nome, a.nome, m.nome, e.nome, array_to_string(p.tags,' '), vig.descricao, vig.objetivo)) like t order by p.nome limit 15)
  union all
  (select 'atividade', p.id, x.id, p.codigo, x.nome, p.nome || ' · ' || r.nome from termo, ph_atividades x join vig on vig.id = x.versao_id join ph_processos p on p.id = vig.processo_id join ph_raias r on r.id = x.raia_id
     where x.tipo <> 'anotacao' and ph_norm(concat_ws(' ', x.nome, x.descricao, x.instrucoes, x.regras, x.cargo)) like t order by x.nome limit 15)
  union all
  (select 'documento', p.id, d.atividade_id, p.codigo, d.titulo, p.nome from termo, ph_documentos d left join ph_atividades x on x.id = d.atividade_id join vig on vig.id = coalesce(d.versao_id, x.versao_id) join ph_processos p on p.id = vig.processo_id
     where ph_norm(d.titulo) like t order by d.titulo limit 10) $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as nome from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'ph\_%' loop
    execute format('revoke all on function %s from public, anon', f.nome); execute format('grant execute on function %s to authenticated, service_role', f.nome);
  end loop;
end $$;

-- ---------- Estrutura inicial (editável em Processos → Estrutura) ----------
insert into ph_areas (nome, sigla, ordem) values
 ('Societário','SOC',1),('Contratos','CTR',2),('Contencioso','CON',3),('Comercial','COM',4),('Financeiro','FIN',5),('Pessoas','PES',6),
 ('Projetos e Processos','GPP',7),('Tecnologia e Inteligência Artificial','TEC',8),('Administrativo','ADM',9),('Governança e Compliance','GOV',10)
on conflict do nothing;
insert into ph_macroprocessos (tipo, ordem, nome) values
 ('estrategico',1,'Planejamento estratégico'),('estrategico',2,'Governança corporativa'),('estrategico',3,'Gestão de performance'),('estrategico',4,'Gestão de riscos'),('estrategico',5,'Gestão da inovação'),
 ('finalistico',1,'Prospecção e qualificação'),('finalistico',2,'Proposta e contratação'),('finalistico',3,'Onboarding do cliente'),('finalistico',4,'Recebimento e distribuição de demandas'),
 ('finalistico',5,'Execução dos serviços jurídicos'),('finalistico',6,'Revisão e controle de qualidade'),('finalistico',7,'Entrega ao cliente'),('finalistico',8,'Relacionamento e retenção'),
 ('suporte',1,'Financeiro'),('suporte',2,'Pessoas'),('suporte',3,'Tecnologia'),('suporte',4,'Projetos e Processos'),('suporte',5,'Administrativo'),('suporte',6,'Compliance')
on conflict do nothing;

-- ---------- Processo de exemplo (marcado como exemplo; não entra nas contagens) ----------
do $$ begin
if exists (select 1 from ph_processos where demonstrativo) or exists (select 1 from ph_processos where codigo = 'GPP-001') then return; end if;
insert into ph_processos (id, codigo, nome, area_id, macroprocesso_id, criticidade, tags, demonstrativo) values
 ('190b37af-5e3a-53b2-a18a-49855f8c1be7', 'GPP-001', 'Recebimento e execução de demandas jurídicas', (select id from ph_areas where sigla = 'GPP'), (select id from ph_macroprocessos where nome = 'Recebimento e distribuição de demandas'), 'alta', '{exemplo}', true);
insert into ph_versoes (id, processo_id, numero, status, objetivo, descricao, gatilho, entradas, saidas, clientes, frequencia, sistemas) values
 ('3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '190b37af-5e3a-53b2-a18a-49855f8c1be7', 1, 'rascunho', 'Garantir que todo pedido de cliente seja registrado, feito, revisado e entregue no prazo.', 'Exemplo sujeito à validação da WSA.', 'O cliente envia um pedido.', 'Pedido e documentos do cliente', 'Trabalho entregue, horas lançadas e projeto concluído', 'Cliente; time jurídico', 'A cada pedido', '{Asana,Outlook,SharePoint}');
insert into ph_raias (id, versao_id, nome, tipo, ordem, tamanho) values
 ('0037e12d-db6c-5515-b933-290b1e537830', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'Cliente', 'participante', 1, 150),
 ('de5552eb-e031-5f70-9360-8bfa9817698c', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'Projetos e Processos', 'area', 2, 160),
 ('cac4e1db-7a7a-542c-8697-07e835b92904', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'Coordenação jurídica', 'cargo', 3, 250),
 ('3334855c-bcc3-5028-a8c9-31c18d431222', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'Advogado responsável', 'cargo', 4, 160),
 ('158bbfeb-959c-52d0-ad45-395aebdb3c90', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'Revisor jurídico', 'cargo', 5, 160);
insert into ph_atividades (id, versao_id, raia_id, tipo, x, y, largura, altura, nome, descricao, cargo, instrucoes, entradas, saidas, sla, criterios, regras, riscos, controles, sistemas, indicadores, automacao) values
 ('86037d3b-1df3-5ab8-bfc7-937bd87c3f48', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '0037e12d-db6c-5515-b933-290b1e537830', 'inicio', 132, 42, 36, 36, 'Cliente envia a demanda', null, null, null, null, null, null, null, null, null, null, null, null, null),
 ('74fb667d-08a3-5097-adc3-adbaf9b913d7', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'de5552eb-e031-5f70-9360-8bfa9817698c', 'atividade', 75, 50, 150, 60, 'Recebimento da demanda', 'Confirma que a mensagem do cliente chegou e quem pediu.', 'Projetos e Processos', e'1. Leia o pedido inteiro, com os anexos.\n2. Confirme o recebimento ao cliente.\n3. Separe um pedido por demanda.', 'E-mail ou mensagem do cliente', 'Pedido confirmado', 'No mesmo dia útil', null, null, null, null, null, null, null),
 ('3af0da39-79ba-56c9-ab3c-0a4283009785', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'de5552eb-e031-5f70-9360-8bfa9817698c', 'atividade', 265, 50, 150, 60, 'Registro no Asana', null, 'Projetos e Processos', e'1. Crie o projeto pelo modelo.\n2. Preencha cliente, assunto e prazo pedido.\n3. Anexe os documentos.', null, null, null, 'Nome no padrão CLIENTE - Demanda', null, 'Demanda sem registro se perde', 'Conferência diária da caixa de entrada', 'Asana', null, 'Criar o projeto a partir de um formulário'),
 ('abafac68-dfe6-557d-acd8-0ce7461c5558', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'cac4e1db-7a7a-542c-8697-07e835b92904', 'atividade', 265, 95, 150, 60, 'Validação do escopo', null, 'Coordenação jurídica', 'Compare o pedido com o contrato do cliente e diga se está incluído.', null, null, null, null, 'Fora do escopo só segue com nova proposta aceita', null, null, 'Asana', null, null),
 ('d29f6dff-bd31-5842-a34c-28b5bdb26a13', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'cac4e1db-7a7a-542c-8697-07e835b92904', 'decisao', 494, 99, 52, 52, 'Está no escopo?', null, null, null, null, null, null, null, null, null, null, null, null, null),
 ('10f2d282-38de-5a32-b3d3-0803fc3b9870', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'de5552eb-e031-5f70-9360-8bfa9817698c', 'atividade', 445, 50, 150, 60, 'Aviso de demanda fora do escopo', null, 'Projetos e Processos', 'Avise o cliente e encaminhe para proposta.', null, null, null, null, null, null, null, null, null, null),
 ('7aa4fa24-0fdd-5e9a-860e-24a9ebf9c804', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '0037e12d-db6c-5515-b933-290b1e537830', 'fim', 502, 42, 36, 36, 'Encaminhada para proposta', null, null, null, null, null, null, null, null, null, null, null, null, null),
 ('82309b61-5e69-5509-9898-085ec49a2f75', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'cac4e1db-7a7a-542c-8697-07e835b92904', 'atividade', 595, 95, 150, 60, 'Análise de documentação', null, 'Coordenação jurídica', 'Confira se há tudo o que é preciso para começar.', null, null, null, null, null, null, null, null, null, null),
 ('3f23394f-9df7-529f-b636-fc9978915c5a', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'cac4e1db-7a7a-542c-8697-07e835b92904', 'decisao', 794, 99, 52, 52, 'Documentação completa?', null, null, null, null, null, null, null, null, null, null, null, null, null),
 ('77bd5695-aaf2-5bd8-a236-63f9aeba012c', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '0037e12d-db6c-5515-b933-290b1e537830', 'espera', 800, 40, 40, 40, 'Aguardar documentos do cliente', null, null, 'Peça o que falta em uma única mensagem e agende o acompanhamento.', null, null, null, null, null, null, null, null, null, null),
 ('1f0b9821-68a8-5f19-8e5f-6fe459ce85d5', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'cac4e1db-7a7a-542c-8697-07e835b92904', 'atividade', 895, 95, 150, 60, 'Definição de prioridade', null, 'Coordenação jurídica', 'Defina o prazo com base no pedido do cliente e na agenda do time.', null, null, null, null, null, null, null, null, null, null),
 ('1fd48640-a135-5799-b5c9-887b3f61f13d', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'cac4e1db-7a7a-542c-8697-07e835b92904', 'decisao', 1094, 99, 52, 52, 'É urgente?', null, null, null, null, null, null, null, null, null, null, null, null, null),
 ('c54fe995-c412-58cb-85a7-8d4e429a0460', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'de5552eb-e031-5f70-9360-8bfa9817698c', 'atividade', 1045, 50, 150, 60, 'Reorganizar a agenda', null, 'Projetos e Processos', 'Abra espaço na agenda e avise quem teve prazo alterado.', null, null, null, null, null, null, null, null, null, null),
 ('ed5a775f-d2b0-5e8a-858b-35c830415783', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'cac4e1db-7a7a-542c-8697-07e835b92904', 'atividade', 1225, 95, 150, 60, 'Distribuição ao responsável', null, 'Coordenação jurídica', 'Escolha o responsável, explique o contexto e registre o prazo.', null, null, null, null, null, null, null, 'Asana', null, null),
 ('8aba7ab6-a418-58a2-bade-3195015b2466', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '3334855c-bcc3-5028-a8c9-31c18d431222', 'atividade', 1225, 50, 150, 60, 'Execução da demanda', null, 'Advogado', 'Elabore o trabalho e registre dúvidas na própria tarefa.', null, 'Documento pronto para revisão', null, 'Atende a tudo o que o cliente pediu', null, null, null, null, null, null),
 ('c4582f95-ff19-5c09-8b13-7ed4638be92b', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '158bbfeb-959c-52d0-ad45-395aebdb3c90', 'atividade', 1385, 50, 150, 60, 'Revisão jurídica', null, 'Revisor', 'Revise mérito, forma e aderência ao pedido.', null, null, null, null, null, 'Erro chega ao cliente', 'Segunda leitura por outra pessoa', null, null, null),
 ('9d654890-4310-5bdf-ac8a-b9e6e34ca2b1', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '158bbfeb-959c-52d0-ad45-395aebdb3c90', 'decisao', 1594, 54, 52, 52, 'Precisa corrigir?', null, null, null, null, null, null, null, null, null, null, null, null, null),
 ('28d3bc70-c062-5088-9ad2-99cf308fb375', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'cac4e1db-7a7a-542c-8697-07e835b92904', 'atividade', 1665, 95, 150, 60, 'Validação da entrega', null, 'Coordenação jurídica', 'Confirme que a entrega responde ao pedido.', null, null, null, null, null, null, null, null, null, null),
 ('ded12d00-4347-580a-b705-013a266d1d71', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '3334855c-bcc3-5028-a8c9-31c18d431222', 'atividade', 1835, 50, 150, 60, 'Envio ao cliente', null, 'Advogado', 'Envie com um resumo do que foi feito e dos próximos passos.', null, null, null, null, null, null, null, 'Outlook', null, null),
 ('e4bdbfe3-9ac0-512c-bba4-170dd0a80873', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '3334855c-bcc3-5028-a8c9-31c18d431222', 'atividade', 2035, 50, 150, 60, 'Registro de horas', null, 'Advogado', 'Lance as horas na tarefa no mesmo dia.', null, null, null, null, null, null, null, 'Asana', 'Tarefas concluídas sem hora', null),
 ('90eab46d-c9df-59e5-bf78-445e5dba0988', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'de5552eb-e031-5f70-9360-8bfa9817698c', 'atividade', 2035, 50, 150, 60, 'Encerramento da demanda', null, 'Projetos e Processos', 'Confira horas e documentos e conclua o projeto.', null, null, null, null, null, null, null, null, null, null),
 ('c02a5389-680c-5bc5-a59e-e305bf100cd0', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '0037e12d-db6c-5515-b933-290b1e537830', 'fim', 2092, 42, 36, 36, 'Demanda encerrada', null, null, null, null, null, null, null, null, null, null, null, null, null);
insert into ph_conexoes (id, versao_id, origem, destino, origem_lado, destino_lado, condicao) values
 ('ca1eceae-5aa2-5b10-8578-d2c7e888ddd3', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '86037d3b-1df3-5ab8-bfc7-937bd87c3f48', '74fb667d-08a3-5097-adc3-adbaf9b913d7', 'b', 'c', null),
 ('df208193-69e4-538b-b443-0c8463282284', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '74fb667d-08a3-5097-adc3-adbaf9b913d7', '3af0da39-79ba-56c9-ab3c-0a4283009785', 'd', 'e', null),
 ('76f9b2b4-4d37-5560-9521-a099e749bdde', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '3af0da39-79ba-56c9-ab3c-0a4283009785', 'abafac68-dfe6-557d-acd8-0ce7461c5558', 'b', 'c', null),
 ('58a31db6-a18e-5efc-aa72-a05dd0fa1e5b', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'abafac68-dfe6-557d-acd8-0ce7461c5558', 'd29f6dff-bd31-5842-a34c-28b5bdb26a13', 'd', 'e', null),
 ('4b360d1a-2b77-58d2-b38d-0a427aa972e0', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'd29f6dff-bd31-5842-a34c-28b5bdb26a13', '10f2d282-38de-5a32-b3d3-0803fc3b9870', 'c', 'b', 'Não'),
 ('cfdb890d-524d-5594-9a31-d2b71eb48732', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '10f2d282-38de-5a32-b3d3-0803fc3b9870', '7aa4fa24-0fdd-5e9a-860e-24a9ebf9c804', 'c', 'b', null),
 ('0b79f05d-52e7-519d-8444-c7b450e3c369', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'd29f6dff-bd31-5842-a34c-28b5bdb26a13', '82309b61-5e69-5509-9898-085ec49a2f75', 'd', 'e', 'Sim'),
 ('062cd4d0-5b59-503f-b8e9-2225e46f45aa', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '82309b61-5e69-5509-9898-085ec49a2f75', '3f23394f-9df7-529f-b636-fc9978915c5a', 'd', 'e', null),
 ('38bf911f-dca3-5371-b7d0-41c026a632cd', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '3f23394f-9df7-529f-b636-fc9978915c5a', '77bd5695-aaf2-5bd8-a236-63f9aeba012c', 'c', 'b', 'Não'),
 ('41077c3c-7eca-54e0-8941-c23e2b077ce8', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '77bd5695-aaf2-5bd8-a236-63f9aeba012c', '82309b61-5e69-5509-9898-085ec49a2f75', 'e', 'c', 'Documentos recebidos'),
 ('a42ab54c-59a6-52e0-8e7f-dc8fa632811c', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '3f23394f-9df7-529f-b636-fc9978915c5a', '1f0b9821-68a8-5f19-8e5f-6fe459ce85d5', 'd', 'e', 'Sim'),
 ('ad664b46-0f98-5119-a56d-c216bae9813b', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '1f0b9821-68a8-5f19-8e5f-6fe459ce85d5', '1fd48640-a135-5799-b5c9-887b3f61f13d', 'd', 'e', null),
 ('4c6941b7-1a9e-53fe-8a99-49e076e4e7d7', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '1fd48640-a135-5799-b5c9-887b3f61f13d', 'c54fe995-c412-58cb-85a7-8d4e429a0460', 'c', 'b', 'Sim'),
 ('a22876a2-3f03-58d0-be48-855a20a8c2d4', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'c54fe995-c412-58cb-85a7-8d4e429a0460', 'ed5a775f-d2b0-5e8a-858b-35c830415783', 'd', 'c', null),
 ('7b17fd20-4a94-5d37-9434-9c17e4de38d7', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '1fd48640-a135-5799-b5c9-887b3f61f13d', 'ed5a775f-d2b0-5e8a-858b-35c830415783', 'd', 'e', 'Não'),
 ('76ace00a-8d15-5e6c-88c2-f9d2153488b2', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'ed5a775f-d2b0-5e8a-858b-35c830415783', '8aba7ab6-a418-58a2-bade-3195015b2466', 'b', 'c', null),
 ('68798c33-0a95-584d-9952-2f6173faa0df', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '8aba7ab6-a418-58a2-bade-3195015b2466', 'c4582f95-ff19-5c09-8b13-7ed4638be92b', 'b', 'e', null),
 ('f3a06215-0658-5769-83c5-409c0f226516', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'c4582f95-ff19-5c09-8b13-7ed4638be92b', '9d654890-4310-5bdf-ac8a-b9e6e34ca2b1', 'd', 'e', null),
 ('add73959-00a9-547c-a352-4728e382364d', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '9d654890-4310-5bdf-ac8a-b9e6e34ca2b1', '8aba7ab6-a418-58a2-bade-3195015b2466', 'c', 'd', 'Sim'),
 ('21cbea0e-3596-575a-b339-0f0b559aa23b', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '9d654890-4310-5bdf-ac8a-b9e6e34ca2b1', '28d3bc70-c062-5088-9ad2-99cf308fb375', 'd', 'b', 'Não'),
 ('522c797a-229a-5454-bf8d-964a70c930c5', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '28d3bc70-c062-5088-9ad2-99cf308fb375', 'ded12d00-4347-580a-b705-013a266d1d71', 'd', 'c', null),
 ('c15070fc-e945-5a22-b84a-8b2f984e9549', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'ded12d00-4347-580a-b705-013a266d1d71', 'e4bdbfe3-9ac0-512c-bba4-170dd0a80873', 'd', 'e', null),
 ('173eef1b-768b-5c42-9c7b-8965c14d01ed', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', 'e4bdbfe3-9ac0-512c-bba4-170dd0a80873', '90eab46d-c9df-59e5-bf78-445e5dba0988', 'c', 'b', null),
 ('d985dd35-1e75-5fbe-be13-5942f7382ab7', '3b5b3c2a-900e-5a04-9c8f-8d0e2e389696', '90eab46d-c9df-59e5-bf78-445e5dba0988', 'c02a5389-680c-5bc5-a59e-e305bf100cd0', 'c', 'b', null);
insert into ph_checklist (atividade_id, ordem, texto) values
 ('74fb667d-08a3-5097-adc3-adbaf9b913d7', 1, 'O cliente recebeu a confirmação'),
 ('74fb667d-08a3-5097-adc3-adbaf9b913d7', 2, 'Os anexos abrem'),
 ('3af0da39-79ba-56c9-ab3c-0a4283009785', 1, 'Prazo preenchido'),
 ('3af0da39-79ba-56c9-ab3c-0a4283009785', 2, 'Documentos anexados'),
 ('82309b61-5e69-5509-9898-085ec49a2f75', 1, 'Documentos legíveis'),
 ('82309b61-5e69-5509-9898-085ec49a2f75', 2, 'Dados das partes completos'),
 ('c4582f95-ff19-5c09-8b13-7ed4638be92b', 1, 'Partes e valores conferidos'),
 ('c4582f95-ff19-5c09-8b13-7ed4638be92b', 2, 'Fundamentos conferidos'),
 ('90eab46d-c9df-59e5-bf78-445e5dba0988', 1, 'Horas lançadas'),
 ('90eab46d-c9df-59e5-bf78-445e5dba0988', 2, 'Versão final na pasta do cliente');
insert into ph_documentos (atividade_id, tipo, titulo, url) values
 ('74fb667d-08a3-5097-adc3-adbaf9b913d7', 'template', 'Modelo de confirmação de recebimento (exemplo)', 'https://exemplo.invalid/confirmacao'),
 ('3af0da39-79ba-56c9-ab3c-0a4283009785', 'asana', 'Modelo de projeto no Asana (exemplo)', 'https://exemplo.invalid/modelo'),
 ('8aba7ab6-a418-58a2-bade-3195015b2466', 'sharepoint', 'Pasta de modelos (exemplo)', 'https://exemplo.invalid/modelos');
end $$;

-- Confere já as ligações entre atividades e raias. O Supabase executa o arquivo de uma vez só e, no fim,
-- altera as tabelas novas; com conferência pendente, ele recusa.
set constraints all immediate;
