-- =====================================================================
-- Painel WSA · Societário · Tempo em aguardo do cliente
-- Rodar no SQL Editor do Supabase depois do 03 (idempotente: pode rodar de novo).
--
-- societario_esperas → uma linha por tarefa "Aguardando cliente" do Asana:
--   inicio = data de início da tarefa (quando a bola foi para o cliente)
--   fim    = data de conclusão (cliente respondeu); vazio = ainda esperando
-- =====================================================================

-- Versão do cálculo: faz o sync reler todos os projetos uma vez para preencher as esperas
alter table societario_projetos add column if not exists versao_calculo int default 0;

create table if not exists societario_esperas (
  id               text primary key,   -- gid da tarefa "Aguardando cliente"
  projeto_gid      text not null,
  projeto_nome     text,
  tarefa_gid       text,
  tarefa           text,
  inicio           date not null,
  fim              date,
  url              text,
  sincronizado_em  timestamptz
);

alter table societario_esperas enable row level security;
drop policy if exists "societario_esperas leitura" on societario_esperas;
create policy "societario_esperas leitura" on societario_esperas for select to authenticated using (true);

-- Dias úteis de cada espera (as abertas contam até hoje)
drop view if exists vw_societario_esperas;
create view vw_societario_esperas
with (security_invoker = true) as
select
  e.*,
  e.fim is null                                              as aberta,
  dias_uteis_entre(e.inicio, coalesce(e.fim, current_date))  as du_espera
from societario_esperas e;
