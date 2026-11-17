-- =====================================================================
-- Painel WSA · Indicadores por área · Societário
-- Rodar no SQL Editor do Supabase (idempotente: pode rodar de novo).
-- Usa a função dias_uteis_entre(date, date), criada para Contratos.
--
-- Tabelas alimentadas por /api/sync-societario (Asana):
--   societario_projetos   → uma linha por projeto, com os marcos do fluxo
--   societario_documentos → uma linha por documento, com o esqueleto validado ou não
-- =====================================================================

create table if not exists societario_projetos (
  projeto_gid            text primary key,
  projeto_nome           text,
  url                    text,
  aberto_em              date,
  kickoff_em             date,
  cronograma_em          date,
  primeira_entrega_em    date,
  ultima_entrega_em      date,
  entregas               int  default 0,
  assinatura_em          date,
  encerrado_em           date,
  encerrado              boolean default false,
  pausado                boolean default false,
  ultima_movimentacao_em date,
  fups                   int  default 0,
  ultimo_fup_em          date,
  tarefas                int  default 0,
  no_fluxo               boolean default true,
  sincronizado_em        timestamptz
);

alter table societario_projetos add column if not exists no_fluxo boolean default true;

-- Com quem está a bola (cliente / WSA)
alter table societario_projetos add column if not exists com_quem            text;
alter table societario_projetos add column if not exists origem_com_quem     text;
alter table societario_projetos add column if not exists aguardando_desde    date;
alter table societario_projetos add column if not exists fups_na_espera      int default 0;
alter table societario_projetos add column if not exists dias_espera_cliente int default 0;

create table if not exists societario_documentos (
  id                     text primary key,      -- <projeto_gid>:<documento>
  projeto_gid            text not null,
  projeto_nome           text,
  documento              text not null,
  produzido_em           date,
  esqueleto_validado     boolean default false,
  esqueleto_validado_em  date,
  exigido                boolean default true,  -- produzido depois que o esqueleto virou regra
  url                    text,
  sincronizado_em        timestamptz
);

alter table societario_projetos   enable row level security;
alter table societario_documentos enable row level security;

drop policy if exists "societario_projetos leitura"   on societario_projetos;
drop policy if exists "societario_documentos leitura" on societario_documentos;
create policy "societario_projetos leitura"   on societario_projetos   for select to authenticated using (true);
create policy "societario_documentos leitura" on societario_documentos for select to authenticated using (true);

-- Uma linha por projeto, já com os intervalos calculados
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
  case when kickoff_em is not null and encerrado_em is not null
       then encerrado_em - kickoff_em end                                   as dc_kickoff_encerramento,
  case when not encerrado and ultima_movimentacao_em is not null
       then dias_uteis_entre(ultima_movimentacao_em, current_date) end      as du_sem_movimentacao,
  case when not encerrado and com_quem = 'cliente' and aguardando_desde is not null
       then dias_uteis_entre(aguardando_desde, current_date) end            as du_aguardando_cliente
from societario_projetos p
where p.no_fluxo;

-- Hora da última atualização de cada área (mostrada no painel)
create table if not exists indicadores_sincronizacao (
  area          text primary key,
  atualizado_em timestamptz,
  pendentes     int default 0
);
alter table indicadores_sincronizacao enable row level security;
drop policy if exists "indicadores_sincronizacao leitura" on indicadores_sincronizacao;
create policy "indicadores_sincronizacao leitura" on indicadores_sincronizacao for select to authenticated using (true);
