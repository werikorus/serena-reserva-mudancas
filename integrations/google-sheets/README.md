# Integração de leitura com a planilha

A sincronização consulta a aba 514965118 com a conta Google que executa o script. Funciona com acesso **Somente ver**. A planilha permanece intacta.

1. No Supabase, execute `migrations/add-sheets-import.sql` no SQL Editor.
2. Na Vercel, defina `SHEETS_SYNC_SECRET` com um valor aleatório forte e publique o código com essa variável de produção.
3. Em [Apps Script](https://script.google.com/), crie um projeto independente usando a conta que consegue visualizar a aba. Cole o conteúdo de `integrations/google-sheets/Code.gs`. Em **Configurações do projeto → Propriedades do script**, defina o mesmo `SHEETS_SYNC_SECRET`.
4. Execute `instalarSincronizacao` e conceda ao script acesso à planilha e a requisições externas. A primeira execução importa as reservas e cria um agendamento de cinco minutos. Acompanhe os resultados em **Execuções**.

O script lê a partir da linha 5. A coluna A contém a data, C contém o módulo de duas horas e D:H contêm os apartamentos dos blocos 1 a 5. Horários em conflito ficam registrados pelo endereço da célula no log. Reservas já existentes com os mesmos dados são reconhecidas, inclusive as criadas no sistema. Uma edição ou remoção de célula não altera automaticamente uma reserva existente. Uma reserva cancelada após ser sincronizada não é recriada pela mesma célula com os mesmos dados. Novas reservas importadas ficam sem proprietário e somente contas master podem editá-las ou excluí-las no sistema.

Para exibir os horários bloqueados no menu **Pendências**, aplique também `migrations/add-pending-reservations.sql` e depois `migrations/add-sheets-pending.sql` antes de publicar. A próxima sincronização registra o bloqueio uma única vez por bloco, apartamento, data e horário. O status `blocked` continua no log para indicar que a reserva ficou pendente.
