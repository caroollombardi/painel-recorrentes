-- Process Hub: busca que entende o jeito de perguntar
-- Antes, só achava a frase exata. Agora procura palavra por palavra, em qualquer ordem:
-- "como abrir um projeto", "horas estouraram", "gravar reunião".
-- Rodar inteiro no SQL Editor do Supabase. Pode rodar de novo. Não muda nenhum processo.

-- O texto sem acento, com e-mail e 1:1 escritos de um jeito só
create or replace function ph_limpo(t text) returns text language sql immutable set search_path = public as $$
  select replace(replace(replace(ph_norm(coalesce(t, '')), 'e-mail', 'email'), '1:1', '1a1'), 'kick-off', 'kickoff') $$;

-- A parte da palavra que não muda: gravar, gravou e gravação viram "grav"
create or replace function ph_raiz(t text) returns text language plpgsql immutable set search_path = public as $$
declare r text := t; m int := case when length(t) <= 5 then 3 else 4 end;
begin
  if length(t) <= 3 or t ~ '[0-9]' then return t; end if;
  r := regexp_replace(r, '(aturas?|encias?|entes?|aveis|avel|iveis|ivel|coes|cao|mentos?|aram|eram|iram|ad[ao]s?|id[ao]s?|ando|endo|indo|oes|aes|ou|ei|ar|er|ir|s|m)$', '');
  if length(r) >= m then r := regexp_replace(r, '[aeiou]+$', ''); end if;
  return case when length(r) >= m then r else left(t, m) end;
end $$;

create or replace function ph_buscar(q text) returns table (tipo text, processo_id uuid, atividade_id uuid, codigo text, titulo text, detalhe text)
language sql stable security invoker set search_path = public as $$
  with recursive
  vig as (select distinct on (v.processo_id) v.* from ph_versoes v join ph_processos p on p.id = v.processo_id where p.arquivado_em is null and not p.demonstrativo and v.status <> 'arquivado' order by v.processo_id, (v.status = 'publicado') desc),
  -- forte: o nome; medio: como fazer; fraco: o resto
  itens as (
    select 'processo'::text tipo, p.id pid, null::uuid aid, p.codigo cod, p.nome tit, a.nome det, ph_limpo(concat_ws(' ', p.codigo, p.nome)) forte,
      ph_limpo(concat_ws(' ', array_to_string(p.tags, ' '), vig.objetivo, vig.descricao, vig.gatilho)) medio,
      ph_limpo(concat_ws(' ', a.nome, m.nome, e.nome, vig.entradas, vig.saidas, vig.clientes, vig.frequencia, vig.sla, array_to_string(vig.sistemas, ' '))) fraco
    from ph_processos p join vig on vig.processo_id = p.id join ph_areas a on a.id = p.area_id left join ph_macroprocessos m on m.id = p.macroprocesso_id left join ph_pessoas() e on e.id = p.responsavel_id
    union all
    select 'atividade', p.id, x.id, p.codigo, x.nome, p.nome || ' · ' || r.nome, ph_limpo(x.nome),
      ph_limpo(concat_ws(' ', x.descricao, x.instrucoes, x.regras, x.excecoes, x.criterios)),
      ph_limpo(concat_ws(' ', p.nome, x.cargo, r.nome, x.entradas, x.saidas, x.sla, x.riscos, x.sistemas, x.indicadores, case when x.modelo is not null then 'modelo' end, x.modelo))
    from ph_atividades x join vig on vig.id = x.versao_id join ph_processos p on p.id = vig.processo_id join ph_raias r on r.id = x.raia_id where x.tipo not in ('anotacao', 'inicio', 'fim')
    union all
    select 'documento', p.id, d.atividade_id, p.codigo, d.titulo, p.nome, ph_limpo(d.titulo), '', ph_limpo(p.nome)
    from ph_documentos d left join ph_atividades x on x.id = d.atividade_id join vig on vig.id = coalesce(d.versao_id, x.versao_id) join ph_processos p on p.id = vig.processo_id
  ),
  tudo as materialized (select *, forte || ' ' || medio || ' ' || fraco as texto from itens),
  -- palavras que não ajudam a achar nada
  soltas as (
    select distinct w from regexp_split_to_table(regexp_replace(ph_limpo(q), 'notas? fisca(l|is)|\mnfs?-?e\M', 'faturamento', 'g'), '[^a-z0-9]+') w
    where w <> '' and length(trim(q)) >= 2 and w not in ('como','que','quem','qual','quais','quando','quanto','quantos','onde','porque','para','pra','pro','por','com','sem','de','da','do','das','dos','e','ou','o','a','os','as','um','uma','no','na','nos','nas','em','ao','aos','eu','meu','minha','se','ser','sao','eh','foi','fazer','faco','faz','feito','preciso','precisa','quero','devo','deve','tem','ter','isso','esse','essa','este','esta','me','seu','sua','ja','vai','vou','posso','pode','sobre','dar','dou','ver','ate','cada','muito','mais','nao','aqui','la','ser','onde')
  ),
  -- outras palavras para a mesma coisa
  parentes as (select w, case
      when r in ('fisc','bolet','fatur','cobr','cobranc','nfse') then 'cobranc|fatur' when r in ('estour','ultrapass','ultrap') or r like 'exced%' then 'limit|estour'
      when r in ('timesheet','apont') then 'hora' when r in ('err','erra') then 'engan' when r in ('grav','transcr') then 'grav|transcr|meetrox'
      when r = 'templat' then 'model' when r in ('zap','wpp','whats') then 'whatsapp' when r in ('chef','lider','coorden') then 'lider' when r in ('folg','feri') then 'feri|folg'
      when r in ('retorn','respost','respond') then 'retorn|respost|respond|follow' when r in ('ide','sugest','melhor') then 'ide|sugest|melhor' when r in ('onlin','video','chamad') then 'teams|reuni' end as outras
    from (select w, ph_raiz(w) r from soltas) x),
  -- quem digita errado no fim da palavra ainda acha: feedbak, feedba, feedb
  tenta as (
    select w, ph_raiz(w) as r from soltas
    union all
    select t.w, left(t.r, length(t.r) - 1) from tenta t join parentes using (w) where outras is null and length(t.r) > 4 and not exists (select 1 from tudo where texto ~ ('\m' || t.r))
  ),
  raizes as (select distinct on (w) w, r from tenta order by w, length(r)),
  palavras as (select w, case when length(w) <= 3 then '\m' || w || 's?\M' else '\m' || r end as propria, '\m(' || coalesce(outras, 'xxxx') || ')' as parente from raizes join parentes using (w)),
  pontos as (
    select t.*, c.* from tudo t cross join lateral (
      select count(*) filter (where t.texto ~ propria or t.texto ~ parente) achou,
        coalesce(sum(case when t.forte ~ propria then 5 when t.medio ~ propria or t.forte ~ parente then 2 when t.fraco ~ propria or t.texto ~ parente then 1 else 0 end), 0) nota
      from palavras) c where exists (select 1 from palavras)
  ),
  melhor as (select max(achou) achou, (select count(*) from palavras) total from pontos),
  -- quem tem todas as palavras; se ninguém tem, só os poucos que chegaram mais perto
  bons as (
    select p.*, m.total, m.achou < m.total as parcial, max(nota) over () as topo, row_number() over (partition by p.tipo order by nota desc, length(tit), tit) lugar
    from pontos p, melhor m where p.achou > 0 and p.achou = m.achou and m.achou * 2 >= m.total
  )
  select tipo, pid, aid, cod, tit, det from bons
  where nota >= case when total = 1 then 0.4 else 0.41 end * topo and lugar <= case when parcial then 3 when tipo = 'atividade' then 10 else 5 end
  order by array_position(array['processo','atividade','documento'], tipo), lugar $$;

do $$ declare f text; begin
  foreach f in array array['ph_limpo(text)','ph_raiz(text)','ph_buscar(text)'] loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

select 'busca nova ligada' as resultado, (select count(*) from ph_buscar('como abrir um projeto')) as achados_no_teste;
