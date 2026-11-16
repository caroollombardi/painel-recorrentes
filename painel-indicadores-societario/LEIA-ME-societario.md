# Indicadores de Societário · como subir

1. **Supabase** → SQL Editor → cole e rode `supabase/sql/03_indicadores_societario.sql`.
2. **GitHub** (repo painel-recorrentes) → "Add file" → "Upload files" → arraste as pastas `api`, `src`, `supabase` e o arquivo `vercel.json` deste pacote. Commit. A Vercel publica sozinha.
3. No painel, abra **Indicadores por área → aba Societário** e clique em **Atualizar do Asana**.

## Quais projetos entram
- Projetos do time **WSA - SOCIETÁRIO** no Asana;
- Projetos com tarefa marcada com a tag **WSA - Societário**;
- Gids extras na variável da Vercel `ASANA_SOCIETARIO_PROJETOS` (separados por vírgula).
Ficam fora: projetos comerciais ("WSA - …"), backlog e mensais.
Só conta projeto que tem kickoff ou esqueleto registrado.

## Como os marcos são lidos (nome da tarefa)
Kickoff · Cronograma · Entrega · Esqueleto (validação/revisão) · Assinatura/Clicksign · Fechamento/Encerramento · FUP.
