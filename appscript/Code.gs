/**
 * Board Game Buddies - backend (Google Apps Script bound to a Google Sheet).
 * Stores finished games on the "Games" tab (one row per player, like the Swoop History tab)
 * and game nights with RSVPs on the "Nights" tab.
 *
 * Optional group word: type a word the group shares in cell B1 of the "Settings" tab.
 * Then saving, deleting and RSVPs ask for that word once per device. Reading the records
 * stays open. Leave B1 empty to turn the word off. The word lives only in the sheet.
 */
var TZ = 'America/Los_Angeles';
var GAME_HEAD = ['Game ID', 'Date', 'Game', 'Player', 'Final Score', 'Rank', 'Winner?', 'Lowest wins?', 'Rounds'];
var NIGHT_HEAD = ['Night ID', 'Date', 'Time', 'Host', 'Place', 'Games', 'Note', 'RSVPs'];

function doGet() {
  return json({ ok: true, message: 'Board Game Buddies API. Use POST.' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var p = JSON.parse((e.postData && e.postData.contents) || '{}');
    var word = groupWord();
    if (p.action !== 'GET_ALL' && word &&
        String(p.word || '').trim().toLowerCase() !== word.toLowerCase()) {
      return json({ error: 'WORD_NEEDED' });
    }
    if (p.action === 'SAVE_GAME') saveGame(p.game);
    else if (p.action === 'DELETE_GAME') deleteRows(sheet('Games', GAME_HEAD), p.id);
    else if (p.action === 'SAVE_NIGHT') saveNight(p.night);
    else if (p.action === 'DELETE_NIGHT') deleteRows(sheet('Nights', NIGHT_HEAD), p.id);
    else if (p.action === 'RSVP') rsvp(p.nightId, p.player, p.status);
    else if (p.action !== 'GET_ALL') return json({ error: 'Unknown action' });
    return json(readAll());
  } catch (err) {
    return json({ error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Text is stored as text: a leading = + - @ would otherwise run as a formula.
function txt(v, max) {
  var s = String(v == null ? '' : v).slice(0, max || 60);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
function num(v) {
  var n = Number(v);
  if (!isFinite(n)) throw new Error('Scores must be numbers');
  return n;
}
function day(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  var s = String(v || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error('Bad date');
  return s;
}
function looseDay(v) {
  try { return day(v); } catch (e) { return String(v || ''); }
}
function clock(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'HH:mm');
  var s = String(v || '19:00');
  return /^\d{2}:\d{2}$/.test(s) ? s : '19:00';
}

function groupWord() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Settings');
  return sh ? String(sh.getRange('B1').getValue() || '').trim() : '';
}

function sheet(name, head) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(head);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, head.length).setFontWeight('bold');
    sh.getRange('A:C').setNumberFormat('@');
  }
  return sh;
}

function deleteRows(sh, id) {
  id = String(id || '');
  if (!id) return;
  var vals = sh.getDataRange().getValues();
  for (var i = vals.length - 1; i >= 1; i--) {
    if (String(vals[i][0]) === id) sh.deleteRow(i + 1);
  }
}

function saveGame(g) {
  if (!g || !g.id || !g.game || !Array.isArray(g.players) || g.players.length < 2 || g.players.length > 12) {
    throw new Error('Game is missing details');
  }
  var low = !!g.lowWins;
  var players = g.players.map(function (p) { return { name: txt(p.name, 20), score: num(p.score) }; });
  players.forEach(function (p) {
    p.rank = 1 + players.filter(function (q) { return low ? q.score < p.score : q.score > p.score; }).length;
  });
  players.sort(function (a, b) { return a.rank - b.rank; });
  var sh = sheet('Games', GAME_HEAD);
  deleteRows(sh, g.id);
  var date = day(g.date);
  var rows = players.map(function (p) {
    return [txt(g.id, 30), date, txt(g.game, 40), p.name, p.score, p.rank, p.rank === 1 ? 'Yes' : 'No', low ? 'Yes' : 'No', Number(g.rounds) || 0];
  });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

function saveNight(n) {
  if (!n || !n.id) throw new Error('Game night is missing details');
  var sh = sheet('Nights', NIGHT_HEAD);
  deleteRows(sh, n.id);
  var games = Array.isArray(n.games) ? n.games.slice(0, 10).map(function (x) { return String(x).slice(0, 40); }) : [];
  var row = [txt(n.id, 30), day(n.date), clock(n.time), txt(n.host, 20), txt(n.place, 60), txt(games.join(', '), 200), txt(n.note, 240), JSON.stringify(cleanRsvps(n.rsvps))];
  sh.appendRow(row);
}

function cleanRsvps(r) {
  var out = {};
  Object.keys(r || {}).slice(0, 20).forEach(function (k) {
    if (['in', 'maybe', 'out'].indexOf(r[k]) >= 0) out[String(k).slice(0, 20)] = r[k];
  });
  return out;
}

function rsvp(nightId, player, status) {
  var sh = sheet('Nights', NIGHT_HEAD);
  var vals = sh.getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) {
    if (String(vals[i][0]) === String(nightId)) {
      var r = {};
      try { r = JSON.parse(vals[i][7] || '{}'); } catch (e) {}
      if (['in', 'maybe', 'out'].indexOf(status) >= 0) r[String(player).slice(0, 20)] = status;
      else delete r[String(player)];
      sh.getRange(i + 1, 8).setValue(JSON.stringify(cleanRsvps(r)));
      return;
    }
  }
  throw new Error('That game night was not found');
}

function readAll() {
  var games = {}, order = [];
  var gv = sheet('Games', GAME_HEAD).getDataRange().getValues();
  for (var i = 1; i < gv.length; i++) {
    var r = gv[i], id = String(r[0]);
    if (!id) continue;
    if (!games[id]) {
      games[id] = { id: id, date: looseDay(r[1]), game: String(r[2]), lowWins: r[7] === 'Yes', rounds: Number(r[8]) || 0, players: [] };
      order.push(id);
    }
    games[id].players.push({ name: String(r[3]), score: Number(r[4]) });
  }
  var nights = [];
  var nv = sheet('Nights', NIGHT_HEAD).getDataRange().getValues();
  for (var j = 1; j < nv.length; j++) {
    var n = nv[j];
    if (!n[0]) continue;
    var rs = {};
    try { rs = JSON.parse(n[7] || '{}'); } catch (e) {}
    nights.push({ id: String(n[0]), date: looseDay(n[1]), time: clock(n[2]), host: String(n[3]), place: String(n[4]),
      games: String(n[5] || '').split(', ').filter(String), note: String(n[6]), rsvps: rs });
  }
  return { games: order.map(function (id) { return games[id]; }), nights: nights };
}
