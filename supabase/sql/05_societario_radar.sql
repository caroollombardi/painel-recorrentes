-- =====================================================================
-- Painel WSA · Societário · Radar de projetos fora do time
-- Rodar no SQL Editor do Supabase depois do 04 (idempotente: pode rodar de novo).
--
-- societario_fora_radar → projetos ativos que parecem ser de Societário (tarefas com o time de
-- Societário ou documentos societários) mas não estão no time WSA - SOCIETÁRIO.
-- O sync apaga e regrava a lista inteira a cada leitura completa.
-- =====================================================================

create table if not exists societario_fora_radar (
  projeto_gid         text primary key,
  projeto_nome        text,
  url                 text,
  time_nome           text,
  responsavel         text,
  fora                boolean default true,
  tarefas_societario  int default 0,
  tarefas_atribuidas  int default 0,
  tarefas_documento   int default 0,
  documentos          text[],
  detectado_em        timestamptz
);

alter table societario_fora_radar enable row level security;
drop policy if exists "societario_fora_radar leitura" on societario_fora_radar;
create policy "societario_fora_radar leitura" on societario_fora_radar for select to authenticated using (true);
