{
const CFG = window.BGB_CONFIG || {};
const BUDDIES = CFG.buddies || [];
const COLORS = ['var(--mitch)', 'var(--judy)', 'var(--callie)', 'var(--debbie)', 'var(--kendra)', 'var(--joe)'];
const RAW = ['#3d7be8', '#e2483d', '#f2b632', '#3aa76d', '#8e5bd6', '#ef7d2d'];
const colorOf = n => { const i = BUDDIES.indexOf(n); return i >= 0 ? COLORS[i % 6] : '#9a98b8'; };
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const parseDay = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const niceDay = s => parseDay(s).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const shortDay = s => parseDay(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const niceTime = t => { const [h, m] = String(t || '19:00').split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const mem = {};
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? (k in mem ? mem[k] : d) : JSON.parse(v); } catch (e) { return k in mem ? mem[k] : d; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); }
function ask(title, text, { input = false, ok = 'OK' } = {}) {
  return new Promise(res => {
    const d = $('#dlg'); $('#dlg-title').textContent = title; $('#dlg-text').textContent = text;
    const inp = $('#dlg-input'); inp.hidden = !input; inp.value = ''; $('#dlg-ok').textContent = ok;
    d.onclose = () => res(d.returnValue === 'ok' ? (input ? inp.value.trim() : true) : null);
    d.returnValue = ''; d.showModal(); if (input) inp.focus();
  });
}

// ---------- storage: shared Google Sheet through Apps Script, or this browser only ----------
const API = String(CFG.apiUrl || '').trim();
let data = { games: [], nights: [] };
async function post(payload, word) {
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ ...payload, word }) });
  return res.json();
}
// The group word is asked for once per device, and kept only after the sheet accepts it.
async function call(payload) {
  let out = await post(payload, ls.get('bgb-word', ''));
  for (let tries = 0; out.error === 'WORD_NEEDED' && tries < 3; tries++) {
    const w = await ask('Group word', tries ? 'That word did not work. Try again.' : 'Enter the Board Game Buddies group word.', { input: true, ok: 'Go' });
    if (!w) throw new Error(payload.action === 'GET_ALL' ? 'LOCKED' : 'Not saved');
    out = await post(payload, w);
    if (out.error !== 'WORD_NEEDED') ls.set('bgb-word', w);
  }
  if (out.error) throw new Error(out.error === 'WORD_NEEDED' ? 'That group word did not work' : out.error);
  return out;
}
function localApply(a, p) {
  const up = (list, item) => { const i = list.findIndex(x => x.id === item.id); i >= 0 ? list.splice(i, 1, item) : list.push(item); };
  if (a === 'SAVE_GAME') up(data.games, p.game);
  if (a === 'DELETE_GAME') data.games = data.games.filter(g => g.id !== p.id);
  if (a === 'SAVE_NIGHT') up(data.nights, p.night);
  if (a === 'DELETE_NIGHT') data.nights = data.nights.filter(n => n.id !== p.id);
  if (a === 'RSVP') { const n = data.nights.find(x => x.id === p.nightId); if (n) { n.rsvps = n.rsvps || {}; if (p.status) n.rsvps[p.player] = p.status; else delete n.rsvps[p.player]; } }
}
async function load() {
  if (API) {
    const b = $('#banner');
    try {
      const r = await call({ action: 'GET_ALL' }); data = { games: r.games || [], nights: r.nights || [] };
      if (b.dataset.locked) { b.hidden = true; delete b.dataset.locked; }
    } catch (e) {
      if (e.message === 'LOCKED' || e.message === 'That group word did not work') {
        b.hidden = false; b.dataset.locked = '1';
        b.innerHTML = 'The records are for the group. <button id="unlock" class="ghost">Enter the group word</button>';
      } else toast('Could not reach the shared sheet');
    }
  }
  else data = ls.get('bgb-demo', { games: [], nights: [] });
}
async function save(action, payload) {
  if (API) { const r = await call({ action, ...payload }); data = { games: r.games || [], nights: r.nights || [] }; }
  else { localApply(action, payload); ls.set('bgb-demo', data); }
  renderAll();
}

// ---------- results ----------
function ranked(g) {
  const ps = g.players.map(p => ({ ...p, score: Number(p.score) }));
  const better = (a, b) => g.lowWins ? a < b : a > b;
  ps.forEach(p => { p.rank = 1 + ps.filter(q => better(q.score, p.score)).length; });
  return ps.sort((a, b) => a.rank - b.rank);
}
const winners = g => ranked(g).filter(p => p.rank === 1).map(p => p.name);
const sortedGames = () => [...data.games].sort((a, b) => (b.date || '').localeCompare(a.date || '') || String(b.id).localeCompare(String(a.id)));
const gameNames = () => [...new Set([...(CFG.games || []).map(g => g.name), ...data.games.map(g => g.game)])];

// ---------- header meeples ----------
$('#meeple-row').innerHTML = BUDDIES.slice(0, 6).map((n, i) => {
  const x = 10 + i * 120;
  return `<g transform="translate(${x},0)"><ellipse cx="50" cy="123" rx="34" ry="6" fill="rgba(0,0,0,.35)"/>
  <g transform="translate(0,28)"><use href="#mp" fill="${RAW[i]}"/><use href="#mp" fill="url(#shine)"/></g>
  <text x="50" y="144" text-anchor="middle">${esc(n)}</text></g>`;
}).join('');

// ---------- home ----------
function upcoming() { const t = today(); return data.nights.filter(n => n.date >= t).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)); }
function nightCard(n, withRsvp) {
  const r = n.rsvps || {};
  const where = [n.host ? `hosted by ${esc(n.host)}` : '', n.place ? `at ${esc(n.place)}` : ''].filter(Boolean).join(' ');
  const counts = ['in', 'maybe', 'out'].map(s => `${Object.values(r).filter(v => v === s).length} ${s}`).join(' · ');
  return `<div class="card"><h3>${esc(niceDay(n.date))}, ${esc(niceTime(n.time))}</h3>
    <p>${where || 'Place to be decided'}${n.games && n.games.length ? `. Might play ${esc(n.games.join(', '))}.` : ''}</p>
    ${n.note ? `<p>${esc(n.note)}</p>` : ''}
    ${withRsvp ? `<p class="small"><b>Tap your name to say if you're in.</b> ${counts}</p><div class="rsvp">${BUDDIES.map(b => {
      const s = r[b] || ''; return `<button data-rsvp="${esc(n.id)}" data-p="${esc(b)}" style="--c:${colorOf(b)}"><span class="row" style="gap:8px"><span class="dot"></span>${esc(b)}</span><span class="tag ${s}">${s ? (s === 'in' ? 'In' : s === 'out' ? 'Out' : 'Maybe') : '?'}</span></button>`;
    }).join('')}</div>` : ''}</div>`;
}
function renderHome() {
  const n = upcoming()[0];
  $('#next-night').innerHTML = n ? nightCard(n, true) : `<div class="card"><h3>Nothing on the calendar yet</h3><p>Pick a date and send the invite from Game night.</p><p style="margin-top:12px"><a class="btn primary" href="#invite">Plan a game night</a></p></div>`;
  const gs = sortedGames();
  if (!gs.length) { $('#highlights').innerHTML = `<div class="card"><h3>No games saved yet</h3><p>Score a game in Play and it shows up here and in Records.</p><p style="margin-top:12px"><a class="btn" href="#play">Start a game</a></p></div>`; return; }
  const last = gs[0];
  const wins = {}; gs.forEach(g => winners(g).forEach(w => { wins[w] = (wins[w] || 0) + 1; }));
  const top = Object.entries(wins).sort((a, b) => b[1] - a[1])[0];
  const year = String(new Date().getFullYear());
  $('#highlights').innerHTML = `
    <div class="card"><p>Last game</p><div class="big">${esc(winners(last).join(' & '))}</div><p>won ${esc(last.game)} on ${esc(shortDay(last.date))}</p></div>
    <div class="card"><p>Most wins</p><div class="big" style="color:${colorOf(top[0])}">${esc(top[0])}</div><p>${top[1]} win${top[1] === 1 ? '' : 's'} across all games</p></div>
    <div class="card"><p>Games this year</p><div class="big">${gs.filter(g => String(g.date).startsWith(year)).length}</div><p>${gs.length} saved in all</p></div>`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-rsvp]'); if (!b) return;
  const n = data.nights.find(x => x.id === b.dataset.rsvp); if (!n) return;
  const cur = (n.rsvps || {})[b.dataset.p] || '';
  const next = { '': 'in', in: 'maybe', maybe: 'out', out: '' }[cur];
  try { await save('RSVP', { nightId: n.id, player: b.dataset.p, status: next }); } catch (err) { toast(err.message); }
});

// ---------- play ----------
let current = ls.get('bgb-current', null);
let chosen = new Set(), guests = [];
function renderLaunchers() {
  $('#game-cards').innerHTML = (CFG.games || []).map((g, i) => `<div class="card"><h3>${esc(g.name)}</h3><p>${esc(g.blurb || '')}</p>
    <div class="row" style="margin-top:12px"><button class="primary" data-preset="${i}">Score here</button>${g.url ? `<a class="btn" href="${esc(g.url)}" target="_blank" rel="noopener">Open ${esc(g.name)} scorer</a>` : ''}</div></div>`).join('') +
    `<div class="card"><h3>Any other game</h3><p>Name it, pick who wins, and keep a round by round score.</p><div class="row" style="margin-top:12px"><button class="primary" data-preset="-1">Set up a game</button></div></div>`;
  $('#game-names').innerHTML = gameNames().map(n => `<option value="${esc(n)}">`).join('');
  $('#l-scores').innerHTML = BUDDIES.map(b => `<label><span class="row" style="gap:8px"><span class="dot" style="--c:${colorOf(b)}"></span>${esc(b)}</span><input type="number" inputmode="numeric" data-log="${esc(b)}" placeholder="Didn't play"></label>`).join('');
  if (!$('#l-date').value) $('#l-date').value = today();
}
function renderChips() {
  $('#g-players').innerHTML = [...BUDDIES, ...guests].map(n => `<button type="button" class="chip" aria-pressed="${chosen.has(n)}" data-chip="${esc(n)}" style="--c:${colorOf(n)}"><span class="dot"></span> ${esc(n)}</button>`).join('');
}
function showPlay() {
  $('#launchers').hidden = !!current; $('#logger').hidden = !!current;
  $('#setup').hidden = true; $('#scoring').hidden = !current;
  if (current) renderPad();
}
$('#game-cards').addEventListener('click', e => {
  const b = e.target.closest('[data-preset]'); if (!b) return;
  const g = (CFG.games || [])[+b.dataset.preset] || { name: '', lowWins: false };
  $('#g-name').value = g.name; $('#g-low').value = g.lowWins ? '1' : '0'; $('#g-target').value = g.target || '';
  $('#setup-title').textContent = g.name ? `New ${g.name} game` : 'New game';
  chosen = new Set(ls.get('bgb-last-players', BUDDIES)); guests = [...chosen].filter(n => !BUDDIES.includes(n));
  renderChips(); $('#launchers').hidden = true; $('#logger').hidden = true; $('#setup').hidden = false; $('#g-name').focus();
});
$('#g-players').addEventListener('click', e => { const c = e.target.closest('[data-chip]'); if (!c) return; const n = c.dataset.chip; chosen.has(n) ? chosen.delete(n) : chosen.add(n); renderChips(); });
$('#g-add-guest').addEventListener('click', () => { const n = $('#g-guest').value.trim().slice(0, 20); if (!n || [...BUDDIES, ...guests].includes(n)) return; guests.push(n); chosen.add(n); $('#g-guest').value = ''; renderChips(); });
$('#g-cancel').addEventListener('click', showPlay);
$('#setup-form').addEventListener('submit', e => {
  e.preventDefault();
  const players = [...BUDDIES, ...guests].filter(n => chosen.has(n));
  if (players.length < 2) { toast('Pick at least two players'); return; }
  ls.set('bgb-last-players', players);
  current = { game: $('#g-name').value.trim(), lowWins: $('#g-low').value === '1', target: Number($('#g-target').value) || 0, players, scores: [players.map(() => '')] };
  ls.set('bgb-current', current); showPlay();
  const first = $('#pad input'); if (first) first.focus();
});
const totals = () => current.players.map((_, j) => current.scores.reduce((s, r) => s + (Number(r[j]) || 0), 0));
function renderPad() {
  $('#s-title').textContent = current.game;
  $('#s-rule').textContent = (current.lowWins ? 'Lowest total wins' : 'Highest total wins') + (current.target ? ` · ends at ${current.target}` : '');
  $('#pad').innerHTML = `<thead><tr><th>Round</th>${current.players.map(p => `<th><span class="row" style="gap:6px;justify-content:center"><span class="dot" style="--c:${colorOf(p)}"></span>${esc(p)}</span></th>`).join('')}</tr></thead>
    <tbody>${current.scores.map((r, i) => `<tr><td>${i + 1}</td>${r.map((v, j) => `<td><input type="number" inputmode="numeric" data-r="${i}" data-c="${j}" value="${esc(v)}" aria-label="${esc(current.players[j])}, round ${i + 1}"></td>`).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td>${current.players.map((_, j) => `<td data-t="${j}"></td>`).join('')}</tr></tfoot>`;
  updateTotals();
}
function updateTotals() {
  const t = totals(); const best = current.lowWins ? Math.min(...t) : Math.max(...t);
  t.forEach((v, j) => { const c = $(`[data-t="${j}"]`); c.textContent = v; c.classList.toggle('lead', v === best); });
  const leaders = current.players.filter((_, j) => t[j] === best);
  const hit = current.target ? current.players.filter((_, j) => t[j] >= current.target) : [];
  $('#s-status').textContent = (hit.length ? `${hit.join(' and ')} reached ${current.target}. Finish when you're ready. ` : '') + `${leaders.join(' and ')} ${leaders.length > 1 ? 'are' : 'is'} in front with ${best}.`;
}
$('#pad').addEventListener('input', e => {
  const i = e.target.dataset.r, j = e.target.dataset.c; if (i == null) return;
  current.scores[i][j] = e.target.value; ls.set('bgb-current', current); updateTotals();
});
$('#pad').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.dataset.c) return; e.preventDefault();
  const ins = [...document.querySelectorAll('#pad input')]; const k = ins.indexOf(e.target);
  if (ins[k + 1]) ins[k + 1].focus(); else $('#s-round').click();
});
$('#s-round').addEventListener('click', () => {
  current.scores.push(current.players.map(() => '')); ls.set('bgb-current', current); renderPad();
  const ins = document.querySelectorAll(`#pad input[data-r="${current.scores.length - 1}"]`); if (ins[0]) ins[0].focus();
});
$('#s-quit').addEventListener('click', async () => {
  if (!await ask('Discard this game?', 'The scores on this pad will be cleared and not saved.', { ok: 'Discard' })) return;
  current = null; ls.set('bgb-current', null); showPlay();
});
$('#s-finish').addEventListener('click', async () => {
  const rounds = current.scores.filter(r => r.some(v => v !== '')).length;
  if (!rounds) { toast('Enter some scores first'); return; }
  const t = totals();
  const game = { id: newId(), game: current.game, lowWins: current.lowWins, date: today(), rounds, players: current.players.map((name, j) => ({ name, score: t[j] })) };
  const w = winners(game);
  if (!await ask(`${w.join(' and ')} ${w.length > 1 ? 'tie' : 'wins'}!`, `Save this ${current.game} game to the records?`, { ok: 'Save game' })) return;
  try { await save('SAVE_GAME', { game }); current = null; ls.set('bgb-current', null); showPlay(); toast('Saved to the records'); location.hash = 'records'; }
  catch (err) { toast(err.message); }
});
$('#log-form').addEventListener('submit', async e => {
  e.preventDefault();
  const players = [...document.querySelectorAll('[data-log]')].filter(i => i.value !== '').map(i => ({ name: i.dataset.log, score: Number(i.value) }));
  if (players.length < 2) { toast('Enter at least two scores'); return; }
  const game = { id: newId(), game: $('#l-name').value.trim(), lowWins: $('#l-low').value === '1', date: $('#l-date').value, rounds: 0, players };
  try { await save('SAVE_GAME', { game }); e.target.reset(); $('#l-date').value = today(); toast(`Saved. ${winners(game).join(' and ')} won ${game.game}.`); }
  catch (err) { toast(err.message); }
});
$('#l-name').addEventListener('change', () => { const g = (CFG.games || []).find(x => x.name.toLowerCase() === $('#l-name').value.trim().toLowerCase()); if (g) $('#l-low').value = g.lowWins ? '1' : '0'; });

// ---------- game night ----------
let lastNight = null;
$('#i-host').innerHTML = BUDDIES.map(b => `<option>${esc(b)}</option>`).join('');
let invGames = new Set();
function renderInvGames() { $('#i-games').innerHTML = gameNames().map(n => `<button type="button" class="chip" aria-pressed="${invGames.has(n)}" data-ig="${esc(n)}">${esc(n)}</button>`).join(''); }
$('#i-games').addEventListener('click', e => { const c = e.target.closest('[data-ig]'); if (!c) return; const n = c.dataset.ig; invGames.has(n) ? invGames.delete(n) : invGames.add(n); renderInvGames(); });
const siteUrl = () => CFG.siteUrl || location.href.split('#')[0];
function inviteText(n) {
  return `Board game night! ${niceDay(n.date)} at ${niceTime(n.time)}` + (n.host ? `, hosted by ${n.host}` : '') + (n.place ? ` at ${n.place}` : '') + '.' +
    (n.games.length ? `\nWe might play ${n.games.join(', ')}.` : '') + (n.note ? `\n${n.note}` : '') + `\nSay if you're in: ${siteUrl()}#home`;
}
const stamp = (d, t, addH = 0) => { const dt = parseDay(d); const [h, m] = t.split(':').map(Number); dt.setHours(h + addH, m); return `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}T${pad2(dt.getHours())}${pad2(dt.getMinutes())}00`; };
function gcalUrl(n) {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: 'Board Game Buddies game night', dates: `${stamp(n.date, n.time)}/${stamp(n.date, n.time, 3)}`, ctz: 'America/Los_Angeles', details: inviteText(n), location: n.place || '' });
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}
function showInvite(n) {
  lastNight = n; $('#inv-out').hidden = false; $('#inv-text').textContent = inviteText(n); $('#inv-gcal').href = gcalUrl(n);
  $('#inv-share').hidden = !navigator.share; $('#inv-out').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('#inv-form').addEventListener('submit', async e => {
  e.preventDefault();
  const night = { id: newId(), date: $('#i-date').value, time: $('#i-time').value, host: $('#i-host').value, place: $('#i-place').value.trim(), games: [...invGames], note: $('#i-note').value.trim(), rsvps: {} };
  try { await save('SAVE_NIGHT', { night }); showInvite(night); } catch (err) { toast(err.message); }
});
$('#inv-copy').addEventListener('click', async () => {
  const text = $('#inv-text').textContent;
  try { await navigator.clipboard.writeText(text); toast('Invite copied'); }
  catch (e) { const r = document.createRange(); r.selectNodeContents($('#inv-text')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('Text selected. Copy it from here.'); }
});
$('#inv-share').addEventListener('click', () => { navigator.share({ title: 'Game night', text: $('#inv-text').textContent }).catch(() => {}); });
$('#inv-ics').addEventListener('click', () => {
  const n = lastNight; if (!n) return;
  const escI = s => s.replace(/[\\,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Board Game Buddies//EN', 'BEGIN:VEVENT', `UID:${n.id}@bgb`, `DTSTAMP:${stamp(today(), '00:00')}Z`,
    `DTSTART;TZID=America/Los_Angeles:${stamp(n.date, n.time)}`, `DTEND;TZID=America/Los_Angeles:${stamp(n.date, n.time, 3)}`,
    'SUMMARY:Board Game Buddies game night', `DESCRIPTION:${escI(inviteText(n))}`, `LOCATION:${escI(n.place || '')}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'game-night.ics'; a.click();
});
function renderNights() {
  const list = upcoming();
  $('#nights').innerHTML = list.length ? list.map(n => `<li><span><b>${esc(niceDay(n.date))}</b>, ${esc(niceTime(n.time))}${n.host ? ` · ${esc(n.host)} hosts` : ''}<br><span class="small muted">${Object.values(n.rsvps || {}).filter(v => v === 'in').length} in so far</span></span>
    <span class="row"><button data-reinvite="${esc(n.id)}">Invite text</button><button class="ghost danger" data-delnight="${esc(n.id)}">Cancel</button></span></li>`).join('')
    : `<li class="muted">No game nights planned yet.</li>`;
}
$('#nights').addEventListener('click', async e => {
  const r = e.target.closest('[data-reinvite]'); if (r) { showInvite(data.nights.find(n => n.id === r.dataset.reinvite)); return; }
  const d = e.target.closest('[data-delnight]'); if (!d) return;
  if (!await ask('Cancel this game night?', 'It comes off the site. Anyone you already invited still has the old message.', { ok: 'Cancel it' })) return;
  try { await save('DELETE_NIGHT', { id: d.dataset.delnight }); } catch (err) { toast(err.message); }
});

// ---------- records ----------
function renderRecords() {
  const sel = $('#r-game'); const prev = sel.value || 'all';
  const names = gameNames().filter(n => data.games.some(g => g.game === n));
  sel.innerHTML = `<option value="all">All games</option>` + names.map(n => `<option>${esc(n)}</option>`).join('');
  sel.value = names.includes(prev) ? prev : 'all';
  const gs = sortedGames().filter(g => sel.value === 'all' || g.game === sel.value);
  const body = $('#r-body');
  const samples = data.games.some(g => String(g.id).startsWith('sample-'));
  if (!gs.length) {
    body.innerHTML = `<div class="card"><h3>No games saved yet</h3><p>Finish a game in Play, or log one you already scored.</p>${API ? '' : '<p style="margin-top:12px"><button id="r-sample">Show sample games</button></p>'}</div>`;
    return;
  }
  const wins = {}, played = {};
  gs.forEach(g => { ranked(g).forEach(p => { played[p.name] = (played[p.name] || 0) + 1; if (p.rank === 1) wins[p.name] = (wins[p.name] || 0) + 1; }); });
  const people = Object.keys(played).sort((a, b) => (wins[b] || 0) - (wins[a] || 0) || played[b] - played[a]);
  const maxW = Math.max(1, ...Object.values(wins));
  let html = samples ? `<p class="banner">These include sample games so you can see how Records looks. <button id="r-clear" class="ghost">Remove samples</button></p>` : '';
  html += `<div class="grid"><div class="card"><h3>Wins</h3><div class="bars" style="margin-top:12px">${people.map(p => `<div class="bar" style="--c:${colorOf(p)}"><span>${esc(p)}</span><span class="track"><span class="fill" style="display:block;width:${((wins[p] || 0) / maxW) * 100}%"></span></span><b>${wins[p] || 0}</b></div>`).join('')}</div>
    <p class="small">Out of ${gs.length} game${gs.length === 1 ? '' : 's'}. Win rate: ${people.map(p => `${esc(p)} ${Math.round(((wins[p] || 0) / played[p]) * 100)}%`).join(', ')}.</p></div>`;
  const perGame = sel.value === 'all' ? names : [sel.value];
  html += perGame.map(name => {
    const list = gs.filter(g => g.game === name); if (!list.length) return '';
    const low = list[0].lowWins; let best = null, margin = null;
    list.forEach(g => { const r = ranked(g); r.forEach(p => { if (p.rank === 1 && (!best || (low ? p.score < best.score : p.score > best.score))) best = { ...p, date: g.date }; });
      if (r.length > 1 && r[1].rank > 1) { const m = Math.abs(r[0].score - r[1].score); if (!margin || m > margin.m) margin = { m, name: r[0].name, date: g.date }; } });
    return `<div class="card"><h3>${esc(name)}</h3><p>${list.length} game${list.length === 1 ? '' : 's'} · ${low ? 'lowest' : 'highest'} total wins</p>
      ${best ? `<p style="margin-top:12px">Record winning score</p><div class="big" style="color:${colorOf(best.name)}">${best.score}</div><p>${esc(best.name)}, ${esc(shortDay(best.date))}</p>` : ''}
      ${margin ? `<p style="margin-top:12px">Biggest win: <b>${esc(margin.name)}</b> by ${margin.m} on ${esc(shortDay(margin.date))}</p>` : ''}</div>`;
  }).join('') + '</div>';
  html += `<section><h2>Every game</h2><ul class="list">${gs.map(g => `<li><span><b>${esc(g.game)}</b> · ${esc(shortDay(g.date))}<br><span class="small muted">${ranked(g).map(p => `${esc(p.name)} ${p.score}`).join(' · ')}</span></span>
    <span class="row"><span class="tag">${esc(winners(g).join(' & '))} won</span><button class="ghost danger" data-delgame="${esc(g.id)}" aria-label="Delete this game">Delete</button></span></li>`).join('')}</ul></section>`;
  body.innerHTML = html;
}
$('#r-game').addEventListener('change', renderRecords);
$('#r-body').addEventListener('click', async e => {
  if (e.target.id === 'r-sample') {
    const mk = (i, game, lowWins, date, scores) => ({ id: 'sample-' + i, game, lowWins, date, rounds: 6, players: BUDDIES.map((name, j) => ({ name, score: scores[j] })).filter(p => p.score != null) });
    [mk(1, 'Swoop', true, '2026-11-08', [125, 110, 135, 125, 115, 170]), mk(2, 'Flip 7', false, '2026-11-08', [212, 187, 140, 205, 96, 178]),
     mk(3, 'Swoop', true, '2026-11-22', [90, 145, 60, 130, 160, 105]), mk(4, 'Flip 7', false, '2026-11-22', [165, 230, 201, 150, 188, null]),
     mk(5, 'Swoop', true, '2026-12-06', [140, 75, 120, 95, 85, 130])].forEach(g => localApply('SAVE_GAME', { game: g }));
    ls.set('bgb-demo', data); renderAll(); return;
  }
  if (e.target.id === 'r-clear') { data.games = data.games.filter(g => !String(g.id).startsWith('sample-')); ls.set('bgb-demo', data); renderAll(); return; }
  const d = e.target.closest('[data-delgame]'); if (!d) return;
  if (!await ask('Delete this game?', 'It comes off the records for everyone.', { ok: 'Delete' })) return;
  try { await save('DELETE_GAME', { id: d.dataset.delgame }); } catch (err) { toast(err.message); }
});

// ---------- routing ----------
const VIEWS = ['home', 'play', 'invite', 'records'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  VIEWS.forEach(x => { $('#v-' + x).hidden = x !== v; });
  document.querySelectorAll('.tabs a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + v ? 'page' : 'false'));
  if (v === 'play') showPlay();
}
function renderAll() { renderHome(); renderLaunchers(); renderInvGames(); renderNights(); renderRecords(); }
window.addEventListener('hashchange', route);
$('#i-date').value = today();
$('#mode').textContent = API ? 'Shared records' : 'Preview mode';
if (!API) { const b = $('#banner'); b.hidden = false; b.textContent = 'Preview mode: games and game nights save only in this browser. Once the shared Google Sheet is connected, all six of you see the same records.'; }
route(); renderAll();
load().then(() => { renderAll(); route(); });
$('#banner').addEventListener('click', e => { if (e.target.id === 'unlock') load().then(() => { renderAll(); route(); }); });
}
