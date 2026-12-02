// 博物館檢索系統 — 免費免登入訪客留言後端（Google Apps Script + Google Sheets）
function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('Comments');
  if (!sh) {
    sh = ss.insertSheet('Comments');
    sh.appendRow(['timestamp', 'entryId', 'author', 'text']);
  }
  return sh;
}

function doGet(e) {
  const entryId = (e && e.parameter && e.parameter.entryId) || '';
  const sh = getSheet_();
  const rows = sh.getDataRange().getValues().slice(1);
  const items = rows
    .filter(r => !entryId || String(r[1]) === String(entryId))
    .map(r => ({ time: String(r[0]), entryId: String(r[1]), author: String(r[2]), text: String(r[3]) }));
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, comments: items }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const data = JSON.parse(e.postData.contents || '{}');
  const entryId = String(data.entryId || '').trim();
  const author = String(data.author || '匿名').trim().slice(0, 40);
  const text = String(data.text || '').trim().slice(0, 1500);
  if (!entryId || !text) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false })).setMimeType(ContentService.MimeType.JSON);
  }
  const sh = getSheet_();
  const now = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
  sh.appendRow([now, entryId, author, text]);
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}
