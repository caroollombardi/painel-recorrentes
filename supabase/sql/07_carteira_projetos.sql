-- =====================================================================
-- Painel WSA · Carteira de projetos (todos os clientes)
-- Rodar no SQL Editor do Supabase (idempotente: pode rodar de novo).
--
-- Tabelas alimentadas por /api/sync-carteira (Asana):
--   carteira_projetos  → uma linha por projeto de cliente em aberto
--   carteira_historico → uma linha por dia, para a evolução
-- Leitura: qualquer perfil do painel, menos quem só tem "indicadores".
-- Escrita: só a sincronização (chave de serviço).
-- =====================================================================

create table if not exists carteira_projetos (
  projeto_gid     text primary key,
  cliente         text not null,
  demanda         text not null,
  url             text,
  contrato        text,
  area            text,
  continuo        boolean not null default false,
  fora_portfolio  boolean not null default false,
  dono            text,
  dono_saiu       boolean not null default false,
  situacao        text not null,
  pendentes       int not null default 0,
  atrasadas       int not null default 0,
  atraso_desde    date,
  proxima         text,
  proxima_data    date,
  com_quem        text,
  com_quem_saiu   boolean not null default false,
  criado_em       date,
  sincronizado_em timestamptz not null default now()
);

create table if not exists carteira_historico (
  dia           date primary key,
  abertos       int not null,
  clientes      int not null,
  atrasados     int not null,
  sem_dono      int not null,
  parados       int not null,
  aguardando    int not null,
  atualizado_em timestamptz not null default now()
);

alter table carteira_projetos  enable row level security;
alter table carteira_historico enable row level security;

drop policy if exists "carteira_projetos leitura"  on carteira_projetos;
drop policy if exists "carteira_historico leitura" on carteira_historico;
create policy "carteira_projetos leitura" on carteira_projetos for select to authenticated
  using (exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role::text <> 'indicadores'));
create policy "carteira_historico leitura" on carteira_historico for select to authenticated
  using (exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role::text <> 'indicadores'));
