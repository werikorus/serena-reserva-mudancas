# Agenda de Mudanças

Agenda do condomínio feita com Next.js, TypeScript, Tailwind CSS e Supabase. O acesso exige login com Google.

## Banco e acesso

1. Em um projeto Supabase novo, execute `schema.sql` no SQL Editor. Em um banco já instalado, execute apenas `migrations/add-reservation-owner.sql`. A migração preserva as reservas existentes sem atribuir um proprietário.
2. Configure um cliente OAuth Web no Google Cloud e cadastre a URL de callback fornecida pelo Supabase. Em **Authentication → Providers**, habilite Google e preencha o Client ID e o Client Secret. Desabilite os outros provedores de login para manter o Google como único método.
3. Em **Authentication → URL Configuration**, cadastre `http://localhost:3000/` para testes e a URL de produção.
4. Copie `.env.example` para `.env.local` e preencha as variáveis. Use a chave publicável (ou a chave legada `anon`) em `SUPABASE_PUBLIC_KEY`. Mantenha `SUPABASE_SERVICE_ROLE_KEY` somente no servidor. Defina em `ZARA_GOOGLE_EMAIL` o e-mail verificado da conta Google ZARA. Para adicionar outras contas master, informe seus e-mails verificados em `ADDITIONAL_MASTER_GOOGLE_EMAILS`, separados por vírgulas.
5. Com Node.js 22, execute `npm ci` e `npm run dev`. Acesse http://localhost:3000.

A API verifica a sessão Google. Usuários autenticados podem consultar e criar reservas. Cada reserva nova pertence à conta que a criou. A conta ZARA pode criar, editar e excluir reservas, inclusive os registros importados sem proprietário. As regras de bloco, apartamento, horário e conflito continuam valendo.

## Verificação manual

Entre com duas contas Google comuns. Crie uma reserva pela primeira e confira que a segunda consegue consultá-la, mas só consegue editar ou excluir suas próprias reservas. Confirme que ZARA pode editar e excluir reservas de ambas as contas. Verifique que, após sair, a agenda volta à tela de login.

## Importação

A instalação nova inclui 20 reservas de dezembro de 2026. As três pendências da lista original aparecem no painel. Os horários sobrepostos do bloco 4 continuam bloqueados.

## GitHub e build de produção

Execute `npm run build` para verificar a compilação de produção. O repositório inclui o arquivo de exemplo das variáveis de ambiente. Configure os valores reais diretamente no ambiente de execução e no painel do Supabase.

Use um repositório privado se os registros e as pendências de exemplo forem dados reais do condomínio. Para publicar o site, defina as variáveis do `.env.example` na hospedagem e inclua a URL publicada na configuração de redirecionamento do Supabase.

## Pendências

Execute [migrations/add-pending-reservations.sql](migrations/add-pending-reservations.sql) no SQL Editor do Supabase, inclusive em instalações novas. Cadastre os registros em `public.pendencias` com `bloco`, `apartamento` e `descricao`. Preencha `resolvida_em` quando a pendência for resolvida. O painel consulta os registros em aberto pelo servidor.
