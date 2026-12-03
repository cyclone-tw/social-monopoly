/**
 * 社交心任務：老師自己的題庫殼（Google Apps Script）
 *
 * 用法：在你的題庫試算表按「擴充功能」→「Apps Script」，把這整段貼上取代原本的內容，
 * 再按「部署」→「新增部署作業」→ 類型選「網頁應用程式」，
 * 「執行身分」選「我」、「誰可以存取」選「所有人」，部署後把網頁應用程式網址貼到遊戲首頁。
 *
 * 這段程式只讀「這一份」試算表（@OnlyCurrentDoc），不讀你的其他檔案，也不寫入任何東西。
 * 一個分頁是一個套組；名稱是「說明」或以 # 開頭的分頁、隱藏的分頁不會被讀出。
 * 注意：拿到網址的人都讀得到這份試算表的題目，不要在題庫裡放學生個資。
 *
 * @OnlyCurrentDoc
 */
function doGet() {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var sets = book.getSheets()
    .filter(function (sheet) {
      var name = sheet.getName();
      return name !== '說明' && name.charAt(0) !== '#' && !sheet.isSheetHidden();
    })
    .map(function (sheet) {
      var values = sheet.getDataRange().getDisplayValues();
      return { name: sheet.getName(), headers: values[0] || [], rows: values.slice(1) };
    });
  var body = { app: 'social-monopoly-sheet', v: 1, title: book.getName(), sets: sets };
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}
