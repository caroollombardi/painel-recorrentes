-- =====================================================================
-- Painel WSA · Cópia de segurança
-- O plano gratuito do Supabase não guarda cópia nenhuma. Toda madrugada o servidor do painel (api/copia.ts) usa estas
-- três funções para ler o banco inteiro: as tabelas, as linhas e a estrutura, com regras de acesso e funções.
-- Só o servidor pode chamá-las (service_role): quem entra no painel, nem o administrador, consegue.
-- Pode rodar de novo sem problema.
-- =====================================================================

-- Quais tabelas existem, com quantas linhas, e o que é preciso saber para devolver cada uma ao lugar
create or replace function copia_tabelas()
returns table (tabela text, linhas bigint, colunas text[], seriais text[], depende text[])
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare r record;
begin
  for r in select c.oid, c.relname::text as nome from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition order by c.relname loop
    tabela := r.nome;
    execute format('select count(*) from public.%I', r.nome) into linhas;
    -- Coluna calculada pelo banco fica de fora: ela se refaz sozinha
    select array_agg(a.attname::text order by a.attnum) into colunas from pg_attribute a where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '';
    select coalesce(array_agg(a.attname::text), '{}') into seriais from pg_attribute a where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
      and pg_get_serial_sequence(format('public.%I', r.nome), a.attname) is not null;
    select coalesce(array_agg(distinct p.relname::text), '{}') into depende from pg_constraint k join pg_class p on p.oid = k.confrelid
      where k.conrelid = r.oid and k.contype = 'f' and k.confrelid <> r.oid and p.relnamespace = 'public'::regnamespace;
    return next;
  end loop;
end $$;

-- As linhas de uma tabela, em partes e uma por linha de texto. Vai como texto para nenhum número perder casas no caminho
create or replace function copia_linhas(p_tabela text, p_de bigint default 0, p_quantas int default 1000)
returns text language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare alvo oid; ordem text; r text;
begin
  select c.oid into alvo from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname = p_tabela;
  if alvo is null then raise exception 'A tabela % não existe.', p_tabela; end if;
  select string_agg(format('%I', a.attname), ', ' order by k.ord) into ordem
    from pg_index i cross join lateral unnest(i.indkey) with ordinality k(attnum, ord) join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
    where i.indrelid = alvo and i.indisprimary;
  execute format('select coalesce(string_agg(to_jsonb(t)::text, E'',\n''), '''') from (select * from public.%I order by %s offset $1 limit $2) t', p_tabela, coalesce(ordem, 'ctid'))
    into r using greatest(p_de, 0), least(greatest(p_quantas, 1), 5000);
  return r;
end $$;

-- O necessário para refazer o banco vazio em um projeto novo do Supabase, na ordem em que precisa ser rodado
create or replace function copia_estrutura()
returns text language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  n constant oid := 'public'::regnamespace; s text := ''; x text; r record; v record; prontas oid[] := '{}'; antes int;
  -- O que veio com uma extensão volta com ela
  ext constant oid[] := array(select objid from pg_depend where deptype = 'e' and classid in ('pg_proc'::regclass, 'pg_type'::regclass, 'pg_class'::regclass));
begin
  s := E'set check_function_bodies = off;\nset search_path = public, extensions;\n\n-- Extensões\n';
  for r in select e.extname, ns.nspname from pg_extension e join pg_namespace ns on ns.oid = e.extnamespace where ns.nspname in ('public', 'extensions') and e.extname not in ('pg_net', 'pg_graphql', 'pg_cron') order by 1 loop
    s := s || format(E'create extension if not exists %I with schema %I;\n', r.extname, r.nspname);
  end loop;

  s := s || E'\n-- Tipos\n';
  for r in select t.oid, t.typname from pg_type t where t.typnamespace = n and t.typtype = 'e' and t.oid <> all (ext) order by t.typname loop
    select string_agg(quote_literal(enumlabel), ', ' order by enumsortorder) into x from pg_enum where enumtypid = r.oid;
    s := s || format(E'create type public.%I as enum (%s);\n', r.typname, x);
  end loop;

  s := s || E'\n-- Numeradores\n';
  for r in select c.relname, q.* from pg_class c join pg_sequence q on q.seqrelid = c.oid where c.relnamespace = n and not exists (select 1 from pg_depend d where d.objid = c.oid and d.classid = 'pg_class'::regclass and d.deptype = 'i') order by 1 loop
    s := s || format(E'create sequence public.%I as %s increment %s minvalue %s maxvalue %s start %s%s;\n', r.relname, format_type(r.seqtypid, null), r.seqincrement, r.seqmin, r.seqmax, r.seqstart, case when r.seqcycle then ' cycle' else '' end);
  end loop;

  s := s || E'\n-- Tabelas\n';
  for r in select c.oid, c.relname from pg_class c where c.relnamespace = n and c.relkind = 'r' and not c.relispartition and c.oid <> all (ext) order by c.oid loop
    select string_agg(format('  %I %s%s%s%s', a.attname, format_type(a.atttypid, a.atttypmod),
        case when a.attcollation <> t.typcollation and a.attcollation <> 0 then format(' collate %s', a.attcollation::regcollation) else '' end,
        case when a.attgenerated = 's' then format(' generated always as (%s) stored', pg_get_expr(d.adbin, d.adrelid))
          when a.attidentity <> '' then format(' generated %s as identity', case a.attidentity when 'a' then 'always' else 'by default' end)
          when d.oid is not null and not exists (select 1 from pg_depend p join pg_proc f on f.oid = p.refobjid where p.classid = 'pg_attrdef'::regclass and p.objid = d.oid and p.refclassid = 'pg_proc'::regclass and f.pronamespace = n and f.oid <> all (ext))
            then format(' default %s', pg_get_expr(d.adbin, d.adrelid)) else '' end,
        case when a.attnotnull then ' not null' else '' end), E',\n' order by a.attnum)
      into x from pg_attribute a join pg_type t on t.oid = a.atttypid left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped;
    s := s || format(E'create table public.%I (\n%s\n);\n', r.relname, x);
  end loop;
  for r in select c.relname as seq, t.relname as tab, a.attname from pg_class c join pg_depend d on d.objid = c.oid and d.classid = 'pg_class'::regclass and d.deptype = 'a' join pg_class t on t.oid = d.refobjid join pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid where c.relkind = 'S' and c.relnamespace = n loop
    s := s || format(E'alter sequence public.%I owned by public.%I.%I;\n', r.seq, r.tab, r.attname);
  end loop;

  s := s || E'\n-- Funções\n';
  for r in select p.oid from pg_proc p where p.pronamespace = n and p.prokind in ('f', 'p') and p.oid <> all (ext) order by p.oid loop
    s := s || pg_get_functiondef(r.oid) || E';\n';
  end loop;
  for r in select c.relname, a.attname, pg_get_expr(d.adbin, d.adrelid) as e from pg_attrdef d join pg_class c on c.oid = d.adrelid join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
    where c.relnamespace = n and a.attgenerated = '' and exists (select 1 from pg_depend p join pg_proc f on f.oid = p.refobjid where p.classid = 'pg_attrdef'::regclass and p.objid = d.oid and p.refclassid = 'pg_proc'::regclass and f.pronamespace = n and f.oid <> all (ext)) loop
    s := s || format(E'alter table public.%I alter column %I set default %s;\n', r.relname, r.attname, r.e);
  end loop;

  s := s || E'\n-- Chaves, travas e índices\n';
  for r in select c.relname, k.conname, pg_get_constraintdef(k.oid) as d from pg_constraint k join pg_class c on c.oid = k.conrelid where c.relnamespace = n and c.relkind = 'r' and k.contype in ('p', 'u', 'c', 'x', 'f') order by position(k.contype::text in 'pucxf'), c.oid, k.conname loop
    s := s || format(E'alter table public.%I add constraint %I %s;\n', r.relname, r.conname, r.d);
  end loop;
  for r in select pg_get_indexdef(i.indexrelid) as d from pg_index i join pg_class c on c.oid = i.indrelid where c.relnamespace = n and c.relkind = 'r' and not exists (select 1 from pg_constraint k where k.conindid = i.indexrelid and k.contype in ('p', 'u', 'x')) order by i.indexrelid loop
    s := s || r.d || E';\n';
  end loop;

  s := s || E'\n-- Visões\n';
  loop -- uma visão só entra depois das que ela usa
    antes := cardinality(prontas);
    for v in select c.oid, c.relname, c.reloptions from pg_class c where c.relnamespace = n and c.relkind = 'v' and c.oid <> all (ext) and c.oid <> all (prontas)
      and not exists (select 1 from pg_rewrite w join pg_depend d on d.classid = 'pg_rewrite'::regclass and d.objid = w.oid and d.refclassid = 'pg_class'::regclass join pg_class u on u.oid = d.refobjid and u.relkind = 'v' and u.relnamespace = n
        where w.ev_class = c.oid and u.oid <> c.oid and u.oid <> all (prontas)) order by c.oid loop
      s := s || format(E'create view public.%I%s as\n%s\n', v.relname, coalesce(' with (' || array_to_string(v.reloptions, ', ') || ')', ''), pg_get_viewdef(v.oid));
      prontas := prontas || v.oid;
    end loop;
    exit when cardinality(prontas) = antes;
  end loop;

  s := s || E'\n-- Gatilhos\n';
  for r in select pg_get_triggerdef(t.oid) as d from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid where not t.tgisinternal and (c.relnamespace = n or p.pronamespace = n) order by t.oid loop
    s := s || r.d || E';\n';
  end loop;

  s := s || E'\n-- Quem pode ver e mudar cada coisa\n';
  for r in select relname, relforcerowsecurity as forca from pg_class where relnamespace = n and relkind = 'r' and relrowsecurity order by relname loop
    s := s || format(E'alter table public.%I enable row level security;\n', r.relname) || case when r.forca then format(E'alter table public.%I force row level security;\n', r.relname) else '' end;
  end loop;
  for r in select p.*, (select string_agg(case when q = 'public' then q::text else quote_ident(q) end, ', ') from unnest(p.roles) q) as papeis from pg_policies p where p.schemaname = 'public' or (p.schemaname = 'storage' and p.tablename = 'objects') order by p.schemaname, p.tablename, p.policyname loop
    s := s || format(E'create policy %I on %I.%I as %s for %s to %s%s%s;\n', r.policyname, r.schemaname, r.tablename, r.permissive, r.cmd, r.papeis, coalesce(' using (' || r.qual || ')', ''), coalesce(' with check (' || r.with_check || ')', ''));
  end loop;
  for r in select c.relname, c.relkind, c.relacl from pg_class c where c.relnamespace = n and c.relkind in ('r', 'v', 'S') and c.relacl is not null and c.oid <> all (ext) order by c.relkind, c.relname loop
    x := format('%s public.%I', case when r.relkind = 'S' then 'sequence' else 'table' end, r.relname);
    s := s || format(E'revoke all on %s from public, anon, authenticated, service_role;\n', x);
    for v in select pg_get_userbyid(a.grantee) as quem, string_agg(a.privilege_type, ', ' order by a.privilege_type) as o_que from aclexplode(r.relacl) a where pg_get_userbyid(a.grantee) in ('anon', 'authenticated', 'service_role') group by 1 order by 1 loop
      s := s || format(E'grant %s on %s to %I;\n', v.o_que, x, v.quem);
    end loop;
  end loop;
  for r in select c.relname, a.attname, a.attacl from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = n and a.attacl is not null and not a.attisdropped loop
    for v in select pg_get_userbyid(z.grantee) as quem, string_agg(format('%s (%I)', z.privilege_type, r.attname), ', ' order by z.privilege_type) as o_que from aclexplode(r.attacl) z where pg_get_userbyid(z.grantee) in ('anon', 'authenticated', 'service_role') group by 1 loop
      s := s || format(E'grant %s on public.%I to %I;\n', v.o_que, r.relname, v.quem);
    end loop;
  end loop;
  for r in select p.oid, p.proacl from pg_proc p where p.pronamespace = n and p.prokind in ('f', 'p') and p.proacl is not null and p.oid <> all (ext) order by p.oid loop
    s := s || format(E'revoke all on routine %s from public, anon, authenticated, service_role;\n', r.oid::regprocedure);
    for v in select case when a.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(a.grantee)) end as quem from aclexplode(r.proacl) a where a.grantee = 0 or pg_get_userbyid(a.grantee) in ('anon', 'authenticated', 'service_role') order by 1 loop
      s := s || format(E'grant execute on routine %s to %s;\n', r.oid::regprocedure, v.quem);
    end loop;
  end loop;

  for r in select c.relname, c.relkind, a.attname, d.description from pg_description d join pg_class c on c.oid = d.objoid and d.classoid = 'pg_class'::regclass left join pg_attribute a on a.attrelid = c.oid and a.attnum = d.objsubid and d.objsubid > 0
    where c.relnamespace = n and c.relkind in ('r', 'v') and c.oid <> all (ext) order by c.relname, d.objsubid loop
    s := s || case when r.attname is null then format(E'comment on %s public.%I is %L;\n', case r.relkind when 'v' then 'view' else 'table' end, r.relname, r.description) else format(E'comment on column public.%I.%I is %L;\n', r.relname, r.attname, r.description) end;
  end loop;

  s := s || E'\n-- Pastas de arquivos\n';
  for r in select b.id, b.name, b.public as aberta, b.file_size_limit, b.allowed_mime_types from storage.buckets b order by b.id loop
    s := s || format(E'insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values (%L, %L, %L, %L, %L) on conflict (id) do nothing;\n', r.id, r.name, r.aberta, r.file_size_limit, r.allowed_mime_types);
  end loop;
  for r in select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' order by 1 loop
    s := s || format(E'alter publication supabase_realtime add table public.%I;\n', r.tablename);
  end loop;
  return s || E'\nnotify pgrst, ''reload schema'';\n';
end $$;

do $$ declare f text; begin
  foreach f in array array['copia_tabelas()', 'copia_linhas(text, bigint, int)', 'copia_estrutura()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f); execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
notify pgrst, 'reload schema';

-- Confere: se aparecer a contagem, o banco está pronto para ser copiado
select count(*) || ' tabelas e ' || sum(linhas) || ' linhas prontas para a cópia de segurança' as resultado from copia_tabelas() where length((select copia_estrutura())) > 1000;
