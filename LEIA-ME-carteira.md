# Carteira de projetos · como subir

1. **Supabase** → SQL Editor → cole e rode `supabase/sql/07_carteira_projetos.sql`.
2. **GitHub** (repo painel-recorrentes) → Add file → Upload files → arraste o **conteúdo** desta pasta (as pastas `api`, `src`, `supabase`, o `vercel.json` e este arquivo). Commit. A Vercel publica sozinha.
3. **Painel** → Configurações → Equipe: marque como inativo quem saiu do escritório. Não exclua. É daí que sai o "Sem dono".
4. **Painel** → Carteira de projetos → Atualizar. A primeira leitura pode levar até 1 minuto.

Depois disso, a leitura do Asana roda sozinha todo dia, por volta das 6h.

## O que entra
- Todos os projetos não concluídos dos clientes do portfólio CLIENTES do Asana.
- Projetos no padrão "CLIENTE - Demanda - Contrato" que ficaram fora do portfólio. A tela avisa quais são.
- Prospecção ("WSA - ..."), projetos internos e modelos ficam fora.

## Arquivos que já existiam e foram alterados
- `src/App.tsx`: rota /carteira.
- `src/components/layout/AppShell.tsx`: item no menu.
- `vercel.json`: leitura diária.
