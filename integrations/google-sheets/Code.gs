const PLANILHA_ID = '1CIJ6SMj8zpOFFyXxwVL_nYWYpIMguG3SGsjr2mzJoU4';
const ABA_ID = 514965118;
const ENDPOINT = 'https://serena-reserva-mudancas-werikorus-projects.vercel.app/api/integracoes/planilha';
const TAMANHO_LOTE = 25;

function sincronizarReservas() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;

  try {
    const secret = PropertiesService.getScriptProperties().getProperty('SHEETS_SYNC_SECRET');
    if (!secret) throw new Error('Configure SHEETS_SYNC_SECRET nas propriedades do script.');
    const workbook = SpreadsheetApp.openById(PLANILHA_ID);
    const sheet = workbook.getSheets().find(tab => tab.getSheetId() === ABA_ID);
    if (!sheet) throw new Error('A aba da agenda não foi encontrada.');

    const values = sheet.getRange(4, 1, Math.max(1, sheet.getLastRow() - 3), 8).getDisplayValues();
    const [headers, ...rows] = values;
    if (headers[0].trim() !== 'Data' || !headers[2].includes('Horário') ||
        !headers.slice(3).every((heading, index) => new RegExp('^Bloco ' + (index + 1) + '( |$)').test(heading.trim()))) {
      throw new Error('Os cabeçalhos da agenda mudaram. Confira as colunas A, C e D:H.');
    }

    const reservations = [];
    rows.forEach((row, index) => {
      const date = row[0].trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      const hours = row[2].trim().match(/^(\d{1,2}):00\s*às\s*(\d{1,2}):00$/i);
      row.slice(3).forEach((cell, blockIndex) => {
        const apartamento = cell.trim();
        if (!apartamento) return;
        const address = String.fromCharCode(68 + blockIndex) + (index + 5);
        if (!date || !hours || Number(hours[2]) - Number(hours[1]) !== 2 || !/^\d{3}$/.test(apartamento)) {
          console.warn(address + ': dados inválidos ou incompletos.');
          return;
        }
        reservations.push({
          address,
          value: {
            apartamento, bloco: blockIndex + 1, inicio: Number(hours[1]),
            data: date[3] + '-' + date[2].padStart(2, '0') + '-' + date[1].padStart(2, '0'),
          },
        });
      });
    });

    const counts = { created: 0, already_synced: 0, conflict: 0, blocked: 0, invalid: 0, error: 0 };
    for (let index = 0; index < reservations.length; index += TAMANHO_LOTE) {
      const batch = reservations.slice(index, index + TAMANHO_LOTE);
      const response = UrlFetchApp.fetch(ENDPOINT, {
        method: 'post', contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + secret },
        payload: JSON.stringify(batch.map(item => item.value)),
        followRedirects: false, muteHttpExceptions: true,
      });
      if (response.getResponseCode() !== 200) throw new Error('Falha ao consultar a integração. HTTP ' + response.getResponseCode());
      const statuses = JSON.parse(response.getContentText()).results;
      if (!Array.isArray(statuses) || statuses.length !== batch.length) throw new Error('Resposta de sincronização inválida.');
      statuses.forEach((status, position) => {
        if (!Object.hasOwn(counts, status)) status = 'error';
        counts[status]++;
        if (['conflict', 'blocked', 'invalid', 'error'].includes(status)) {
          console.warn(batch[position].address + ': ' + status);
        }
      });
    }
    console.log(JSON.stringify(counts));
    if (counts.error) throw new Error('Parte das reservas não foi sincronizada e será tentada novamente.');
  } finally {
    lock.releaseLock();
  }
}

function instalarSincronizacao() {
  sincronizarReservas();
  const triggers = ScriptApp.getProjectTriggers();
  if (!triggers.some(trigger => trigger.getHandlerFunction() === 'sincronizarReservas')) {
    ScriptApp.newTrigger('sincronizarReservas').timeBased().everyMinutes(5).create();
  }
}
