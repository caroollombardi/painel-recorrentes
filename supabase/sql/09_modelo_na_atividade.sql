-- Process Hub: campo "Modelo para copiar" nas atividades (texto pronto de e-mail, convite, etc.)
-- Rodar no SQL Editor do Supabase. Pode rodar de novo.
alter table ph_atividades add column if not exists modelo text;

create or replace function ph_copiar_versao(p_de uuid, p_para uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not ph_versao_editavel(p_para) then raise exception 'Esta versão não pode ser alterada.'; end if;
  update ph_versoes n set descricao = o.descricao, objetivo = o.objetivo, gatilho = o.gatilho, entradas = o.entradas, saidas = o.saidas,
    clientes = o.clientes, frequencia = o.frequencia, sla = o.sla, sistemas = o.sistemas, orientacao = o.orientacao
    from ph_versoes o where o.id = p_de and n.id = p_para;
  insert into ph_raias (id, versao_id, nome, tipo, ordem, tamanho)
    select md5(id::text || p_para)::uuid, p_para, nome, tipo, ordem, tamanho from ph_raias where versao_id = p_de;
  insert into ph_atividades (id, versao_id, chave, raia_id, tipo, nome, codigo, x, y, largura, altura, execucao, descricao, cargo, aprovador, instrucoes, modelo,
      entradas, saidas, sla, criterios, regras, excecoes, riscos, controles, sistemas, indicadores, automacao, processo_ref)
    select md5(id::text || p_para)::uuid, p_para, chave, md5(raia_id::text || p_para)::uuid, tipo, nome, codigo, x, y, largura, altura, execucao, descricao, cargo, aprovador, instrucoes, modelo,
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
  insert into ph_atividades (id, versao_id, chave, raia_id, tipo, nome, codigo, x, y, largura, altura, execucao, descricao, cargo, aprovador, instrucoes, modelo,
      entradas, saidas, sla, criterios, regras, excecoes, riscos, controles, sistemas, indicadores, automacao, processo_ref)
    select a.id, p_versao, coalesce(a.chave, gen_random_uuid()), a.raia_id, a.tipo, coalesce(a.nome,''), a.codigo, a.x, a.y, a.largura, a.altura, coalesce(a.execucao,'manual'), a.descricao, a.cargo, a.aprovador, a.instrucoes, a.modelo,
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
