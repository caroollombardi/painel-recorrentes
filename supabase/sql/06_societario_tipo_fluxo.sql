-- =====================================================================
-- Painel WSA · Societário · Fluxo completo × sem kickoff
-- Rodar no SQL Editor do Supabase depois do 05 (idempotente: pode rodar de novo).
--
-- Projeto com tarefa de kickoff (aberta ou concluída) = fluxo completo (cliente novo).
-- Projeto sem nenhuma tarefa de kickoff = demanda sem kickoff: os prazos contam da abertura.
-- =====================================================================

alter table societario_projetos add column if not exists kickoff_previsto boolean default false;
alter table societario_projetos add column if not exists kickoff_prazo    date;
alter table societario_projetos add column if not exists tipo_fluxo       text;

-- A view é recriada para incluir as colunas novas
drop view if exists vw_societario_projetos;
create view vw_societario_projetos
with (security_invoker = true) as
select
  p.*,
  case when kickoff_em is not null
       then dias_uteis_entre(aberto_em, kickoff_em) end                     as du_abertura_kickoff,
  case when kickoff_em is not null and cronograma_em is not null
       then dias_uteis_entre(kickoff_em, cronograma_em) end                 as du_kickoff_cronograma,
  case when kickoff_em is not null and primeira_entrega_em is not null
       then dias_uteis_entre(kickoff_em, primeira_entrega_em) end           as du_kickoff_primeira_entrega,
  case when primeira_entrega_em is not null
       then dias_uteis_entre(aberto_em, primeira_entrega_em) end            as du_abertura_primeira_entrega,
  case when kickoff_em is not null and encerrado_em is not null
       then encerrado_em - kickoff_em end                                   as dc_kickoff_encerramento,
  case when encerrado_em is not null
       then encerrado_em - aberto_em end                                    as dc_abertura_encerramento,
  case when not encerrado and ultima_movimentacao_em is not null
       then dias_uteis_entre(ultima_movimentacao_em, current_date) end      as du_sem_movimentacao,
  case when not encerrado and com_quem = 'cliente' and aguardando_desde is not null
       then dias_uteis_entre(aguardando_desde, current_date) end            as du_aguardando_cliente
from societario_projetos p
where p.no_fluxo;
