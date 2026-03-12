/**
 * Confirma ABA — Google Apps Script Backend v2
 */

const SHEET_NAME = 'Confirmacoes';
const ARCHIVE_SHEET = 'Arquivadas';

function getOrCreateSheet(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name || SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(name || SHEET_NAME);
    sheet.getRange(1, 1, 1, 10).setValues([[
      'cargaId', 'cdIntermediario', 'filial',
      'statusRecebimento', 'dataRecebimento', 'usuarioRecebimento',
      'statusEnvio', 'dataEnvio', 'usuarioEnvio',
      'criadoEm'
    ]]);
    sheet.getRange(1, 1, 1, 10).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function s(v) { return String(v || '').trim(); }

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const acao = data.acao;
    if (acao === 'registrarCarga') return resposta(registrarCarga(data));
    if (acao === 'confirmarRecebimento') return resposta(confirmarRecebimento(data));
    if (acao === 'confirmarEnvioFilial') return resposta(confirmarEnvioFilial(data));
    if (acao === 'listarStatus') return resposta(listarStatus(data));
    if (acao === 'arquivarCarga') return resposta(arquivarCarga(data));
    if (acao === 'listarArquivadas') return resposta(listarArquivadas(data));
    return resposta({ ok: false, erro: 'Ação desconhecida: ' + acao });
  } catch (err) {
    return resposta({ ok: false, erro: err.message });
  }
}

function doGet(e) {
  try {
    return resposta({ ok: true, msg: 'Confirma ABA v2 ativo' });
  } catch (err) {
    return resposta({ ok: false, erro: err.message });
  }
}

function registrarCarga(data) {
  const sheet = getOrCreateSheet();
  const cargaId = s(data.cargaId);
  const agora = new Date().toLocaleString('pt-BR');
  let count = 0;
  const rows = getAllRows(sheet);
  const existKeys = new Set();
  for (const r of rows) existKeys.add(s(r[0]) + '|' + s(r[1]) + '|' + s(r[2]));

  for (const cdInfo of (data.cds || [])) {
    for (const filial of (cdInfo.filiais || [])) {
      const key = cargaId + '|' + s(cdInfo.cd) + '|' + s(filial);
      if (existKeys.has(key)) continue;
      existKeys.add(key);
      sheet.appendRow([cargaId, s(cdInfo.cd), s(filial), 'PENDENTE', '', '', 'PENDENTE', '', '', agora]);
      count++;
    }
  }
  return { ok: true, registrados: count };
}

function confirmarRecebimento(data) {
  const sheet = getOrCreateSheet();
  const rows = getAllRows(sheet);
  const agora = new Date().toLocaleString('pt-BR');
  let count = 0;
  for (let i = 0; i < rows.length; i++) {
    if (s(rows[i][0]) === s(data.cargaId) && s(rows[i][1]) === s(data.cd) && s(rows[i][3]) === 'PENDENTE') {
      const rn = i + 2;
      sheet.getRange(rn, 4).setValue('RECEBIDO');
      sheet.getRange(rn, 5).setValue(agora);
      sheet.getRange(rn, 6).setValue(data.usuario || '');
      count++;
    }
  }
  return { ok: true, confirmados: count };
}

function confirmarEnvioFilial(data) {
  const sheet = getOrCreateSheet();
  const rows = getAllRows(sheet);
  const agora = new Date().toLocaleString('pt-BR');
  let found = false;
  for (let i = 0; i < rows.length; i++) {
    if (s(rows[i][0]) === s(data.cargaId) && s(rows[i][1]) === s(data.cd) && s(rows[i][2]) === s(data.filial) && s(rows[i][6]) !== 'ENVIADO') {
      const rn = i + 2;
      sheet.getRange(rn, 7).setValue('ENVIADO');
      sheet.getRange(rn, 8).setValue(agora);
      sheet.getRange(rn, 9).setValue(data.usuario || '');
      found = true;
      break;
    }
  }
  return { ok: true, filial: data.filial, atualizado: found };
}

function listarStatus(data) {
  const sheet = getOrCreateSheet();
  const rows = getAllRows(sheet);
  const results = [];
  for (const r of rows) {
    if (data.cargaId && s(r[0]) !== s(data.cargaId)) continue;
    if (data.cd && s(r[1]) !== s(data.cd)) continue;
    results.push({ cargaId:s(r[0]), cd:s(r[1]), filial:s(r[2]), statusRecebimento:s(r[3]), dataRecebimento:s(r[4]), usuarioRecebimento:s(r[5]), statusEnvio:s(r[6]), dataEnvio:s(r[7]), usuarioEnvio:s(r[8]), criadoEm:s(r[9]) });
  }
  return { ok: true, dados: results };
}

function arquivarCarga(data) {
  const sheet = getOrCreateSheet();
  const archive = getOrCreateSheet(ARCHIVE_SHEET);
  const rows = getAllRows(sheet);
  const cargaId = s(data.cargaId);
  const toDelete = [];
  for (let i = 0; i < rows.length; i++) {
    if (s(rows[i][0]) === cargaId) { archive.appendRow(rows[i]); toDelete.push(i + 2); }
  }
  for (let i = toDelete.length - 1; i >= 0; i--) sheet.deleteRow(toDelete[i]);
  return { ok: true, arquivadas: toDelete.length };
}

function listarArquivadas(data) {
  const archive = getOrCreateSheet(ARCHIVE_SHEET);
  const rows = getAllRows(archive);
  const results = [];
  for (const r of rows) {
    results.push({ cargaId:s(r[0]), cd:s(r[1]), filial:s(r[2]), statusRecebimento:s(r[3]), dataRecebimento:s(r[4]), usuarioRecebimento:s(r[5]), statusEnvio:s(r[6]), dataEnvio:s(r[7]), usuarioEnvio:s(r[8]), criadoEm:s(r[9]) });
  }
  return { ok: true, dados: results };
}

function getAllRows(sheet) {
  const last = sheet.getLastRow();
  if (last <= 1) return [];
  return sheet.getRange(2, 1, last - 1, 10).getValues();
}

function resposta(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
