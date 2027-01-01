{
// ================= setup =================
const SB_URL = 'https://knutedfphxyyeveiqmha.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtudXRlZGZwaHh5eWV2ZWlxbWhhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2NzM2MzAsImV4cCI6MjExMzI0OTYzMH0.lOceQNrv6Ot8LYLIkbdyUNB8CJsJ588bC_QIjmRiCBg';
const sb = supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
const COLORS = ['#ffd23f', '#ff6fb5', '#5cc8ff', '#7ef29a', '#ff8f3f', '#b79cff', '#ff5d5d', '#ffffff', '#3df5e8', '#d4ff3a', '#ffb3d9', '#9ad0ff'];
const MODES = {
  mix: { name: 'Mix', ic: '🎲', bg: '#2ee6a8' },
  who: { name: 'Qui écoute\u00a0?', ic: '👀', bg: '#ff5e7e' },
  blind: { name: 'Blind test', ic: '⚡', bg: '#4da3ff' },
  playlist: { name: 'Playlist mystère', ic: '🕵️', bg: '#ffb547' },
  year: { name: 'C\'est sorti quand\u00a0?', ic: '📅', bg: '#b98cff' },
  intrus: { name: 'L\'intrus', ic: '🕵️', bg: '#ffb547' },
  cover: { name: 'Pochette floutée', ic: '🖼️', bg: '#4fd8e8' },
};
const RULES = { who: 'Un son joue. Trouve dans quelle playlist il est. Ça peut être plusieurs personnes.', blind: 'Un son joue. Trouve lequel c\'est parmi 4, le plus vite possible.', year: 'Un son joue. Devine l\'année où il est sorti.', playlist: '4 sons d\'une même playlist défilent. Devine à qui elle est.', intrus: '5 sons défilent : 4 viennent de la playlist d\'un même pote, 1 vient d\'un autre. Trouve l\'intrus.', cover: 'La pochette se dévoile petit à petit, puis le son arrive. Trouve le titre.' };
const GENRES = { all: ['🎧', 'Tous les styles'], pop: ['🎤', 'Pop'], rap: ['🔥', 'Rap'], rnb: ['💜', 'R&B'], fr: ['🥖', 'Chanson française'], rock: ['🎸', 'Rock'], electro: ['🎛️', 'Électro'], latino: ['💃', 'Latino'], afro: ['🌍', 'Afro'], kpop: ['🫰', 'K-pop'], y80: ['🕺', 'Années 80'], y90: ['📼', 'Années 90'], y00: ['💿', 'Années 2000'], y10: ['📱', 'Années 2010'] };
const genreOf = (st) => (GENRES[st?.genre] ? st.genre : 'all');
const HALVES = 2; // 50/50 per game
const MAX_PLAYERS = 20;
const MAX_ROUNDS = 120;
const REVEAL_MS = 7000;
const VER = 44; // same number as version.json
const LEAD_MS = 5200;
const FIRST_MS = 11200; // the first time a mode shows up: 8 s to read the rule, nobody has to confirm anything
const COVER_SOUND = 0.3; // Pochette floutée: the music comes in after 30% of the time
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SLOT = 'or' + ((new URLSearchParams(location.search).get('slot') || '').replace(/\W/g, '')) + ':';
const store = {
  get(k) { try { return localStorage.getItem(SLOT + k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(SLOT + k) : localStorage.setItem(SLOT + k, v); } catch { } },
};
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
let myAvatar = store.get('avatar');
let pid = store.get('pid');
if (!pid) { pid = uuid(); store.set('pid', pid); }

const S = { lag: 0.06, screen: 'home', code: null, room: null, players: [], votes: [], isHost: false, offset: 0, channel: null, poll: null, lastKey: '', myVotes: {}, revealing: false, advancing: false, mineKey: null, muted: store.get('muted') === '1' };
{ const v = parseFloat(store.get('lag')); if (v >= 0 && v <= 0.5) S.lag = v; }
const now = () => Date.now() + S.offset;
const color = (p) => COLORS[(p?.color ?? 0) % COLORS.length];
const initial = (n) => esc((n || '?').trim().charAt(0).toUpperCase());
const AV = {}; // player id -> { v, url } : profile photos, loaded once
const av = (p, cls = '') => { const u = p?.id === pid ? (myAvatar || AV[p?.id]?.url) : AV[p?.id]?.url; return `<span class="av ${cls}" style="background:${color(p)}">${u && /^data:image\/jpeg;base64,/.test(u) ? `<img src="${u}" alt="">` : initial(p?.name)}</span>`; };
// a phone that locks or changes network drops out for a few seconds: that is not "gone"
const offFor = (id) => (id === pid || !S.online || !S.online.size || S.online.has(id) ? 0 : Date.now() - (S.left?.[id] ?? S.firstSeen?.[id] ?? S.subAt ?? Date.now()));
const online = (id) => offFor(id) < 10000; // counts for the votes
const around = (id) => offFor(id) < 180000; // counts for the start of a game
const byId = (id) => S.players.find((p) => p.id === id);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NM = {}; // id -> name, kept even after a player leaves
const nameOf = (id) => byId(id)?.name || NM[id];
const names = (ids) => ids.map(nameOf).filter(Boolean).map(esc).join(', ');

// Same song = same title + same main artist, whatever the album or version.
const cleanTitle = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, ' ')
  .replace(/\s[-–—]\s.*$/, '')
  .replace(/\s(feat\.?|ft\.?|featuring)\s.*$/, '')
  .replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, '') || String(s || '').toLowerCase().trim(); // every alphabet counts, not just a-z
const mainArtist = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .split(/,|&|\s(?:feat\.?|ft\.?|featuring|x|×|and|et|with)\s/)[0].replace(/[^\p{L}\p{N}]+/gu, '');
const songKey = (t) => cleanTitle(t.title) + '|' + mainArtist(t.artist);
const shortTitle = (s) => String(s || '').replace(/\s*[\(\[](feat|ft|with|from)[^\)\]]*[\)\]]/gi, '').trim();

const setHTML = (el, h) => { if (el._h !== h) { el.innerHTML = h; el._h = h; } };
function keyed(box, items, key, html, onEnter) {
  const seen = new Set();
  items.forEach((it, i) => {
    const k = key(it); seen.add(k);
    let el = box.querySelector(`:scope > [data-k="${k}"]`);
    if (!el) { el = document.createElement('div'); el.className = 'kr enter'; el.dataset.k = k; if (onEnter) onEnter(el, i); }
    const h = html(it, i);
    if (el._h !== h) { el.innerHTML = h; el._h = h; }
    if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
  });
  [...box.children].forEach((c) => { if (!seen.has(c.dataset.k)) c.remove(); });
}
const stagger = (el, i) => el.style.setProperty('--d', Math.round(Math.min(260, 300 * (1 - Math.pow(0.82, i)))) + 'ms');

function show(name) {
  if (S.screen === name) return;
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === 's-' + name));
  S.screen = name;
  window.scrollTo(0, 0);
}
function setMode(m) { if (document.body.dataset.mode !== m) document.body.dataset.mode = m; }
let toastT;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600);
}
function setErr(id, msg) { const e = $(id); if (!e) return; e.classList.remove('on'); void e.offsetWidth; e.textContent = msg || ''; e.classList.toggle('on', !!msg); }
const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch { } };

// ================= clock =================
async function syncClock() {
  let best = null;
  for (let i = 0; i < 7; i++) {
    const a = Date.now();
    const { data, error } = await sb.rpc('server_now');
    const b = Date.now();
    if (error || typeof data !== 'number') continue;
    if (!best || b - a < best.rtt) best = { rtt: b - a, off: data - (a + b) / 2 };
  }
  if (best) { S.offset = best.off; S.synced = true; } else { clearTimeout(S.clkT); S.clkT = setTimeout(syncClock, 2500); }
}

// ================= sound effects =================
let ac = null;
function sfx(type) {
  if (S.muted || !ac) return;
  try {
    if (ac.state === 'suspended') ac.resume();
    const seq = { tick: [[760, .07]], pop: [[620, .05], [930, .06]], good: [[660, .09], [880, .09], [1320, .22]], bad: [[300, .12], [220, .26]], win: [[523, .12], [659, .12], [784, .12], [1047, .4]], card: [[990, .05]] }[type];
    let t = ac.currentTime + .01;
    for (const [f, l] of seq) {
      const o = ac.createOscillator(); const g = ac.createGain();
      o.type = type === 'bad' ? 'square' : 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(type === 'bad' ? .05 : .13, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + l);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + l + .03); t += l * .85;
    }
  } catch { }
}

// ================= music =================
// two decks: one plays the current song, the other preloads the next one
const decks = [new Audio(), new Audio()];
decks.forEach((a) => { a.preload = 'auto'; a.setAttribute('playsinline', ''); a.muted = S.muted; a.addEventListener('error', () => onAudioError(a)); a.addEventListener('playing', () => onPlaying(a)); });
let cur = 0;
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
let unlocked = false;
let playTimer = null;
function unlock() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { } }
  if (ac && ac.state === 'suspended') ac.resume();
  if (unlocked) return;
  unlocked = true;
  decks.forEach((a) => {
    if (a.dataset.src) return;
    try { a.src = SILENT; const p = a.play(); if (p) p.then(() => a.pause()).catch(() => { unlocked = false; }); } catch { unlocked = false; }
  });
}
['pointerdown', 'touchend', 'click'].forEach((e) => document.addEventListener(e, unlock, { capture: true, passive: true }));
const wantsAudio = () => (S.room?.settings?.audio !== 'host') || S.isHost;
// Deezer previews are kept as "dz:<id>": their real address only lives 15 minutes, so it is asked just before playing
const dzUrls = new Map(); // id -> { url, at } or { job }
function dzGet(ids) {
  const need = [...new Set(ids)].filter((id) => { const c = dzUrls.get(id); return !c || (!c.job && Date.now() - c.at > 8 * 60e3); });
  for (let i = 0; i < need.length; i += 10) {
    const part = need.slice(i, i + 10);
    const job = sb.functions.invoke('playlist', { body: { fresh: part } })
      .then(({ data }) => data?.urls || {}, () => ({}))
      .then((urls) => { part.forEach((id) => { if (urls[id]) dzUrls.set(id, { url: urls[id], at: Date.now() }); else dzUrls.delete(id); }); });
    part.forEach((id) => dzUrls.set(id, { job }));
  }
}
const dzId = (src) => (String(src || '').startsWith('dz:') ? src.slice(3) : null);
async function dzUrl(id) { dzGet([id]); const c = dzUrls.get(id); if (c?.job) await c.job; return dzUrls.get(id)?.url || null; }
// Deezer lists some songs whose preview is empty: they are found before the game, or the round would be silent
async function liveOnly(list) {
  const id = (t) => dzId(t.preview); const ids = [...new Set(list.map(id).filter(Boolean))];
  for (let turn = 0; turn < 2; turn++) {
    const ask = ids.filter((x) => !dzUrls.get(x)?.url); if (!ask.length) break;
    if (turn) await new Promise((ok) => setTimeout(ok, 1200)); // the second time is for a busy server
    for (let i = 0; i < ask.length; i += 30) { const part = ask.slice(i, i + 30); dzGet(part); await Promise.all(part.map((x) => dzUrls.get(x)?.job)); }
  }
  return list.filter((t) => t.preview && (!id(t) || dzUrls.get(id(t))?.url));
}
const warm = (list) => { const ids = (list || []).map(dzId).filter(Boolean); if (ids.length && wantsAudio()) dzGet(ids); };
// a deck whose address is still on its way remembers what to do once it is there
const whenReady = (a, job) => { if (!a.dataset.wait) return true; a.todo = job; return false; };
function setSrc(a, src) { if (a.dataset.src !== src) { a.dataset.src = src; a.dataset.retry = '0'; a.todo = null; openSrc(a); } }
function openSrc(a) {
  const src = a.dataset.src; const id = dzId(src);
  if (!id) { delete a.dataset.wait; a.src = src; a.load(); return; }
  a.dataset.wait = '1'; a.pause();
  dzUrl(id).then((url) => {
    if (a.dataset.src !== src) return; // another song took this deck in the meantime
    if (!url) { onAudioError(a); return; } // still waiting: the next try keeps the same job
    delete a.dataset.wait;
    const todo = a.todo; a.todo = null;
    a.src = url; a.load(); if (todo) todo();
  });
}
function preload(src) {
  if (!src || !wantsAudio()) return;
  if (decks.some((a) => a.dataset.src === src)) return;
  setSrc(decks[1 - cur], src);
}
// when the music starts: a little later for Pochette floutée (you first only see the blurred cover)
const audioT0 = (r) => (r.type === 'cover' ? r.t0 + Math.round(r.dur * COVER_SOUND) : r.t0);
function loadTrack(r) {
  clearTimeout(playTimer);
  if (!wantsAudio()) { decks.forEach((a) => a.pause()); return; }
  const src = r.track.preview;
  let idx = decks.findIndex((a) => a.dataset.src === src);
  if (idx < 0) { idx = 1 - cur; setSrc(decks[idx], src); }
  decks[1 - idx].pause(); S.sync = null;
  cur = idx;
  playTimer = setTimeout(() => startAt(r), Math.max(0, audioT0(r) - now() - S.lag * 1000));
  if (r.cards) warm(r.cards.map((c) => c.preview));
  getQueue().then((q) => { const nxt = q?.[r.i + 1]; if (nxt) setTimeout(() => preload(nxt.preview), 1500); });
}
function startAt(r) {
  if (!wantsAudio() || S.room?.round?.i !== r.i) return;
  const a = decks[cur];
  if (!S.clip && S.sync && !a.paused && a.currentTime > 0.1) return; // already playing: leave it alone
  if (!whenReady(a, () => { if (a === decks[cur] && S.room?.round?.phase === 'play') startAt(r); })) return;
  const el = (now() - audioT0(r)) / 1000; if (!S.clip) S.sync = { at: audioT0(r), pos: 0, clean: Math.abs(el + S.lag) < 0.15 };
  if (!S.clip) { try { const to = el > 0.25 ? Math.min(el + S.lag, 28) : 0; if (Math.abs(a.currentTime - to) > 0.05) a.currentTime = to; } catch { } } // a card's clip keeps its own position
  const p = a.play();
  if (p) p.then(() => $('unlock').classList.remove('on')).catch((e) => { if (e?.name === 'NotAllowedError') $('unlock').classList.add('on'); });
}
function onPlaying(a) { if (a === decks[cur]) keepSync(); }
// S.sync = { at, pos }: at the time "at" of the game, the song must be at "pos" seconds
// A song that plays is never touched: on a real phone every correction can be heard. Instead, each phone learns how late
// it starts (S.lag) and presses play that much earlier next time. One single jump, only if it is really off (slow network).
function keepSync() {
  const y = S.sync; const a = decks[cur];
  if (!y || y.done || !S.synced || a.paused || a.seeking || a.readyState < 3 || a.dataset.src === SILENT) return;
  const exp = y.pos + (now() - y.at) / 1000;
  if (exp > (a.duration || 30) - 1.5) { y.done = true; return; }
  if (exp < 0.3) return;
  y.d = y.d || []; y.d.push(exp - a.currentTime); if (y.d.length < 5) return;
  const d = y.d.sort((m, n) => m - n)[2]; y.d = []; S.drift = d; // the middle of several measures, one alone is not precise
  if (!y.jumped && y.clean && Math.abs(d) < 0.8) { S.lag = Math.max(0, Math.min(0.5, S.lag + d * 0.7)); store.set('lag', S.lag.toFixed(3)); }
  if (y.jumped || Math.abs(d) < 0.35) { y.done = true; return; }
  y.jumped = true; try { a.currentTime = exp + 0.12; } catch { }
}
setInterval(keepSync, 200);
function onAudioError(a) {
  if (!a.dataset.src || a.dataset.src === SILENT) return;
  const r = S.room?.round;
  if (+a.dataset.retry < 6) {
    a.dataset.retry = +a.dataset.retry + 1;
    const src = a.dataset.src; const todo = a.todo;
    setTimeout(() => {
      if (a.dataset.src !== src) return;
      if (dzId(src)) dzUrls.delete(dzId(src)); // the address may be too old: ask for a new one
      openSrc(a); a.todo = todo;
      if (r && a === decks[cur] && r.phase === 'play' && !S.clip && now() >= audioT0(r)) startAt(r);
    }, 350 * a.dataset.retry);
  } else if (a === decks[cur]) toast('Cet extrait ne veut pas charger 😕');
}
function stopAudio() { S.sync = null; clearTimeout(playTimer); decks.forEach((a) => { a.todo = null; a.pause(); }); }
function playClip(src, at) { // at = when this clip starts on the clock of the game; without it, only this phone plays it
  if (!wantsAudio() || !src) return;
  const sy = at ? { at, pos: 6 } : null; S.sync = sy;
  let idx = decks.findIndex((a) => a.dataset.src === src);
  if (idx < 0) { idx = 1 - cur; setSrc(decks[idx], src); }
  if (idx !== cur) { decks[cur].pause(); cur = idx; }
  const a = decks[cur];
  if (!whenReady(a, () => { if (a === decks[cur]) playClip(src, at); })) return;
  try { a.currentTime = at ? Math.max(6, Math.min(27, 6 + (now() - at) / 1000)) : 6; } catch { }
  const p = a.play(); if (p) p.catch(() => { });
}
function ambient(url) {
  const c = $('ambCover');
  if (url) { c.style.backgroundImage = `url("${String(url).replace(/"/g, '')}")`; c.classList.add('on'); } else c.classList.remove('on');
}
$('unlockBtn').onclick = () => { $('unlock').classList.remove('on'); const r = S.room?.round; if (r) startAt(r); };
function setMuted(m) {
  S.muted = m; store.set('muted', m ? '1' : null);
  decks.forEach((a) => (a.muted = m));
  $('pMute').textContent = m ? '🔇' : '🔊';
}
$('pMute').onclick = () => setMuted(!S.muted);
setMuted(S.muted);

let wake = null;
async function keepAwake(on) {
  try {
    if (on && !wake && 'wakeLock' in navigator && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => (wake = null)); }
    if (!on && wake) { await wake.release(); wake = null; }
  } catch { }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !S.code) return;
  syncClock().then(() => { refreshRoom(); refreshPlayers(); });
  if (S.channel && S.channel.state !== 'joined') subscribe();
  const r = S.room?.round;
  keepAwake(true);
  if (r && r.phase === 'play' && now() > audioT0(r) && wantsAudio()) startAt(r);
});

// ================= data =================
// the server numbers every change: an answer that arrives late never takes the screen back in time
function setRoom(data) {
  const o = S.room;
  if (o && o.code === data.code && data.rev != null && o.rev != null && Number(data.rev) < Number(o.rev)) return;
  S.room = data; onRoom();
}
async function refreshRoom() {
  const code = S.code; if (!code) return;
  const { data, error } = await sb.from('rooms').select('code,host_id,settings,status,round,queue_len,qv,rev').eq('code', code).maybeSingle();
  if (error || S.code !== code) return;
  if (!data) { toast('Cette partie n\'existe plus'); return exitRoom(); }
  setRoom(data);
}
async function refreshPlayers() {
  const code = S.code; if (!code) return;
  const my = S.pAsk = (S.pAsk || 0) + 1;
  const { data, error } = await sb.from('players').select('id,name,color,playlist,score,last_gain,joined_at,avatar_v,streak,jokers,stats').eq('room_code', code).order('joined_at');
  if (error || S.code !== code || my < (S.pGot || 0)) return;
  S.pGot = my; S.players = data;
  data.forEach((p) => { NM[p.id] = p.name; S.firstSeen[p.id] ??= Date.now(); });
  loadAvatars();
  if (!data.some((p) => p.id === pid)) { toast('Tu n\'es plus dans la partie'); return exitRoom(); }
  render();
}
async function loadAvatars() {
  const need = S.players.filter((p) => p.avatar_v && AV[p.id]?.v !== p.avatar_v).map((p) => p.id);
  if (!need.length || S.loadingAv) return;
  S.loadingAv = true;
  try {
    const { data } = await sb.from('players').select('id,avatar,avatar_v').in('id', need);
    (data || []).forEach((r) => { AV[r.id] = { v: r.avatar_v, url: r.avatar }; });
  } finally { S.loadingAv = false; }
  render();
}
async function refreshVotes() {
  const r = S.room?.round; const code = S.code;
  if (!r || r.i == null) { S.votes = []; return; }
  const my = S.vAsk = (S.vAsk || 0) + 1;
  const { data, error } = await sb.from('votes').select('player_id,guesses,voted_at,joker,bluff').eq('room_code', code).eq('round_idx', r.i);
  const now2 = S.room?.round;
  if (error || S.code !== code || now2?.i !== r.i || now2.g !== r.g || my < (S.vGot || 0)) return;
  S.vGot = my; S.votes = data;
  const mine = data.find((v) => v.player_id === pid); const mv = S.myVotes[r.i];
  if (mine && mv && !mv.sent && !mv.sending) { Object.assign(mv, { sel: mine.guesses || [], sent: true, joker: !!mine.joker, half: !!mine.bluff }); if (now2.phase === 'play' && S.screen === 'play') renderPlay(false); } // the app was reopened: my answer is still there
  if (now2.phase === 'play') renderVoted();
}
let plT, vT;
function subscribe() {
  if (S.channel) sb.removeChannel(S.channel);
  const ch = sb.channel('room-' + S.code, { config: { presence: { key: pid } } });
  S.channel = ch; if (S.subFor !== S.code) { S.subFor = S.code; S.subAt = Date.now(); S.left = {}; S.seenOn = new Set(); }
  S.online = new Set();
  ch.on('presence', { event: 'sync' }, () => { const next = new Set(Object.keys(ch.presenceState())); S.left = S.left || {}; (S.seenOn || new Set()).forEach((id) => { if (!next.has(id) && !S.left[id]) S.left[id] = Date.now(); }); next.forEach((id) => delete S.left[id]); S.seenOn = new Set([...(S.seenOn || []), ...next]); S.online = next; if (S.room?.status === 'lobby') renderLobby(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: 'code=eq.' + S.code }, (p) => { if (p.new && p.new.code === S.code) setRoom(p.new); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: 'room_code=eq.' + S.code }, () => { clearTimeout(plT); plT = setTimeout(refreshPlayers, 120); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'votes', filter: 'room_code=eq.' + S.code }, () => { clearTimeout(vT); vT = setTimeout(refreshVotes, 90); })
    .subscribe((st) => {
      if (st === 'SUBSCRIBED') { ch.track({ at: Date.now() }); if (S.wasDown) { S.wasDown = false; refreshRoom(); refreshPlayers(); refreshVotes(); } }
      if ((st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') && S.channel === ch && S.code) { S.wasDown = true; clearTimeout(S.reT); S.reT = setTimeout(() => { if (S.channel === ch && S.code) subscribe(); }, 2000); }
    });
  clearInterval(S.poll);
  // safety net in case a live update gets lost; live updates do the real work
  S.poll = setInterval(() => { if (!S.code) return; refreshRoom(); refreshPlayers(); if (S.room?.status === 'playing') refreshVotes(); }, 3500);
}
async function enterRoom(code) {
  S.code = code; store.set('room', code);
  Object.assign(S, { room: null, players: [], gid: null, firstSeen: {}, seenModes: [], pGot: 0, pAsk: 0, vGot: 0, vAsk: 0, subFor: null, lastKey: '', mineKey: null, revealing: false, advancing: false, revealDrawn: null, endKey: '', revealingFor: null, advancingFor: null, votes: [], myVotes: {}, online: null, hostGone: 0, hostKnown: false, clip: false, final: null, queue: null, qv: 0, setKey: null, miss: {} });
  $('lFoot')._h = null; $('lMode')._h = null; $('meCard')._h = null;
  guard();
  await syncClock();
  await refreshRoom();
  if (!S.code) return;
  await refreshPlayers();
  if (S.code !== code) return;
  subscribe();
}
function exitRoom() {
  if (S.channel) sb.removeChannel(S.channel);
  clearInterval(S.poll); clearTimeout(plT); clearTimeout(vT); clearTimeout(S.reT);
  stopAudio(); keepAwake(false); closeSheet();
  $('unlock').classList.remove('on');
  Object.assign(S, { code: null, room: null, players: [], votes: [], channel: null, online: null, isHost: false, lastKey: '', mineKey: null, revealingFor: null, advancingFor: null, revealDrawn: null, endKey: '', hostGone: 0, hostKnown: false, clip: false, queue: null, qv: 0 });
  ambient(null);
  store.set('room', null);
  setMode('home');
  show('home');
}

// ================= home / create / join =================
const settings = { mode: 'mix', genre: 'all', per: 10, time: 20, audio: 'all' };
try { Object.assign(settings, JSON.parse(store.get('settings') || '{}')); } catch { }
if (settings.mode === 'playlist') settings.mode = 'intrus'; // Playlist mystère was replaced by L'intrus
if (settings.mode !== 'mix' && !MODES[settings.mode]) settings.mode = 'mix';
if (!GENRES[settings.genre]) settings.genre = 'all';
const genreHTML = (on) => Object.entries(GENRES).map(([k, [ic, n]]) => `<button type="button" class="gchip${k === on ? ' on' : ''}" data-g="${k}" aria-pressed="${k === on}">${ic} ${esc(n)}</button>`).join('');
const genreHint = (g) => (g === 'all' ? 'Le jeu pioche dans vos playlists, tous styles confondus.' : 'Le jeu prend d\'abord vos sons dans ce style, puis complète avec des hits. Pas besoin de playlist.');
const pickChip = (box, b) => box.querySelectorAll('.gchip').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
$('genres').innerHTML = genreHTML(settings.genre); $('gHint').textContent = genreHint(settings.genre);
$('genres').addEventListener('click', (e) => { const b = e.target.closest('.gchip'); if (!b) return; settings.genre = b.dataset.g; pickChip($('genres'), b); $('gHint').textContent = genreHint(settings.genre); buzz(8); });
// reflect saved settings on the create screen
document.querySelectorAll('#modes .mode').forEach((x) => x.classList.toggle('on', x.dataset.v === settings.mode));
document.querySelectorAll('#s-create .seg').forEach((seg) => seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === String(settings[seg.dataset.set]))));
function placePill(seg) {
  let pill = seg.querySelector('.pill');
  if (!pill) { pill = document.createElement('span'); pill.className = 'pill'; seg.prepend(pill); }
  const on = seg.querySelector('button.on'); if (!on) return;
  pill.style.width = on.offsetWidth + 'px';
  pill.style.transform = `translateX(${on.offsetLeft}px)`;
}
function perHint() { $('perHint').textContent = `À 4 joueurs, ça fait ${settings.per * 4} manches.`; }
document.querySelectorAll('.seg').forEach((seg) => {
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    const k = seg.dataset.set; settings[k] = k === 'audio' ? b.dataset.v : +b.dataset.v;
    placePill(seg); perHint(); buzz(8);
  });
});
$('modes').addEventListener('click', (e) => {
  const b = e.target.closest('.mode'); if (!b) return;
  document.querySelectorAll('#modes .mode').forEach((x) => x.classList.toggle('on', x === b));
  settings.mode = b.dataset.v; buzz(10);
});
addEventListener('resize', () => document.querySelectorAll('.seg').forEach(placePill));
perHint();
$('cName').value = $('jName').value = store.get('name') || '';
$('goCreate').onclick = () => { setErr('cErr'); show('create'); guard(); requestAnimationFrame(() => document.querySelectorAll('#s-create .seg').forEach(placePill)); };
$('goJoin').onclick = () => { setErr('jErr'); show('join'); guard(); };
$('cName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('doCreate').click(); });
['jCode', 'jName'].forEach((id) => $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') $('doJoin').click(); }));
document.querySelectorAll('[data-back]').forEach((b) => (b.onclick = () => show('home')));
$('jCode').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const busy = (btn, on, label) => { if (!btn) return; btn.disabled = on; if (label) btn.innerHTML = label; };

$('doCreate').onclick = async () => {
  const name = $('cName').value.trim();
  if (!name) return setErr('cErr', 'Mets ton prénom');
  setErr('cErr'); store.set('name', name);
  const btn = $('doCreate'); busy(btn, true, '<span class="spinner"></span>');
  sb.rpc('cleanup_old_rooms').then(() => { }, () => { });
  try {
    let code = null;
    for (let i = 0; i < 6 && !code; i++) {
      const c = Array.from({ length: 4 }, () => LETTERS[Math.random() * LETTERS.length | 0]).join('');
      const { error } = await sb.from('rooms').insert({ code: c, host_id: pid, settings: { ...settings, owner: pid } });
      if (!error) code = c; else if (error.code !== '23505') throw error;
    }
    if (!code) throw new Error('code');
    store.set('settings', JSON.stringify(settings));
    const { error } = await sb.from('players').upsert({ id: pid, room_code: code, name, color: 0, playlist: null, tracks: null, score: 0, last_gain: 0, joined_at: new Date().toISOString(), avatar: myAvatar, avatar_v: myAvatar ? Date.now() : null });
    if (error) throw error;
    await enterRoom(code); autoList();
  } catch (e) {
    console.error(e); setErr('cErr', 'Impossible de créer la partie. Vérifie ta connexion et réessaie.');
  } finally { busy(btn, false, 'Créer la partie'); }
};

$('doJoin').onclick = async () => {
  const code = $('jCode').value.trim().toUpperCase();
  const name = $('jName').value.trim();
  if (code.length !== 4) return setErr('jErr', 'Le code fait 4 lettres');
  if (!name) return setErr('jErr', 'Mets ton prénom');
  setErr('jErr'); store.set('name', name);
  const btn = $('doJoin'); busy(btn, true, '<span class="spinner"></span>');
  try {
    const { data: room, error: re } = await sb.from('rooms').select('code,status').eq('code', code).maybeSingle();
    if (re) throw re;
    if (!room) return setErr('jErr', 'Aucune partie avec ce code');
    const { data: ps, error: pe } = await sb.from('players').select('id,color,name').eq('room_code', code);
    if (pe) throw pe;
    const me = ps.find((p) => p.id === pid);
    const twin = !me && ps.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (twin) { // same person on another browser or from the home screen icon: take the same seat back, with the points
      openSheet(`<h3>${esc(twin.name)} est déjà dans la partie</h3><p>C'est toi ? Reprends ta place, avec tes points et ta playlist. Sinon, choisis un autre prénom.</p><button class="btn main" id="shMe">C'est moi, reprendre ma place</button>`, (b) => {
        b.querySelector('#shMe').onclick = async () => { closeSheet(); pid = twin.id; store.set('pid', pid); await enterRoom(code); };
      });
      return;
    }
    if (ps.length >= MAX_PLAYERS && !me) return setErr('jErr', `La partie est pleine (${MAX_PLAYERS} joueurs max)`);
    if (me) {
      await sb.from('players').update(myAvatar ? { name, avatar: myAvatar, avatar_v: Date.now() } : { name }).eq('id', pid);
    } else {
      const used = new Set(ps.map((p) => p.color));
      let c = 0; while (used.has(c) && c < COLORS.length) c++;
      const { error } = await sb.from('players').upsert({ id: pid, room_code: code, name, color: c % COLORS.length, playlist: null, tracks: null, score: 0, last_gain: 0, joined_at: new Date().toISOString(), avatar: myAvatar, avatar_v: myAvatar ? Date.now() : null });
      if (error) throw error;
    }
    await enterRoom(code); autoList();
    if (!me && S.code && S.room?.status === 'playing') toast('Tu rejoins en cours de route, bonne chance !');
  } catch (e) {
    console.error(e); setErr('jErr', 'Impossible de rejoindre. Vérifie ta connexion et réessaie.');
  } finally { busy(btn, false, 'Rejoindre'); }
};

// ================= sheet (confirmations) =================
function openSheet(html, bind) {
  $('shBody').innerHTML = `${html}<button class="btn ghost" data-close>${'Annuler'}</button>`;
  const sh = $('sheet'); sh.classList.add('on'); sh.setAttribute('aria-hidden', 'false');
  S.picking = false;
  if (bind) bind($('shBody'));
  buzz(8);
}
function closeSheet() { S.picking = false; if (document.activeElement?.id === 'mkQ') document.activeElement.blur(); const sh = $('sheet'); sh.classList.remove('on'); sh.setAttribute('aria-hidden', 'true'); }
$('sheet').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

// ================= leaving =================
function askLeave() {
  if (!S.code || !S.room) return;
  const st = S.room.status;
  const others = S.players.filter((p) => p.id !== pid);
  let sub = st === 'lobby' ? 'Ta playlist sera retirée de la salle.' : st === 'ended' ? '' : 'Tu perds tes points.';
  if (S.isHost && others.length) sub += (sub ? ' ' : '') + 'Quelqu\'un d\'autre sera l\'hôte en ton absence, et tu reprends la main si tu reviens.';
  const stop = S.isHost && st === 'playing' ? '<button class="btn ghost" id="shStop">Arrêter la partie pour tout le monde</button>'
    : S.isHost && st === 'preparing' ? '<button class="btn ghost" id="shStop">Annuler et revenir à la salle</button>' : '';
  openSheet(`<h3>Quitter la partie ?</h3>${sub ? `<p>${sub}</p>` : ''}<button class="btn danger" id="shLeave">Quitter</button>${stop}`, (b) => {
    b.querySelector('#shLeave').onclick = leaveRoom;
    const s = b.querySelector('#shStop'); if (s) s.onclick = stopGame;
  });
}
async function leaveRoom() {
  const code = S.code; if (!code) return;
  const wasHost = S.room?.host_id === pid; const status = S.room?.status;
  const others = S.players.filter((p) => p.id !== pid);
  const next = others.find((p) => online(p.id)) || others[0];
  exitRoom(); // the screen changes right away, the clean-up runs behind
  toast('Tu as quitté la partie');
  try {
    if (wasHost && status === 'preparing') await sb.from('rooms').update({ status: 'lobby', round: null, queue: null, queue_len: 0 }).eq('code', code).eq('status', 'preparing');
    await sb.from('players').delete().eq('id', pid).eq('room_code', code);
    if (wasHost && next) await sb.from('rooms').update({ host_id: next.id }).eq('code', code).eq('host_id', pid);
    if (!others.length) await sb.from('rooms').delete().eq('code', code); // last one out closes the room
  } catch (e) { console.error(e); }
}
async function stopGame() {
  closeSheet();
  const st = S.room?.status;
  if (st === 'preparing') { S.prepCancel = true; await sb.from('rooms').update({ status: 'lobby', round: null, queue: null, queue_len: 0 }).eq('code', S.code).eq('status', 'preparing'); }
  else if (st === 'playing') { stopAudio(); await sb.from('rooms').update({ status: 'ended' }).eq('code', S.code).eq('status', 'playing'); }
}
$('leave').onclick = askLeave;
document.querySelectorAll('[data-quit]').forEach((b) => (b.onclick = askLeave));

// ================= game settings (host, in the waiting room) =================
const SEGS = [
  ['per', 'Manches par joueur', [[5, '5'], [10, '10'], [15, '15'], [20, '20']]],
  ['time', 'Temps pour répondre', [[10, '10 s'], [15, '15 s'], [20, '20 s'], [30, '30 s']]],
  ['audio', 'Où joue le son', [['all', 'Tous les tels'], ['host', 'Mon tel seulement']]],
];
function openSettings() {
  if (!S.isHost || S.room?.status !== 'lobby') return;
  const cur = { mode: 'mix', genre: 'all', per: 10, time: 20, audio: 'all', ...(S.room.settings || {}) };
  const tiles = [...document.querySelectorAll('#modes .mode')].map((b) => b.outerHTML.replace(/ on"/, '"').replace('class="mode"', `class="mode${b.dataset.v === cur.mode ? ' on' : ''}"`)).join('');
  const segs = SEGS.map(([k, lab, opts]) => `<div class="opt"><span class="lab">${lab}</span><div class="seg" data-k="${k}">${opts.map(([v, t]) => `<button data-v="${v}" class="${String(cur[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>${k === 'per' ? '<p id="sHint"></p>' : ''}</div>`).join('');
  openSheet(`<h3>Réglages de la partie</h3><div class="opt"><span class="lab">Mode de jeu</span><div class="modes" id="sModes">${tiles}</div></div><div class="opt"><span class="lab">Style de musique</span><div class="genres" id="sGenres">${genreHTML(genreOf(cur))}</div><p id="sgHint">${genreHint(genreOf(cur))}</p></div>${segs}<button class="btn main" id="sSave">Valider</button>`, (box) => {
    const hint = () => { const n = Math.max(2, S.players.filter((p) => (genreOf(cur) !== 'all' || p.playlist) && around(p.id)).length); box.querySelector('#sHint').textContent = `À ${n} joueurs, ça fait ${Math.min(cur.per, Math.floor(MAX_ROUNDS / n)) * n} manches.`; };
    box.querySelectorAll('.seg').forEach((seg) => placePill(seg));
    requestAnimationFrame(() => box.querySelectorAll('.seg').forEach(placePill));
    hint();
    box.addEventListener('click', (e) => {
      const mode = e.target.closest('#sModes .mode');
      if (mode) { box.querySelectorAll('#sModes .mode').forEach((x) => x.classList.toggle('on', x === mode)); cur.mode = mode.dataset.v; buzz(10); return; }
      const g = e.target.closest('.gchip');
      if (g) { cur.genre = g.dataset.g; pickChip(box.querySelector('#sGenres'), g); box.querySelector('#sgHint').textContent = genreHint(cur.genre); hint(); buzz(8); return; }
      const b = e.target.closest('.seg button'); if (!b) return;
      const seg = b.closest('.seg'); const k = seg.dataset.k;
      seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      cur[k] = k === 'audio' ? b.dataset.v : +b.dataset.v; placePill(seg); hint(); buzz(8);
    });
    box.querySelector('#sSave').onclick = async (e) => {
      const btn = e.currentTarget; busy(btn, true, '<span class="spinner"></span>');
      const { mode, per, time, audio } = cur; const genre = genreOf(cur);
      Object.assign(settings, { mode, genre, per, time, audio }); store.set('settings', JSON.stringify(settings));
      const { error } = await sb.from('rooms').update({ settings: { ...(S.room.settings || {}), mode, genre, per, time, audio } }).eq('code', S.code).eq('status', 'lobby');
      if (error) { busy(btn, false, 'Valider'); return toast('Pas enregistré, réessaie'); }
      closeSheet(); toast('Réglages enregistrés'); sfx('pop'); refreshRoom();
    };
  });
}
$('lMode').addEventListener('click', (e) => { if (e.target.closest('#lSet')) openSettings(); });

// host removes a player (someone who closed the app in the waiting room, for example)
$('plist').addEventListener('click', (e) => {
  const b = e.target.closest('[data-kick]'); if (!b || !S.isHost) return;
  const id = b.dataset.kick; const nm = esc(nameOf(id) || 'ce joueur');
  openSheet(`<h3>${nm}</h3><p>Retiré de la salle, il pourra revenir avec le code.</p><button class="btn main" id="shHost">👑 Donner le rôle d'hôte</button><button class="btn danger" id="shKick">Retirer de la salle</button>`, (box) => {
    box.querySelector('#shHost').onclick = async () => { closeSheet(); const { error } = await sb.from('rooms').update({ host_id: id, settings: { ...(S.room.settings || {}), owner: id } }).eq('code', S.code).eq('host_id', pid); toast(error ? 'Ça n\'a pas marché, réessaie' : `${nameOf(id)} est maintenant l'hôte`); refreshRoom(); };
    box.querySelector('#shKick').onclick = async () => { closeSheet(); await sb.from('players').delete().eq('id', id).eq('room_code', S.code); refreshPlayers(); };
  });
});
// the host's phone is off: the role stays with the host, the others only see why they are waiting
const hostOff = () => !!S.room && !S.isHost && offFor(S.room.host_id) > 20000;
const hostOffHTML = () => `<div class="wait">${esc(nameOf(S.room.host_id) || 'L\'hôte')} est déconnecté. Il reste l'hôte : on l'attend, il n'a qu'à rouvrir le jeu.</div>`;

// phone "back" gesture: never drop out of a game by accident
function guard() { if (!history.state?.g) history.pushState({ g: 1 }, ''); }
addEventListener('popstate', () => {
  if (S.code) { guard(); if ($('sheet').classList.contains('on')) closeSheet(); else askLeave(); }
  else if ($('sheet').classList.contains('on')) { guard(); closeSheet(); } else if (['create', 'join', 'auth', 'account'].includes(S.screen)) show('home');
});
$('invite').onclick = async () => {
  const url = location.origin + location.pathname + '?code=' + S.code;
  const text = `Rejoins ma partie On Repeat avec le code ${S.code} 🎧`;
  if (navigator.share) { try { await navigator.share({ title: 'On Repeat', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('Lien copié !'); } catch { toast('Code : ' + S.code); }
};

// ================= profile photo =================
let pickCb = null;
function showPick() { ['cPickImg', 'jPickImg'].forEach((id) => { const el = $(id); if (el) el.innerHTML = myAvatar ? `<img src="${myAvatar}" alt="">` : '📷'; }); }
function pickPhoto(cb) { pickCb = cb || null; const i = $('photoIn'); i.value = ''; i.click(); }
// photo editor: drag to place the face, pinch or slide to zoom, saved as a square that fills the circle
function openCrop(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    let done = false;
    const finish = (v) => { if (done) return; done = true; URL.revokeObjectURL(url); resolve(v); };
    img.onerror = () => { finish(null); toast('Cette photo ne passe pas, essaie une autre'); };
    img.onload = () => {
      openSheet(`<h3>Ta photo</h3><p>Glisse pour centrer ton visage, pince ou utilise la barre pour zoomer.</p><div class="crop" id="crop"></div><input class="zoom" id="cropZoom" type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom"><button class="btn main" id="cropOk">Valider</button>`, (box) => {
        const stage = box.querySelector('#crop'); const zoom = box.querySelector('#cropZoom');
        stage.appendChild(img); stage.insertAdjacentHTML('beforeend', '<i></i>');
        const W = img.naturalWidth, H = img.naturalHeight;
        let size = stage.clientWidth || 280, base = size / Math.min(W, H), z = 1, x = 0, y = 0;
        const clamp = () => { const sc = base * z; x = Math.min(0, Math.max(size - W * sc, x)); y = Math.min(0, Math.max(size - H * sc, y)); };
        const draw = () => { clamp(); img.style.transform = `translate(${x}px,${y}px) scale(${base * z})`; };
        const zoomTo = (nz, cx = size / 2, cy = size / 2) => { nz = Math.min(4, Math.max(1, nz)); const k = nz / z; x = cx - (cx - x) * k; y = cy - (cy - y) * k; z = nz; zoom.value = z; draw(); };
        x = (size - W * base) / 2; y = (size - H * base) / 2; draw();
        const pts = new Map(); let pinch = null;
        stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
        stage.addEventListener('pointermove', (e) => {
          const p = pts.get(e.pointerId); if (!p) return;
          if (pts.size === 1) { x += e.clientX - p.x; y += e.clientY - p.y; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); draw(); return; }
          pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const [a, b2] = [...pts.values()]; const d = Math.hypot(a.x - b2.x, a.y - b2.y); const r = stage.getBoundingClientRect();
          if (!pinch) pinch = { d, z }; else zoomTo(pinch.z * d / pinch.d, (a.x + b2.x) / 2 - r.left, (a.y + b2.y) / 2 - r.top);
        });
        const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
        stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
        stage.addEventListener('wheel', (e) => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoomTo(z * (e.deltaY < 0 ? 1.08 : 0.92), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
        zoom.addEventListener('input', () => zoomTo(+zoom.value));
        box.querySelector('#cropOk').onclick = () => {
          const N = 256; const c = document.createElement('canvas'); c.width = c.height = N;
          const sc = base * z; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
          g.drawImage(img, -x / sc, -y / sc, size / sc, size / sc, 0, 0, N, N);
          closeSheet(); finish(c.toDataURL('image/jpeg', 0.82));
        };
        // the sheet may close another way (backdrop, Annuler)
        const watch = setInterval(() => { if (!$('sheet').classList.contains('on')) { clearInterval(watch); finish(null); } }, 300);
      });
    };
    img.src = url;
  });
}
$('photoIn').addEventListener('change', async (e) => {
  const f = e.target.files?.[0]; if (!f) return;
  const url = await openCrop(f); if (!url) return;
  myAvatar = url; store.set('avatar', url); showPick(); buzz(15);
  if (ACC.user) au.from('profiles').update({ avatar: url }).eq('id', ACC.user.id).then(() => { }); drawAccount();
  if (pickCb) await pickCb(url);
});
$('cPick').onclick = () => pickPhoto();
$('jPick').onclick = () => pickPhoto();
$('meCard').addEventListener('click', (e) => {
  if (!e.target.closest('#lPick')) return;
  pickPhoto(async (url) => {
    await sb.from('players').update({ avatar: url, avatar_v: Date.now() }).eq('id', pid);
    $('meCard')._h = null; S.mineKey = null; refreshPlayers(); toast('Photo mise à jour');
  });
});
showPick();

// ================= playlist =================
const SOURCES = { apple: 'Apple Music', spotify: 'Spotify', deezer: 'Deezer', youtube: 'YouTube Music', manual: 'Ajoutés un par un' };
const ERRS = {
  BAD_LINK: 'Ce lien ne marche pas. Colle un lien de playlist Apple Music, Spotify, Deezer ou YouTube Music.',
  NOT_PLAYLIST: 'Ce lien ne mène pas à une playlist. Ouvre une playlist → Partager → Copier le lien.',
  AMAZON: 'Amazon Music ne laisse pas lire ses playlists. Convertis-la en playlist Spotify ou Deezer sur tunemymusic.com, ou ajoute tes sons un par un juste en dessous.',
  PRIVATE_YT: 'Les titres likés de YouTube Music sont privés. Mets-les dans une playlist publique ou non répertoriée.',
  PRIVATE: 'Ce lien est privé. Dans Apple Music, ouvre la playlist → Partager → Copier le lien.',
  NOT_FOUND: 'Playlist introuvable. Vérifie qu\'elle est bien publique.',
  EMPTY: 'Cette playlist est vide.',
  NO_DATA: 'Impossible de lire cette playlist. Vérifie qu\'elle est publique ou essaie une autre.',
};
async function readLink(url) {
  const { data, error } = await sb.functions.invoke('playlist', { body: { url } });
  if (error) {
    let code = 'NO_DATA';
    try { code = (await error.context.json()).error || code; } catch { }
    throw new Error(code);
  }
  const seen = new Set();
  const tracks = data.tracks.filter((t) => { const k = songKey(t); if (seen.has(k)) return false; seen.add(k); return true; });
  return { playlist: { name: data.name || 'Ma playlist', cover: data.cover || '', source: data.source, count: tracks.length }, tracks };
}
async function addPlaylist() {
  const inp = $('plUrl'); const btn = $('plAdd');
  const url = inp.value.trim();
  if (!url) return setErr('plErr', 'Colle d\'abord le lien de ta playlist');
  setErr('plErr'); busy(btn, true, '<span class="spinner"></span>');
  try {
    const { playlist, tracks } = await readLink(url);
    const { error: e2 } = await sb.from('players').update({ playlist, tracks }).eq('id', pid);
    if (e2) throw new Error('NET');
    toast(`${tracks.length} sons trouvés 🎶`); sfx('good'); buzz(20);
    if (ACC.user) saveList({ ...playlist, url }, tracks).then(() => toast('Enregistrée dans ton compte'), () => { });
    await refreshPlayers();
  } catch (e) {
    setErr('plErr', ERRS[e.message] || 'Ça n\'a pas marché. Vérifie le lien et réessaie.');
  } finally { if ($('plAdd')) busy($('plAdd'), false, 'Ajouter'); }
}
// ================= songs added one by one (no playlist needed) =================
const MIN_SONGS = 3, MAX_SONGS = 100;
let mySongs = [];
try { const v = JSON.parse(store.get('songs') || '[]'); if (Array.isArray(v)) mySongs = v.filter((t) => t?.id && t.title && t.artist); } catch { }
const ACC_DRAFTS = new Map(); // changes not saved yet, if the sheet was closed too fast
// o = { key, name, tracks, save }: a playlist of the account; without o: my songs for this game
function openPicker(o) {
  if (!o && (S.room?.status !== 'lobby' || !byId(pid))) return;
  let cur = o ? (ACC_DRAFTS.get(o.key) || o.tracks).slice() : mySongs;
  let found = [], state = 'idle', seq = 0, timer = null, sending = false;
  openSheet(`<h3>${o ? (o.name ? 'Modifier ma playlist' : 'Nouvelle playlist') : 'Choisis tes sons'}</h3>${o ? `<input class="input" id="mkName" maxlength="60" placeholder="Nom de la playlist" aria-label="Nom de la playlist" value="${esc(o.name)}">` : ''}<input class="input" id="mkQ" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Titre ou artiste" aria-label="Chercher un son"><div class="mklab" id="mkLab"></div><div class="mk" id="mkList"></div><button class="btn main" id="mkOk"></button>`, (box) => {
    S.picking = !o || !!S.code;
    box.querySelector('[data-close]').textContent = 'Fermer';
    const q = box.querySelector('#mkQ'), list = box.querySelector('#mkList'), lab = box.querySelector('#mkLab'), ok = box.querySelector('#mkOk');
    const keep = () => { if (o) ACC_DRAFTS.set(o.key, cur.slice()); else { mySongs = cur; store.set('songs', JSON.stringify(cur)); } };
    const has = (t) => { const k = songKey(t); return cur.some((x) => songKey(x) === k); };
    const row = (t, i, on, mine) => `<button class="mkrow${on ? ' on' : ''}" data-${mine ? 'del' : 'add'}="${i}" aria-label="${on ? 'Retirer' : 'Ajouter'} ${esc(t.title)}">${t.art ? `<img src="${esc(t.art)}" alt="" loading="lazy">` : '<span class="ph"></span>'}<span class="tx"><b>${esc(t.title)}</b><small>${esc(t.artist)}</small></span><span class="mkic">${mine ? '✕' : on ? '✓' : '+'}</span></button>`;
    const foot = () => {
      const n = cur.length;
      if (sending) return;
      ok.disabled = n < MIN_SONGS;
      ok.textContent = n < MIN_SONGS ? `Encore ${MIN_SONGS - n} son${MIN_SONGS - n > 1 ? 's' : ''} minimum` : o ? `Enregistrer (${n} sons)` : `Valider mes ${n} sons`;
    };
    const count = () => { const n = cur.length; lab.textContent = state === 'found' && n ? `${n} son${n > 1 ? 's' : ''} dans ta liste` : ''; foot(); };
    const draw = () => {
      const per = S.room?.settings?.per || 10; const n = cur.length;
      if (state === 'idle') {
        lab.textContent = n ? `Tes sons · ${n}${n < per ? ` (l'idéal : ${per}${o ? ' ou plus' : ''})` : ''}` : '';
        list.innerHTML = n ? cur.map((t, i) => row(t, i, true, true)).join('') : `<p class="mkmsg">Cherche un titre ou un artiste, puis touche les sons que tu écoutes le plus. L'idéal : ${o ? 'au moins 10' : per} sons.</p>`;
      } else {
        count();
        list.innerHTML = state === 'busy' ? '<p class="mkmsg"><span class="spinner"></span></p>'
          : state === 'error' ? '<p class="mkmsg">La recherche ne répond pas. Vérifie ta connexion et réessaie.</p>'
            : found.length ? found.map((t, i) => row(t, i, has(t), false)).join('') : '<p class="mkmsg">Aucun son trouvé. Essaie avec le nom de l\'artiste.</p>';
      }
      foot();
    };
    const search = async () => {
      const text = q.value.trim(); const my = ++seq;
      if (text.length < 2) { state = 'idle'; found = []; draw(); return; }
      if (state !== 'found') { state = 'busy'; draw(); }
      const { data, error } = await sb.functions.invoke('songs', { body: { q: text } });
      if (my !== seq) return; // the text changed while we were waiting
      if (error || !data?.tracks) { state = 'error'; draw(); return; }
      const seen = new Set();
      found = data.tracks.filter((t) => { const k = songKey(t); if (seen.has(k)) return false; seen.add(k); return true; });
      state = 'found'; draw(); list.scrollTop = 0;
    };
    q.addEventListener('input', () => { clearTimeout(timer); if (q.value.trim().length < 2) search(); else timer = setTimeout(search, 320); });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(timer); search(); q.blur(); } });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('.mkrow'); if (!b || sending) return;
      const top = list.scrollTop;
      if (b.dataset.del != null) cur.splice(+b.dataset.del, 1);
      else {
        const t = found[+b.dataset.add]; if (!t) return;
        if (has(t)) { const k = songKey(t); cur = cur.filter((x) => songKey(x) !== k); }
        else if (cur.length >= MAX_SONGS) return toast(`${MAX_SONGS} sons maximum`);
        else cur.push(t);
        const on = has(t); // only this row changes, the list doesn't blink
        b.classList.toggle('on', on); b.querySelector('.mkic').textContent = on ? '✓' : '+'; b.setAttribute('aria-label', `${on ? 'Retirer' : 'Ajouter'} ${t.title}`);
        keep(); buzz(8); sfx('card'); count(); return;
      }
      keep(); buzz(8); sfx('card'); draw(); list.scrollTop = top;
    });
    ok.onclick = async () => {
      if (sending || cur.length < MIN_SONGS) return;
      sending = true; busy(ok, true, '<span class="spinner"></span>');
      const n = cur.length;
      if (o) {
        try { await o.save(box.querySelector('#mkName').value.trim() || 'Mes sons', cur); ACC_DRAFTS.delete(o.key); sending = false; closeSheet(); toast('Playlist enregistrée 🎶'); sfx('good'); buzz(20); }
        catch (e) { sending = false; foot(); toast(listErr(e)); }
        return;
      }
      const playlist = { name: 'Mes sons', cover: cur[0].art || '', source: 'manual', count: n };
      const { error } = await sb.from('players').update({ playlist, tracks: cur }).eq('id', pid);
      sending = false;
      if (error) { foot(); return toast('Pas enregistré, réessaie'); }
      if (S.picking) closeSheet();
      toast(`${n} sons ajoutés 🎶`); sfx('good'); buzz(20);
      if (ACC.user) { const same = ACC.lists.find((x) => x.source === 'manual' && x.name === 'Mes sons'); saveList({ name: 'Mes sons', cover: playlist.cover, source: 'manual' }, cur, same?.id).catch(() => { }); }
      S.mineKey = null; refreshPlayers();
    };
    draw();
    setTimeout(() => { if (!o && S.picking && !cur.length) q.focus(); }, 380);
  });
}
async function removePlaylist() {
  await sb.from('players').update({ playlist: null, tracks: null }).eq('id', pid);
  await refreshPlayers();
}

// ================= accounts =================
// a separate connection: the game itself keeps working the same way with or without an account
const au = supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'onrepeat-auth' + SLOT } });
const ACC = { user: null, profile: null, lists: [], v: 0, ready: false };
const MAX_LISTS = 20;
const AERR = {
  EMAIL_USED: 'Cet e-mail a déjà un compte. Connecte-toi, ou choisis « Mot de passe oublié ».', BAD_EMAIL: 'Cet e-mail n\'a pas l\'air valide.', NO_PSEUDO: 'Choisis un pseudo.',
  WEAK: 'Ton mot de passe doit faire au moins 8 caractères.', SLOW: 'Trop d\'essais d\'un coup. Attends un peu et réessaie.',
  NO_ACCOUNT: 'Aucun compte avec cette adresse. Vérifie l\'e-mail, ou crée ton compte.',
  NO_MAIL: 'L\'envoi d\'e-mails n\'est pas encore activé. Demande à Tom de t\'aider.', MAIL_FAILED: 'L\'e-mail n\'est pas parti. Réessaie dans un moment.',
};
async function fnErr(error) { try { return (await error.context.json()).error || 'NET'; } catch { return 'NET'; } }
async function callAccount(body) { const { data, error } = await au.functions.invoke('account', { body }); if (error) throw new Error(await fnErr(error)); return data; }

async function loadAccount() {
  try {
    const { data } = await au.auth.getSession();
    const user = data?.session?.user || null;
    if (!user) { Object.assign(ACC, { user: null, profile: null, lists: [] }); return; }
    const [p, l] = await Promise.all([
      au.from('profiles').select('id,pseudo,avatar,active_playlist').eq('id', user.id).maybeSingle(),
      au.from('playlists').select('id,name,cover,source,url,count,updated_at').order('updated_at', { ascending: false }),
    ]);
    if (p.error || l.error) { ACC.user = user; return; } // no network: we try again later
    if (!p.data) { await au.auth.signOut({ scope: 'local' }); Object.assign(ACC, { user: null, profile: null, lists: [] }); return; } // deleted account
    Object.assign(ACC, { user, profile: p.data, lists: l.data });
    store.set('name', p.data.pseudo);
    if (!S.code) $('cName').value = $('jName').value = p.data.pseudo;
    if (p.data.avatar) { myAvatar = p.data.avatar; store.set('avatar', myAvatar); showPick(); }
    else if (myAvatar) au.from('profiles').update({ avatar: myAvatar }).eq('id', user.id).then(() => { });
  } finally { ACC.ready = true; ACC.v++; drawAccount(); if (S.room?.status === 'lobby') renderLobby(); }
}
const activeList = () => ACC.lists.find((x) => x.id === ACC.profile?.active_playlist) || ACC.lists[0] || null;
async function setActive(id) {
  if (!ACC.profile || ACC.profile.active_playlist === id) return;
  ACC.profile.active_playlist = id; ACC.v++; drawAccount();
  const { error } = await au.from('profiles').update({ active_playlist: id }).eq('id', ACC.user.id);
  if (error) toast('Pas enregistré, réessaie');
}
// keeps a list in the account; the same link (or the same id) is updated instead of being added twice
async function saveList(l, tracks, id) {
  const old = id ? ACC.lists.find((x) => x.id === id) : l.url ? ACC.lists.find((x) => x.url === l.url) : null;
  const row = { name: String(l.name || 'Ma playlist').trim().slice(0, 80) || 'Ma playlist', cover: l.cover || '', source: l.source || 'manual', url: l.url || null, count: tracks.length, tracks, updated_at: new Date().toISOString() };
  if (!old && ACC.lists.length >= MAX_LISTS) throw new Error('MAX');
  const cols = 'id,name,cover,source,url,count,updated_at';
  const { data, error } = old ? await au.from('playlists').update(row).eq('id', old.id).select(cols).single() : await au.from('playlists').insert(row).select(cols).single();
  if (error) throw error;
  ACC.lists = [data, ...ACC.lists.filter((x) => x.id !== data.id)]; ACC.v++;
  await setActive(data.id); drawAccount();
  return data;
}
async function listTracks(id) { const { data, error } = await au.from('playlists').select('tracks').eq('id', id).single(); if (error) throw error; return data.tracks; }
// puts one of my saved lists in the game I'm in
let using = null;
async function useList(id) {
  const l = ACC.lists.find((x) => x.id === id); if (!l || using || !S.code) return;
  using = id; const code = S.code; ACC.v++; renderLobby();
  try {
    const tracks = await listTracks(id);
    if (S.code !== code || S.room?.status !== 'lobby') return;
    const { error } = await sb.from('players').update({ playlist: { name: l.name, cover: l.cover, source: l.source, count: tracks.length, lid: l.id }, tracks }).eq('id', pid).eq('room_code', code);
    if (error) throw error;
    setActive(id); toast(`${l.name} : ${tracks.length} sons 🎶`); sfx('good'); refreshPlayers();
  } catch { toast('Playlist pas chargée, réessaie'); }
  finally { using = null; ACC.v++; if (S.room?.status === 'lobby') renderLobby(); }
}
function autoList() { const l = ACC.user && activeList(); if (l && S.room?.status === 'lobby' && !byId(pid)?.playlist) useList(l.id); }

const coverHTML = (c) => (c ? `<img src="${esc(c)}" alt="" loading="lazy">` : '<span class="ph"></span>');
const listRow = (l, on, busyId) => `<button class="mkrow plrow${on ? ' on' : ''}" data-list="${l.id}">${coverHTML(l.cover)}<span class="tx"><b>${esc(l.name)}</b><small>${l.count} sons · ${SOURCES[l.source] || ''}</small></span><span class="mkic">${busyId === l.id ? '<span class="spinner"></span>' : on ? '✓' : '›'}</span></button>`;

// ----- home button and account screen -----
function drawAccount() {
  const b = $('goAcc');
  b.innerHTML = ACC.user ? `<span class="av" style="background:#fff">${myAvatar ? `<img src="${myAvatar}" alt="">` : initial(ACC.profile?.pseudo)}</span><span>${esc(ACC.profile?.pseudo || 'Mon compte')}</span>` : 'Se connecter';
  if (S.screen !== 'account' || !ACC.user) { if (S.screen === 'account' && ACC.ready && !ACC.user) show('home'); return; }
  $('aPick').innerHTML = myAvatar ? `<img src="${myAvatar}" alt="">` : '<span>📷</span>';
  $('aName').textContent = ACC.profile?.pseudo || ''; $('aMail').textContent = ACC.user.email || '';
  const act = activeList()?.id;
  setHTML($('aLists'), ACC.lists.length ? ACC.lists.map((l) => listRow(l, l.id === act)).join('') : '<p class="how" style="padding:6px 8px">Pas encore de playlist. Ajoute tes sons une fois, et tu les retrouves à chaque partie.</p>');
  $('aHint').hidden = ACC.lists.length < 1;
}
function openAccount() { if (ACC.user) { show('account'); drawAccount(); if (!ACC.profile) loadAccount(); } else openAuth('login'); guard(); }
$('goAcc').onclick = openAccount;
$('aPick').onclick = () => pickPhoto(drawAccount);
$('aLists').addEventListener('click', (e) => { const b = e.target.closest('[data-list]'); if (b) openList(b.dataset.list); });

// ----- log in, sign up, forgotten password -----
const AUTH = {
  login: { t: 'Se connecter', go: 'Se connecter', f: ['mail', 'pass'] },
  signup: { t: 'Créer mon compte', go: 'Créer mon compte', f: ['pseudo', 'mail', 'pass'] },
  forgot: { t: 'Mot de passe oublié', go: 'Recevoir le lien', f: ['mail'], p: 'Entre ton e-mail. Tu reçois un lien pour choisir un nouveau mot de passe.' },
  reset: { t: 'Nouveau mot de passe', go: 'Enregistrer', f: ['pass'], p: 'Choisis ton nouveau mot de passe, 8 caractères minimum.' },
};
let authMode = 'login', resetToken = null, resetOk = false;
function openAuth(m) {
  authMode = m; const a = AUTH[m]; setErr('auErr');
  $('auTitle').textContent = a.t; $('auGo').textContent = a.go; $('auP').textContent = a.p || ''; $('auP').hidden = !a.p; $('auForm').hidden = false; $('auSent').hidden = true;
  [['mail', 'fMail'], ['pass', 'fPass'], ['pseudo', 'fPseudo']].forEach(([k, id]) => { $(id).hidden = !a.f.includes(k); });
  $('auPass').autocomplete = m === 'login' ? 'current-password' : 'new-password'; $('auPassHelp').hidden = m !== 'signup';
  $('auLinks').innerHTML = m === 'login' ? '<button type="button" data-auth="forgot">Mot de passe oublié ?</button><button type="button" data-auth="signup">Pas de compte ? <b>Créer mon compte</b></button>' : m === 'signup' ? '<button type="button" data-auth="login">Déjà un compte ? <b>Se connecter</b></button>' : '<button type="button" data-auth="login">Retour à la connexion</button>';
  if (m !== 'signup' && !$('auMail').value) $('auMail').value = store.get('mail') || ''; // the address used last time on this phone
  if (m === 'signup' && !$('auPseudo').value) $('auPseudo').value = store.get('name') || '';
  show('auth');
}
$('auLinks').addEventListener('click', (e) => { const b = e.target.closest('[data-auth]'); if (b) openAuth(b.dataset.auth); });
$('auBackLogin').onclick = () => openAuth('login');
$('auEye').onclick = () => { const i = $('auPass'); const on = i.type === 'password'; i.type = on ? 'text' : 'password'; $('auEye').textContent = on ? 'Cacher' : 'Voir'; };
$('auForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const m = authMode; const email = $('auMail').value.trim().toLowerCase(); const password = $('auPass').value; const pseudo = $('auPseudo').value.trim();
  const f = AUTH[m].f; const bad = (c) => setErr('auErr', AERR[c] || c);
  if (f.includes('pseudo') && !pseudo) return bad('NO_PSEUDO');
  if (f.includes('mail') && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return bad('BAD_EMAIL');
  if (m === 'login' && !password) return bad('Entre ton mot de passe.');
  if ((m === 'signup' || m === 'reset') && password.length < 8) return bad('WEAK');
  setErr('auErr'); const btn = $('auGo'); if (btn.disabled) return; busy(btn, true, '<span class="spinner"></span>');
  try {
    if (m === 'forgot') { await callAccount({ action: 'forgot', email }); $('auForm').hidden = $('auP').hidden = true; $('auSent').hidden = false; $('auSentTo').textContent = email; return; }
    if (m === 'reset') {
      if (!resetOk) { const { error } = await au.auth.verifyOtp({ type: 'recovery', token_hash: resetToken }); if (error) throw new Error('Ce lien a expiré ou a déjà servi. Demande un nouveau lien.'); resetOk = true; }
      const { error } = await au.auth.updateUser({ password });
      if (error) throw new Error(error.code === 'same_password' ? 'Choisis un mot de passe différent de l\'ancien.' : error.code === 'weak_password' ? 'WEAK' : 'NET');
      resetToken = null; resetOk = false;
    } else {
      if (m === 'signup') await callAccount({ action: 'signup', email, password, pseudo });
      const { error } = await au.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.code === 'invalid_credentials' ? 'E-mail ou mot de passe incorrect.' : error.status === 429 ? 'SLOW' : 'NET');
    }
    $('auPass').value = ''; if (email) store.set('mail', email); await loadAccount(); show('account'); drawAccount();
    toast(m === 'signup' ? `Bienvenue ${pseudo} 🎉` : m === 'reset' ? 'Mot de passe changé' : `Salut ${ACC.profile?.pseudo || ''} 👋`); sfx('good'); buzz(20);
  } catch (err) { bad(err.message === 'NET' || /fetch/i.test(err.message) ? 'Ça n\'a pas marché. Vérifie ta connexion et réessaie.' : err.message); }
  finally { busy(btn, false, AUTH[authMode].go); }
});

// ----- my playlists -----
async function linkToAccount(url) {
  const { playlist, tracks } = await readLink(url);
  const l = await saveList({ ...playlist, url }, tracks);
  toast(`${l.name} : ${tracks.length} sons 🎶`); sfx('good'); buzz(20);
}
const listErr = (e) => (e.message === 'MAX' ? `${MAX_LISTS} playlists maximum. Supprimes-en une avant.` : ERRS[e.message] || 'Ça n\'a pas marché. Réessaie.');
$('aAdd').onclick = async () => {
  const url = $('aUrl').value.trim(); if (!url) return setErr('aErr', 'Colle d\'abord le lien de ta playlist');
  setErr('aErr'); const b = $('aAdd'); if (b.disabled) return; busy(b, true, '<span class="spinner"></span>');
  try { await linkToAccount(url); $('aUrl').value = ''; } catch (e) { setErr('aErr', listErr(e)); } finally { busy(b, false, 'Ajouter'); }
};
$('aUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('aAdd').click(); });
const pickerFor = (l, tracks) => openPicker({ key: l?.id || 'new', name: l?.name || '', tracks, save: (name, t) => saveList({ name, cover: t[0].art || '', source: 'manual' }, t, l?.id) });
$('aNew').onclick = () => pickerFor(null, []);
function openList(id) {
  const l = ACC.lists.find((x) => x.id === id); if (!l) return;
  const on = activeList()?.id === id;
  openSheet(`<div class="pl" style="animation:none">${coverHTML(l.cover)}<div><div class="t">${esc(l.name)}</div><div class="s">${l.count} sons · ${SOURCES[l.source] || ''}</div></div></div>${on ? '<p style="margin:4px 0">C\'est ta playlist de jeu : elle se met toute seule quand tu rejoins une partie.</p>' : '<button class="btn main" id="lsUse">Jouer avec celle-ci</button>'}${l.source === 'manual' ? '<button class="btn ghost" id="lsEdit">Modifier les sons</button>' : l.url ? '<button class="btn ghost" id="lsSync">Mettre à jour depuis le lien</button>' : ''}<button class="btn ghost" id="lsDel" style="color:var(--bad)">Supprimer</button>`, (box) => {
    box.querySelector('[data-close]').textContent = 'Fermer';
    const go = (sel, fn) => { const b = box.querySelector(sel); if (b) b.onclick = async () => { const h = b.innerHTML; busy(b, true, '<span class="spinner"></span>'); try { await fn(); } catch (e) { toast(listErr(e)); } finally { busy(b, false, h); } }; };
    go('#lsUse', async () => { await setActive(id); closeSheet(); toast(`Tu joues avec ${l.name}`); });
    go('#lsEdit', async () => { const t = await listTracks(id); pickerFor(l, t); });
    go('#lsSync', async () => { await linkToAccount(l.url); closeSheet(); });
    let sure = false; const d = box.querySelector('#lsDel');
    d.onclick = async () => {
      if (!sure) { sure = true; d.textContent = 'Toucher encore pour supprimer'; return; }
      busy(d, true, '<span class="spinner"></span>');
      const { error } = await au.from('playlists').delete().eq('id', id);
      if (error) { busy(d, false, 'Supprimer'); sure = false; return toast('Pas supprimée, réessaie'); }
      ACC.lists = ACC.lists.filter((x) => x.id !== id); if (ACC.profile?.active_playlist === id) ACC.profile.active_playlist = null; ACC.v++;
      closeSheet(); drawAccount(); toast('Playlist supprimée');
    };
  });
}
$('aEdit').onclick = () => openSheet(`<h3>Ton pseudo</h3><input class="input" id="psIn" maxlength="16" value="${esc(ACC.profile?.pseudo || '')}" aria-label="Pseudo"><button class="btn main" id="psOk">Enregistrer</button>`, (box) => {
  box.querySelector('#psOk').onclick = async (e) => {
    const v = box.querySelector('#psIn').value.trim(); if (!v) return toast('Choisis un pseudo'); const b = e.currentTarget; busy(b, true, '<span class="spinner"></span>');
    const { error } = await au.from('profiles').update({ pseudo: v }).eq('id', ACC.user.id);
    if (error) { busy(b, false, 'Enregistrer'); return toast('Pas enregistré, réessaie'); }
    ACC.profile.pseudo = v; store.set('name', v); $('cName').value = $('jName').value = v; closeSheet(); drawAccount();
  };
});
function forgetMe() {
  Object.assign(ACC, { user: null, profile: null, lists: [] }); ACC.v++; myAvatar = null; mySongs = [];
  ['avatar', 'name', 'songs'].forEach((k) => store.set(k, null)); ACC_DRAFTS.clear(); $('cName').value = $('jName').value = $('auPseudo').value = $('auMail').value = ''; showPick(); drawAccount(); show('home');
}
$('aOut').onclick = async () => { await au.auth.signOut({ scope: 'local' }); forgetMe(); toast('Tu es déconnecté'); };
$('aDel').onclick = () => openSheet('<h3>Supprimer ton compte ?</h3><p>Ton e-mail, ta photo et tes playlists sont effacés pour de bon. On ne peut pas revenir en arrière.</p><button class="btn danger" id="dlOk">Supprimer mon compte</button>', (box) => {
  box.querySelector('#dlOk').onclick = async (e) => {
    const b = e.currentTarget; busy(b, true, '<span class="spinner"></span>');
    try { await callAccount({ action: 'delete' }); await au.auth.signOut({ scope: 'local' }); closeSheet(); forgetMe(); toast('Compte supprimé'); }
    catch { busy(b, false, 'Supprimer mon compte'); toast('Pas supprimé, réessaie'); }
  };
});

// ================= rendering =================
function onRoom() {
  if (S.room.qv != null) S.room.qv = Number(S.room.qv);
  const was = S.isHost;
  S.isHost = S.room.host_id === pid;
  const sk = S.room.status === 'lobby' ? JSON.stringify([S.room.settings?.mode, S.room.settings?.genre, S.room.settings?.per, S.room.settings?.time, S.room.settings?.audio]) : null;
  if (sk && S.setKey && sk !== S.setKey && !S.isHost) toast('L\'hôte a changé les réglages');
  S.setKey = sk;
  if (S.hostKnown && !was && S.isHost) { toast('Tu es maintenant l\'hôte 👑'); $('lFoot')._h = null; S.endKey = ''; }
  if (S.hostKnown && was && !S.isHost) { $('lFoot')._h = null; S.endKey = ''; }
  if (S.hostKnown && was !== S.isHost && S.room.settings?.audio === 'host' && S.room.round?.phase === 'play' && S.room.status === 'playing') loadTrack(S.room.round); // the sound follows the host
  S.hostKnown = true;
  render();
}
// a new game started in the same room: forget everything about the last one
function resetGame(g) { Object.assign(S, { gid: g, lastKey: '', myVotes: {}, votes: [], endKey: '', final: null, revealDrawn: null, revealingFor: null, advancingFor: null, miss: {}, awardSets: null, halfUsed: 0 }); }
function render() {
  const r = S.room; if (!r || !S.code || !S.players.length) return; // both are needed, or names show up as "?"
  keepAwake(true);
  if (r.status === 'lobby') { stopAudio(); if (S.screen !== 'lobby') { $('conf').innerHTML = ''; setTimeout(autoList, 0); } setMode(r.settings?.mode || 'home'); ambient(null); Object.assign(S, { miss: {}, lastKey: '', myVotes: {}, endKey: '', final: null, revealDrawn: null, revealingFor: null, advancingFor: null }); renderLobby(); show('lobby'); return; }
  if (S.picking) { closeSheet(); toast('La partie démarre, ta liste est gardée'); }
  if (r.status === 'preparing') { setMode('home'); renderLoad(); show('load'); return; }
  if (r.round && r.round.g !== S.gid && r.round.i != null) resetGame(r.round.g);
  if (r.status === 'ended') { setMode('home'); ambient(null); renderEnd(); return; }
  const rd = r.round; if (!rd) return;
  setMode(rd.type || 'who');
  const key = rd.i + '-' + rd.phase;
  if (key !== S.lastKey) {
    S.lastKey = key; S.seenModes = rd.seen || [];
    if (rd.phase === 'play') { Object.assign(S, { votes: [], lastCd: null, hurry: false, cardsShown: -1 }); S.t0 = rd.t0; loadTrack(rd); refreshVotes(); renderPlay(true); show('play'); }
    else { renderReveal(); show('reveal'); refreshVotes(); }
  } else if (rd.phase === 'play') { if (S.t0 !== rd.t0) { S.t0 = rd.t0; loadTrack(rd); } renderPlay(false); }
  else renderReveal();
}

function renderLobby() {
  const me = byId(pid);
  setHTML($('meCard'), `<button class="avpick" id="lPick" aria-label="Changer ma photo">${myAvatar ? `<img src="${myAvatar}" alt="">` : '<span>📷</span>'}</button><div><b>${esc(me?.name || '')}</b><small>${myAvatar ? 'Touche ta photo pour la changer' : 'Ajoute ta photo, elle s\'affiche sur le tel des autres'}</small></div>`);
  const mk = me ? JSON.stringify([me.playlist ?? null, ACC.v, genreOf(S.room.settings)]) : null;
  if (mk !== null && mk !== S.mineKey) {
    S.mineKey = mk;
    const p = me?.playlist;
    $('mine').innerHTML = p
      ? `<h3>Ta playlist</h3><div class="pl">${p.cover ? `<img src="${esc(p.cover)}" alt="">` : '<span class="ph"></span>'}<div><div class="t">${esc(p.name)}</div><div class="s">${p.count} sons · ${SOURCES[p.source] || 'Playlist'}</div></div><span class="plb">${p.source === 'manual' && !p.lid ? '<button id="plEdit">Modifier</button>' : ''}<button id="plChange">Changer</button></span></div>`
      : `${genreOf(S.room.settings) !== 'all' ? '<p class="how"><b>Playlist facultative.</b> Le jeu complète avec des hits du style choisi.</p>' : ''}${ACC.lists.length ? `<h3>Mes playlists</h3><div class="plmine">${ACC.lists.map((l) => listRow(l, false, using)).join('')}</div><div class="or"><span>ou une nouvelle</span></div>` : ''}<h3>Colle le lien de ta playlist</h3>
         <div class="row"><input class="input" id="plUrl" inputmode="url" autocomplete="off" placeholder="Lien de ta playlist"><button class="addbtn" id="plAdd">Ajouter</button></div>
         <div class="err" id="plErr"></div>
         <p class="how">Marche avec <b>Apple Music</b>, <b>Spotify</b>, <b>Deezer</b> et <b>YouTube Music</b> : ouvre une de tes playlists → <b>Partager</b> → <b>Copier le lien</b>, puis colle-le ici. Elle doit être publique. Les titres likés ne marchent pas directement : mets-les dans une playlist.</p>
         <div class="or"><span>pas de playlist ?</span></div>
         <button class="btn ghost" id="plPick">${mySongs.length ? `Reprendre ma liste (${mySongs.length} son${mySongs.length > 1 ? 's' : ''})` : 'Ajouter mes sons un par un'}</button>`;
    if (p) { $('plChange').onclick = removePlaylist; if ($('plEdit')) $('plEdit').onclick = () => openPicker(); }
    else { $('plPick').onclick = () => openPicker(); $('mine').querySelectorAll('[data-list]').forEach((b) => { b.onclick = () => useList(b.dataset.list); }); $('plAdd').onclick = addPlaylist; $('plUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') addPlaylist(); }); }
  }
  if ($('lCode')._c !== S.code) { $('lCode')._c = S.code; $('lCode').innerHTML = [...S.code].map((c, i) => `<span style="--i:${i}">${c}</span>`).join(''); }
  const st = S.room.settings || {};
  const m = MODES[st.mode || 'who'];
  const gen = genreOf(st);
  const ready = S.players.filter((p) => (gen !== 'all' || p.playlist) && around(p.id));
  const own = ready.filter((p) => p.playlist).length;
  const n = Math.max(ready.length, 1);
  const total = Math.min(st.per || 10, Math.floor(MAX_ROUNDS / n)) * n;
  const duo = own < 3 && st.mode !== 'blind' && st.mode !== 'year';
  { // only the bonuses this game can actually have
    const md = st.mode === 'playlist' ? 'intrus' : st.mode; const n3 = S.players.length >= 3;
    const list = md === 'mix' ? MIX3.map(([t]) => t).filter((t) => !duo || isQuiz(t)) : duo && !isQuiz(md) ? MIX2.map(([t]) => t) : [md];
    setHTML($('lRules'), list.map((t) => `<div class="bl"><b>${MODES[t].ic}</b><span><b>${MODES[t].name}</b> : ${RULES[t]}</span></div>`).join(''));
    $('bDuel').hidden = !(n3 && (md === 'mix' || md === 'blind' || md === 'year' || md === 'cover'));
  }
  setHTML($('lMode'), `<span class="chip" style="background:${m.bg}">${m.ic} ${m.name}</span>${gen !== 'all' ? `<span class="chip gen">${GENRES[gen].join(' ')}</span>` : ''}<span>${st.per} par joueur · ${st.time} s${st.audio === 'host' ? ' · son chez l\'hôte' : ''}</span>${S.isHost ? '<button class="setbtn" id="lSet">⚙︎ Réglages</button>' : ''}`);
  $('lCount').textContent = `· ${S.players.length}${S.players.length >= MAX_PLAYERS - 3 ? `/${MAX_PLAYERS}` : ''}`;
  keyed($('plist'), S.players, (p) => p.id, (p) => { const off = offFor(p.id) >= 10000; const nap = off && around(p.id); return `<div class="pitem ${off ? 'off' : ''}">${av(p)}<div class="n">${esc(p.name)}${p.id === pid ? ' <span class="muted small">(toi)</span>' : ''}${p.id === S.room.host_id ? '<span class="crown">HÔTE</span>' : ''}</div><div class="st ${off ? 'offl' : p.playlist ? 'ok' : ''}">${nap ? 'en veille' : off ? 'hors ligne' : p.playlist ? `${p.playlist.count} sons` : gen !== 'all' ? 'sans playlist' : '<span class="dots">choisit sa playlist</span>'}</div>${S.isHost && p.id !== pid ? `<button class="kick" data-kick="${p.id}" aria-label="Options pour ${esc(p.name)}">⋯</button>` : ''}</div>`; });
  if (S.isHost) {
    const ok = ready.length >= 2;
    setHTML($('lFoot'), `<p class="small" style="text-align:center;margin:0;font-weight:700">${ok ? `≈ ${total} manches${duo ? (gen === 'all' || st.mode === 'mix' || !isQuiz(st.mode) ? ' · avec moins de 3 playlists : Blind test, « C\'est sorti quand ? » et Pochette floutée' : '') : ready.length < S.players.length ? ' · ceux sans playlist votent quand même' : ''}` : gen !== 'all' ? 'Il faut au moins 2 joueurs connectés.' : 'Il faut au moins 2 joueurs connectés avec une playlist.'}</p><button class="btn main" id="start" ${ok && !S.preparingHere ? '' : 'disabled'}>Lancer la partie</button>`);
  } else {
    setHTML($('lFoot'), hostOff() ? hostOffHTML() : `<div class="wait"><span class="dots">En attente de l'hôte</span></div>`);
  }
}
$('lFoot').addEventListener('click', (e) => { if (e.target.closest('#start') && S.isHost) startGame(); });

function renderLoad() {
  if (!S.isHost) { $('loadTxt').textContent = 'L\'hôte prépare les sons'; $('loadBar').style.width = '40%'; $('loadSub').textContent = 'Ça prend quelques secondes.'; }
}

// who may answer this round
const hiddenIds = (rd) => (rd.type === 'who' ? (rd.owners || []) : rd.type === 'playlist' ? [rd.target] : rd.type === 'intrus' ? [rd.target, rd.odd] : []);
const voterIds = (rd) => S.players.map((p) => p.id).filter(online).filter((id) => !hiddenIds(rd).includes(id));
const isMine = (rd) => hiddenIds(rd).includes(pid);
// a player who missed the last two rounds (phone locked, gone to the kitchen) doesn't hold everybody back
const asleep = (id) => id !== pid && (S.miss?.[id] || 0) >= 2;
const inDuel = (rd) => !!rd.duel && rd.duel.includes(pid);
const isBettor = (rd) => !!rd.duel && !rd.duel.includes(pid);

// the small line under the answers: where the sound plays, or when it comes in
function playNote(rd) {
  if (S.room.settings?.audio === 'host' && !S.isHost) return '🔊 Le son joue sur le téléphone de l\'hôte';
  return '';
}
function renderPlay(fresh) {
  const rd = S.room.round; const total = S.room.queue_len;
  const type = rd.type || 'who';
  $('pRound').textContent = `${rd.i + 1}/${total}`;
  const me = byId(pid); $('pScore').textContent = `${me?.score ?? 0} pts${(me?.streak || 0) >= 2 ? ` · 🔥${me.streak}` : ''}`;
  const mv = S.myVotes[rd.i] || (S.myVotes[rd.i] = { sel: [], sent: false, joker: false, half: false });
  const cardsN = type === 'intrus' ? 5 : 4;
  const cardsHTML = (btn) => `<div class="cards${cardsN === 5 ? ' five' : ''}" id="pCards">` + Array.from({ length: cardsN }, (_, i) => `<${btn ? 'button' : 'div'} class="pcard hid" data-i="${i}">?</${btn ? 'button' : 'div'}>`).join('') + '</div>';
  if (fresh) {
    $('pMode').textContent = (rd.gold ? '💰 x2 · ' : '') + (rd.duel ? `⚔️ Duel · ${MODES[type].name}` : `${MODES[type].ic} ${MODES[type].name}`);
    const mt = $('pMode'); mt.style.animation = 'none'; void mt.offsetWidth; mt.style.animation = '';
    $('pDisc').classList.remove('hurry'); $('pCd').innerHTML = '';
    $('pDisc').classList.toggle('sm', type !== 'who' && type !== 'cover');
    ambient(null);
    const dn = rd.duel ? rd.duel.map((id) => esc(nameOf(id) || '?')) : null;
    const gold = rd.gold ? `<div class="goldtag">💰 ${rd.i + 1 === total ? 'Dernière manche' : 'Manche en or'} : tous les points x2</div>` : '';
    $('pIntro').innerHTML = (rd.duel
      ? `<div class="ic">⚔️</div><div class="k">Manche ${rd.i + 1} sur ${total} · ${MODES[type].name}</div><h2>Duel surprise&nbsp;!</h2><p><b>${dn[0]}</b> contre <b>${dn[1]}</b>. Le plus rapide gagne, les autres parient sur le gagnant.</p>${rd.first ? `<p>${RULES[type]}</p>` : ''}`
      : `<div class="ic">${MODES[type].ic}</div><div class="k">Manche ${rd.i + 1} sur ${total}</div><h2>${MODES[type].name}</h2><p>${RULES[type]}</p>`) + gold + (rd.first ? `<div class="gatewho" id="gateWho"></div>${S.isHost ? '<button class="btn ghost" id="gateSkip">Passer</button>' : ''}` : '');
    S.clip = false; S.blurPx = null;
    $('conf').innerHTML = ''; // no confetti from the last round on top of the next one
    const art = rd.track?.art;
    $('pLabel').innerHTML = (type === 'year' || type === 'cover') && art ? `<img src="${esc(art)}" alt=""${type === 'cover' ? ' id="pBlur" style="filter:blur(30px);transform:scale(1.25)"' : ''}>` : '<span class="qmark">?</span>';
    if (type === 'year' && art) ambient(art);
    const body = $('pBody'); body._h = null; body.innerHTML = '';
    const jokerLeft = me?.jokers ?? 2;
    const halfLeft = isQuiz(type) ? HALVES - Math.max(me?.stats?.half || 0, S.halfUsed || 0) : 0;
    const extras = () => (jokerLeft <= 0 && halfLeft <= 0 ? '' : `<div class="extras" id="pExtras">${jokerLeft > 0 ? `<button class="xbtn" id="pJoker">🃏 Joker x2 <small>${jokerLeft} restant${jokerLeft > 1 ? 's' : ''}</small></button>` : ''}${halfLeft > 0 ? `<button class="xbtn" id="pHalf">✂️ 50/50 <small>${halfLeft} restant${halfLeft > 1 ? 's' : ''}</small></button>` : ''}</div><div class="xhint" id="pXHint"></div>`);
    const choicesHTML = () => `<div class="choices" id="pChoices">${rd.choices.map((c, i) => `<button class="vote choice kr enter" style="--d:${[0, 50, 90, 120][i]}ms" data-c="${i}"><span class="lt">${'ABCD'[i]}</span><span class="ct"><b>${esc(shortTitle(c.t ?? c))}</b><small>${esc(c.a || '')}</small></span></button>`).join('')}</div>`;
    const duelBar = inDuel(rd) ? `<div class="duelbar">⚔️ Duel contre ${esc(nameOf(rd.duel.find((x) => x !== pid)) || '?')} · le plus rapide gagne</div>` : '';
    if (isMine(rd)) {
      const others = type === 'who' ? (rd.owners || []).filter((id) => id !== pid) : [];
      const txt = type === 'playlist' ? 'C\'est ta playlist !' : type === 'intrus' ? (rd.odd === pid ? 'L\'intrus, c\'est ton son !' : 'Ce sont tes sons !') : 'C\'est ton son !';
      const sub = type === 'intrus' && rd.target === pid ? `L'intrus est caché dedans. ` : '';
      body.innerHTML = (type === 'playlist' || type === 'intrus' ? cardsHTML(false) : '') + `<div class="card mine-round"><div style="font-size:40px">🤫</div><div class="big2">${txt}</div><div style="font-weight:700">${others.length ? `${names(others)} l'a aussi. ` : ''}${sub}Fais genre de rien, les autres cherchent…</div></div>`;
    } else if (isBettor(rd)) {
      body.innerHTML = `<div class="duel">${av(byId(rd.duel[0]) || { name: nameOf(rd.duel[0]) })}<span>vs</span>${av(byId(rd.duel[1]) || { name: nameOf(rd.duel[1]) })}</div><div class="q">Qui va gagner le duel&nbsp;?</div><div class="grid" id="pBets">${rd.duel.map((id) => { const p = byId(id) || { id, name: nameOf(id) }; return `<button class="vote" data-bet="${id}" style="--sel:${color(p)}">${av(p)}<span>${esc(p.name)}</span></button>`; }).join('')}</div><div class="xhint">+60 si ton champion gagne</div>`;
    } else if (type === 'blind' || type === 'cover') {
      body.innerHTML = `${duelBar}<div class="q">${type === 'cover' ? 'C\'est quel son&nbsp;?' : 'C\'est quoi ce titre&nbsp;?'}</div>${type === 'cover' ? '<div class="qsub" id="pCoverNote">🎵 Le son arrive dans un instant</div>' : ''}${extras()}${choicesHTML()}`;
    } else if (type === 'year') {
      body.innerHTML = `${duelBar}<div class="nowsong"><b>${esc(shortTitle(rd.track?.title || ''))}</b><small>${esc(rd.track?.artist || '')}</small></div><div class="q">C'est sorti quand&nbsp;?</div>${extras()}<div class="choices years" id="pChoices">${rd.choices.map((y, i) => `<button class="vote choice kr enter" style="--d:${[0, 50, 90, 120][i]}ms" data-c="${i}"><b class="yr">${esc(y)}</b></button>`).join('')}</div>`;
    } else if (type === 'intrus') {
      body.innerHTML = `${cardsHTML(true)}<div class="q">Lequel est l'intrus&nbsp;?</div><div class="xhint" id="pIntrHint">Écoute les 5 sons, puis touche celui qui ne vient pas de la même playlist</div>${extras()}<div class="qsub" style="margin-top:4px">Bonus +50 : l'intrus vient de qui&nbsp;?</div><div class="grid mini" id="pVotes"></div><button class="btn main submit" id="pSend" disabled>Valider</button>`;
    } else {
      body.innerHTML = `${type === 'playlist' ? cardsHTML(false) : ''}<div class="q">${type === 'playlist' ? 'C\'est la playlist de qui ?' : 'C\'est le son de qui ?'}</div>${type === 'who' ? '<div class="qsub">Ça peut être plusieurs personnes</div>' : ''}${type === 'who' ? extras() : ''}<div class="grid" id="pVotes"></div>${type === 'who' ? '<button class="btn main submit" id="pSend" disabled>Valider</button>' : ''}`;
    }
    S.cardsShown = -1;
  }
  const grid = $('pVotes');
  if (grid) {
    let opts = (rd.ids || []).filter((id) => id !== pid && !(type === 'intrus' && id === rd.target)).map(byId).filter(Boolean);
    if (type === 'intrus' && opts.length < 2) { opts = []; const q = grid.previousElementSibling; if (q && q.classList.contains('qsub')) q.style.display = 'none'; }
    keyed(grid, opts, (p) => p.id, (p) => `<button class="vote" data-id="${p.id}" style="--sel:${color(p)}">${av(p, '', false)}<span>${esc(p.name)}</span></button>`, stagger);
    const picked = type === 'intrus' ? [mv.sel[1]] : mv.sel;
    grid.querySelectorAll('.vote').forEach((b) => b.classList.toggle('sel', picked.includes(b.dataset.id)));
    grid.classList.toggle('locked', mv.sent);
  }
  const bets = $('pBets');
  if (bets) { bets.querySelectorAll('[data-bet]').forEach((b) => b.classList.toggle('sel', mv.sel[0] === b.dataset.bet)); bets.classList.toggle('locked', mv.sent); }
  const cards = $('pCards');
  if (cards && type === 'intrus' && !isMine(rd)) { cards.querySelectorAll('.pcard').forEach((c) => c.classList.toggle('pick', mv.sel[0] === +c.dataset.i)); cards.classList.toggle('locked', mv.sent); }
  const ch = $('pChoices');
  if (ch) { ch.querySelectorAll('.choice').forEach((b) => { b.classList.toggle('sel', mv.sel.includes(+b.dataset.c)); const out = !!mv.cut?.includes(+b.dataset.c); b.classList.toggle('cut', out); b.disabled = out; }); ch.classList.toggle('locked', mv.sent); }
  const jb = $('pJoker'); if (jb) { jb.classList.toggle('on', mv.joker); jb.disabled = mv.sent; }
  const hb = $('pHalf'); if (hb) { hb.classList.toggle('on', mv.half); hb.disabled = mv.sent || mv.half; if (mv.cut) hb.querySelector('small').textContent = 'activé'; }
  const xh = $('pXHint'); if (xh) { const t = mv.sent ? '' : mv.joker ? 'Joker activé ! Réponds : x2 si c\'est bon, -50 si c\'est faux' : mv.half ? 'Deux mauvaises réponses en moins' : 'Joker : x2 ou -50' + (hb ? ' · 50/50 : 2 mauvaises en moins' : ', à activer avant de répondre'); if (xh.textContent !== t) xh.textContent = t; }
  const send = $('pSend');
  if (send) {
    const ready = type === 'intrus' ? Number.isInteger(mv.sel[0]) : mv.sel.length > 0;
    send.disabled = mv.sent || !ready;
    send.textContent = mv.sent ? 'Réponse envoyée ✓' : type === 'who' && mv.sel.length > 1 ? `Valider (${mv.sel.length})` : 'Valider';
  }
  $('pNote').textContent = playNote(rd);
  renderVoted();
}
// the host may skip the rule when everybody knows it
$('pIntro').addEventListener('click', async (e) => {
  const rd = S.room?.round; const b = e.target.closest('#gateSkip');
  if (!b || !S.isHost || !rd?.first || rd.phase !== 'play' || rd.t0 - now() < 4200) return;
  busy(b, true, 'C\'est parti !'); buzz(10); sfx('pop');
  const { error } = await sb.from('rooms').update({ round: { ...rd, first: false, t0: Math.round(now() + 3400) } }).eq('code', S.code).eq('round->>i', String(rd.i)).eq('round->>phase', 'play').eq('round->>t0', String(rd.t0));
  if (error) busy(b, false, 'Passer'); refreshRoom();
});
// the owner of the song also "votes" at a random moment, so the dots never give the answer away
function fakeDone(rd, id) { let h = 7; for (const c of id + ':' + rd.i) h = (h * 31 + c.charCodeAt(0)) | 0; return now() > rd.t0 + 1800 + (Math.abs(h) % 5000); }
function renderVoted() {
  const rd = S.room?.round; if (!rd || rd.phase !== 'play') return;
  const done = new Set(S.votes.map((v) => v.player_id));
  const hidden = hiddenIds(rd);
  const vs = voterIds(rd);
  const allReal = vs.length > 0 && vs.every((id) => done.has(id));
  const list = S.players.filter((p) => online(p.id));
  keyed($('pVoted'), list, (p) => p.id, (p) => av(p, done.has(p.id) || (hidden.includes(p.id) && (allReal || fakeDone(rd, p.id))) ? 'y' : '', false));
}
async function sendVote(rd, sel) {
  const mv = S.myVotes[rd.i]; const code = S.code;
  mv.sent = mv.sending = true; renderPlay(false);
  buzz([10, 30, 10]); sfx('pop');
  if (!S.votes.some((v) => v.player_id === pid)) S.votes.push({ player_id: pid, guesses: sel }); renderVoted();
  const guessId = typeof sel[0] === 'string' ? sel[0] : null;
  const row = { room_code: code, round_idx: rd.i, player_id: pid, guess_id: guessId, guesses: sel, joker: !!mv.joker && !isBettor(rd), bluff: !!mv.half, voted_at: new Date(now()).toISOString() }; // "bluff" now keeps the 50/50
  let error = null;
  for (let a = 0; a < 4; a++) { // bad network: try again with the time of the first tap
    ({ error } = await sb.from('votes').upsert(row));
    if (!error || S.code !== code || S.room?.round?.i !== rd.i || S.room.round.phase !== 'play') break;
    await new Promise((ok) => setTimeout(ok, 400 * (a + 1)));
  }
  mv.sending = false;
  if (error) { mv.sent = false; S.votes = S.votes.filter((v) => v.player_id !== pid); if (S.room?.round?.i === rd.i && S.room.round.phase === 'play') { renderPlay(false); toast('Réponse pas envoyée, réessaie'); } }
  refreshVotes();
}
$('pBody').addEventListener('click', (e) => {
  const rd = S.room?.round; if (!rd || rd.phase !== 'play' || isMine(rd)) return;
  const mv = S.myVotes[rd.i]; if (!mv || mv.sent) return;
  if (e.target.closest('#pJoker')) { mv.joker = !mv.joker; buzz(8); sfx('card'); renderPlay(false); return; }
  if (e.target.closest('#pHalf')) {
    if (mv.half) return; mv.half = true;
    getQueue().then((q) => {
      const it = q?.[rd.i];
      if (!it || !rd.choices || mv.sent) { mv.half = false; return; }
      const me = byId(pid); S.halfUsed = Math.max(S.halfUsed || 0, me?.stats?.half || 0) + 1;
      mv.cut = shuffle(rd.choices.map((_, i) => i).filter((i) => i !== it.answer)).slice(0, 2);
      buzz(10); sfx('card'); if (S.room?.round?.i === rd.i && S.room.round.phase === 'play') renderPlay(false);
    });
    return;
  }
  const early = () => { if (now() >= rd.t0) return false; toast('Attends que ça démarre'); return true; };
  if (e.target.closest('#pSend')) {
    if (early()) return;
    if (rd.type === 'intrus') { if (Number.isInteger(mv.sel[0])) sendVote(rd, [mv.sel[0], mv.sel[1] || null]); }
    else if (mv.sel.length) sendVote(rd, mv.sel.slice());
    return;
  }
  const bet = e.target.closest('[data-bet]');
  if (bet) { mv.sel = [bet.dataset.bet]; sendVote(rd, mv.sel.slice()); return; }
  const card = e.target.closest('.pcard');
  if (card && rd.type === 'intrus') {
    if (card.classList.contains('hid')) return;
    const k = +card.dataset.i;
    // once the 5 songs have played, touching one plays it again
    if (S.cardsShown >= (rd.cards?.length || 5) && rd.cards?.[k]?.preview) { playClip(rd.cards[k].preview); S.clip = true; }
    mv.sel = [k, mv.sel[1] || null]; buzz(8); sfx('card'); renderPlay(false); return;
  }
  const c = e.target.closest('.choice');
  if (c) { if (mv.cut?.includes(+c.dataset.c) || early()) return; mv.sel = [+c.dataset.c]; sendVote(rd, mv.sel.slice()); return; }
  const b = e.target.closest('.vote'); if (!b || !b.dataset.id) return;
  const id = b.dataset.id;
  if (rd.type === 'who') {
    mv.sel = mv.sel.includes(id) ? mv.sel.filter((x) => x !== id) : [...mv.sel, id];
    buzz(8); sfx('card'); renderPlay(false);
  } else if (rd.type === 'intrus') {
    mv.sel = [mv.sel[0], mv.sel[1] === id ? null : id]; buzz(8); sfx('card'); renderPlay(false);
  } else { mv.sel = [id]; sendVote(rd, [id]); }
});

function countUp(el, from, to, ms) {
  if (reduced || from === to) { el.textContent = to; return; }
  const t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / ms); const e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function guessText(rd, x) {
  const extra = (x.joker === 'win' ? ' · 🃏 x2' : x.joker === 'lose' ? ' · 🃏 raté' : '') + (x.tags || []).map((t) => ' · ' + esc(t)).join('');
  if (x.role === 'owner') {
    if (rd.type === 'intrus') return (x.id === rd.odd ? 'son son a servi d\'intrus 🤫' : 'c\'était sa playlist 🤫');
    return rd.type === 'playlist' ? 'c\'était sa playlist 🤫' : 'il était dans sa playlist 🤫';
  }
  const g = x.guesses || [];
  if (x.role === 'bet') return g.length ? 'a parié sur ' + esc(nameOf(g[0]) || '?') : 'pas de pari';
  if (!g.length) return 'pas de réponse' + extra;
  const duel = x.role === 'duel' && x.id === rd.winner ? ' · ⚔️ vainqueur' : '';
  if (rd.type === 'blind' || rd.type === 'cover') { const c = rd.choices?.[g[0]]; return '« ' + esc(shortTitle(c?.t ?? c ?? '?')) + ' »' + duel + extra; }
  if (rd.type === 'year') return 'a dit ' + esc(rd.choices?.[g[0]] ?? '?') + duel + extra;
  if (rd.type === 'intrus') { const c = rd.cards?.[g[0]]; return '« ' + esc(shortTitle(c?.title || '?')) + ' »' + (g[1] ? ' · ' + esc(nameOf(g[1]) || '?') : '') + extra; }
  return 'a dit ' + names(g) + extra;
}
function renderReveal() {
  const rd = S.room.round; const total = S.room.queue_len;
  const type = rd.type || 'who';
  $('rRound').textContent = `${rd.i + 1}/${total}`;
  const res = rd.results || [];
  const myRes = res.find((x) => x.id === pid);
  const me = byId(pid);
  if (S.revealDrawn !== rd.i) {
    S.revealDrawn = rd.i;
    S.miss = S.miss || {};
    if (!rd.void) res.forEach((x) => { if (x.role !== 'owner') S.miss[x.id] = x.guesses?.length ? 0 : (S.miss[x.id] || 0) + 1; });
    // L'intrus: the odd song plays during the results. Pochette floutée: if everyone answered before the music came in, it plays now
    if (wantsAudio() && !rd.void) {
      if (type === 'intrus' && rd.cards?.[rd.answer]?.preview) { clearTimeout(playTimer); playClip(rd.cards[rd.answer].preview, rd.shown); S.clip = true; }
      else if (type === 'cover' && rd.track?.preview && (decks[cur].paused || decks[cur].dataset.src !== rd.track.preview)) { clearTimeout(playTimer); playClip(rd.track.preview, rd.shown); S.clip = true; }
    }
    $('rScore').textContent = `${myRes?.total ?? me?.score ?? 0} pts`;
    const pl = type === 'playlist'; const it = type === 'intrus';
    $('rDisc').style.display = pl || it ? 'none' : '';
    $('rCards').style.display = pl || it ? '' : 'none';
    $('rCards').classList.toggle('five', it);
    if (pl || it) $('rCards').innerHTML = (rd.cards || []).map((c, i) => { const odd = it && i === rd.answer ? ' odd' : ''; return c.art ? `<img class="${odd}" src="${esc(c.art)}" alt="" style="--i:${i}">` : `<span class="ph${odd}" style="--i:${i}"></span>`; }).join('');
    ambient(pl ? rd.cards?.[0]?.art : it ? rd.cards?.[rd.answer]?.art : rd.track?.art);
    $('rLabel').innerHTML = rd.track?.art ? `<img src="${esc(rd.track.art)}" alt="">` : 'ON<br>REPEAT';
    const oddCard = it ? rd.cards?.[rd.answer] : null;
    $('rTitle').textContent = pl ? '' : it ? shortTitle(oddCard?.title) : shortTitle(rd.track?.title); $('rArtist').textContent = pl ? '' : it ? (oddCard?.artist || '') : (rd.track?.artist || '');
    const ownIds = (pl ? [rd.target] : it ? [rd.odd] : (rd.owners || [])).filter(Boolean);
    $('rWho').textContent = rd.void ? `${(rd.gone || []).join(', ') || 'Le joueur'} a quitté la partie` : it ? 'L\'intrus était le son de' : type === 'year' ? `Sorti en ${rd.track?.year ?? rd.choices?.[rd.answer] ?? '?'}${ownIds.length ? ' · le son de' : ''}` : !ownIds.length ? '' : pl ? 'C\'était la playlist de' : type === 'blind' || type === 'cover' ? 'Le son de' : 'C\'était dans la playlist de';
    const owners = rd.void ? [] : ownIds.map((id) => byId(id) || { id, name: nameOf(id) || '?', color: 0 });
    $('rOwners').innerHTML = owners.map((p, i) => `<span class="owner" style="background:${color(p)};--i:${i}">${av(p)}${esc(p.name)}</span>`).join('');
    const winner = rd.winner ? nameOf(rd.winner) : null;
    $('rSub').textContent = it && !rd.void ? `Les 4 autres : la playlist ${deN(nameOf(rd.target))}` : rd.duel ? (winner ? `⚔️ ${winner} gagne le duel` : '⚔️ Personne n\'a gagné le duel') : '';
    document.querySelectorAll('#s-reveal .song .ti, #s-reveal .song .ar, #rWho, #rRes').forEach((el) => { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; });
    const mb = $('rMine');
    mb.className = 'mybanner';
    let good = false;
    if (rd.gold && !rd.void) $('rSub').textContent = [$('rSub').textContent, '💰 Points x2'].filter(Boolean).join(' · ');
    if (rd.void) mb.textContent = 'Manche annulée';
    else if (myRes?.joker === 'lose') mb.textContent = `Joker raté… ${myRes.gain}`;
    else if (myRes?.role === 'bet') { mb.textContent = myRes.ok ? `Bon pari ! +${myRes.gain}` : 'Mauvais pari'; good = !!myRes.ok; }
    else if (myRes?.role === 'duel' && myRes.id === rd.winner) { mb.textContent = `Duel gagné ⚔️ +${myRes.gain}`; good = true; }
    else if (myRes?.role === 'owner') { mb.textContent = myRes.gain ? `Bien caché ! +${myRes.gain}` : 'Grillé 😅'; good = myRes.gain > 0; }
    else if (myRes?.gain > 0) { mb.textContent = (myRes.ok ? (isQuiz(type) ? 'Trouvé !' : 'Bien vu !') : 'Presque…') + ` +${myRes.gain}` + ((myRes.streak || 0) >= 5 ? ' · 🔥 x2' : (myRes.streak || 0) >= 3 ? ' · 🔥 x1,5' : ''); good = true; }
    else if (myRes?.guesses?.length) mb.textContent = 'Raté…';
    else mb.textContent = 'Trop lent !';
    if (good) mb.classList.add('good');
    void mb.offsetWidth; mb.classList.add('go');
    if (!rd.void) setTimeout(() => { if (good) { sfx('good'); buzz([20, 40, 30]); if (myRes.ok || myRes.role === 'owner') confetti(34); } else if (myRes && myRes.role !== 'bet') sfx('bad'); }, 550);
    const rows = res.map((x) => ({ ...x, p: byId(x.id), before: x.before ?? Math.max(0, (x.total ?? 0) - x.gain) })).filter((x) => x.p);
    const before = rows.slice().sort((a, b) => b.before - a.before);
    const box = $('rRes');
    box.innerHTML = before.map((x, i) => `<div class="ritem ${x.id === pid ? 'me' : ''}" data-id="${x.id}"><span class="rk">${i + 1}</span>${av(x.p)}<div><div class="nm">${esc(x.p.name)}${(x.streak || 0) >= 2 ? `<span class="fire">🔥${x.streak}</span>` : ''}</div><div class="g">${guessText(rd, x)}</div></div><span class="gain ${x.gain > 0 ? 'good' : x.gain < 0 ? 'bad' : 'zero'}" style="--i:${i}">${x.gain > 0 ? '+' + x.gain : x.gain < 0 ? x.gain : '0'}</span><span class="tot">${x.before}</span></div>`).join('');
    const ri = rd.i;
    setTimeout(() => {
      if (S.revealDrawn !== ri) return;
      box.querySelectorAll('.ritem').forEach((el) => { const x = rows.find((r) => r.id === el.dataset.id); countUp(el.querySelector('.tot'), x.before, x.total ?? x.before + x.gain, 700); });
    }, 1300);
    setTimeout(() => {
      if (S.revealDrawn !== ri) return;
      const els = [...box.querySelectorAll('.ritem')];
      const first = new Map(els.map((el) => [el, el.getBoundingClientRect().top]));
      rows.slice().sort((a, b) => (b.total ?? 0) - (a.total ?? 0)).forEach((x, i) => { const el = box.querySelector(`[data-id="${x.id}"]`); box.appendChild(el); el.querySelector('.rk').textContent = i + 1; });
      if (reduced) return;
      els.forEach((el) => {
        const dy = first.get(el) - el.getBoundingClientRect().top;
        if (dy) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 550, easing: 'cubic-bezier(.2,1.2,.35,1)' });
      });
    }, 2150);
  }
  const last = rd.i + 1 >= total;
  if (!$('nextBar')) $('rFoot').innerHTML = `<div class="nextbar"><i id="nextBar"></i></div><div id="rNext"></div>`;
  updateRevealFoot(last);
}
function updateRevealFoot(last) {
  const rd = S.room?.round; if (!rd || rd.phase !== 'reveal') return;
  const left = Math.max(0, rd.next - now());
  const s = Math.ceil(left / 1000);
  if ($('nextBar')) $('nextBar').style.transform = `scaleX(${Math.min(1, left / REVEAL_MS)})`;
  // only the host moves on, for everybody; the others just watch the bar (it moves on by itself at the end)
  const box = $('rNext'); if (!box) return;
  const going = S.advancingFor === rd.i;
  const lbl = last ? 'Voir le classement' : 'Suivant';
  // build once, then only change the text, so a tap is never lost while the countdown ticks
  setHTML(box, S.isHost ? `<button class="btn main" id="nextBtn" style="width:100%"><span id="nbL"></span> <span id="nbS" style="opacity:.45;font-weight:600"></span></button>` : `<div class="wait small" id="nbW"></div>`);
  const put = (id, v) => { const e = $(id); if (e && e.textContent !== v) e.textContent = v; };
  if (S.isHost) { put('nbL', going ? '…' : lbl); put('nbS', going ? '' : String(s)); $('nextBtn').disabled = going; }
  else put('nbW', `${last ? 'Classement' : 'Manche suivante'} dans ${s} s · l'hôte peut passer avant`);
}
$('rFoot').addEventListener('click', (e) => {
  if (!e.target.closest('#nextBtn') || !S.isHost) return;
  const rd = S.room?.round; if (!rd || rd.phase !== 'reveal') return;
  buzz(10); sfx('pop'); advance(rd.i); updateRevealFoot(rd.i + 1 >= S.room.queue_len);
});

function renderEnd() {
  stopAudio();
  S.final = S.final || {};
  S.players.forEach((p) => (S.final[p.id] = { ...p }));
  const ps = Object.values(S.final).sort((a, b) => b.score - a.score);
  const rk = (i) => ps.findIndex((x) => x.score === ps[i].score) + 1;
  const ho = hostOff();
  const k = 'end-' + ho + ps.map((p) => p.id + p.score).join();
  if (S.screen === 'end' && S.endKey === k) return;
  const firstTime = S.screen !== 'end';
  S.endKey = k;
  const podium = [ps[1], ps[0], ps[2]];
  const h = [130, 180, 95];
  const d = firstTime ? [1.0, 1.8, 0.2] : [0, 0, 0];
  $('ePod').innerHTML = podium.map((p, i) => p ? `<div class="pod" style="--d:${d[i]}s"><div class="who2">${rk(ps.indexOf(p)) === 1 ? '<span class="crownico">👑</span>' : ''}${av(p)}<div class="nm">${esc(p.name)}</div><div class="sc">${p.score} pts</div></div><div class="blk" style="height:${h[i]}px;background:${color(p)}">${rk(ps.indexOf(p))}</div></div>` : '<div></div>').join('');
  $('eList').innerHTML = ps.map((p, i) => `<div class="ritem ${p.id === pid ? 'me' : ''}"><span class="rk">${rk(i)}</span>${av(p)}<div>${esc(p.name)}${p.id === pid ? ' <span class="muted small">(toi)</span>' : ''}</div><span class="tot" style="margin-left:auto">${p.score}</span></div>`).join('');
  renderAwards(ps);
  $('eFoot').innerHTML = (S.isHost ? `<button class="btn main" id="again">Rejouer</button>` : ho ? hostOffHTML() : `<div class="wait">L'hôte peut relancer une partie</div>`) + `<button class="btn ghost" id="quit">Quitter</button>`;
  if (S.isHost) $('again').onclick = replay;
  $('quit').onclick = leaveRoom;
  if (firstTime) {
    show('end');
    setTimeout(() => { sfx('win'); confetti(ps[0]?.id === pid ? 110 : 60); buzz([30, 60, 30]); }, 2300);
  }
}

// ================= awards (end of the game) =================
async function renderAwards(ps) {
  const box = $('eAwards'); const key = S.code + ':' + ps.map((p) => p.id + (p.stats?.ans || 0)).join();
  if (box._k === key) return; box._k = key;
  const st = (p) => ({ ans: 0, ok: 0, ms: 0, fooled: 0, best: 0, jok: 0, ...(p.stats || {}) });
  const out = [];
  const best = (score, min) => { let w = null, v = -Infinity; for (const p of ps) { const x = score(p); if (x != null && x > v && x >= min) { v = x; w = p; } } return w ? { p: w, v } : null; };
  // songs everybody has, for "soulmates" and "unique taste"
  let sets = S.awardSets?.code === S.code ? S.awardSets.sets : null;
  if (!sets) {
    const { data } = await sb.from('players').select('id,tracks').eq('room_code', S.code);
    sets = {}; (data || []).forEach((r) => { sets[r.id] = new Set((r.tracks || []).map(songKey)); });
    S.awardSets = { code: S.code, sets };
  }
  let pair = null;
  for (let a = 0; a < ps.length; a++) for (let b = a + 1; b < ps.length; b++) {
    const A = sets[ps[a].id], B = sets[ps[b].id]; if (!A || !B) continue;
    let n = 0; for (const k of A) if (B.has(k)) n++;
    if (n >= 2 && (!pair || n > pair.n)) pair = { a: ps[a], b: ps[b], n };
  }
  if (pair) out.push({ t: '💞 Âmes sœurs musicales', who: [pair.a, pair.b], d: `${pair.n} son${pair.n > 1 ? 's' : ''} en commun` });
  const fast = best((p) => { const x = st(p); return x.ok >= 2 ? -x.ms / x.ok : null; }, -Infinity);
  if (fast) out.push({ t: '⚡ Le plus rapide', who: [fast.p], d: `${(-fast.v / 1000).toFixed(1).replace('.', ',')} s par bonne réponse` });
  const sniper = best((p) => { const x = st(p); return x.ans >= 3 ? x.ok / x.ans : null; }, 0.01);
  if (sniper) out.push({ t: '🎯 Sniper', who: [sniper.p], d: `${Math.round(sniper.v * 100)} % de bonnes réponses` });
  const fire = best((p) => st(p).best, 3);
  if (fire) out.push({ t: '🔥 En feu', who: [fire.p], d: `série de ${fire.v} bonnes réponses` });
  const bluff = best((p) => st(p).fooled, 1);
  if (bluff) out.push({ t: '🤫 Bien caché', who: [bluff.p], d: `a piégé les autres ${bluff.v} fois` });
  const joker = best((p) => st(p).jok, 1);
  if (joker) out.push({ t: '🃏 Flambeur', who: [joker.p], d: `${joker.v} joker${joker.v > 1 ? 's' : ''} gagnant${joker.v > 1 ? 's' : ''}` });
  if (ps.length >= 3) {
    const uniq = best((p) => { const A = sets[p.id]; if (!A || A.size < 5) return null; let shared = 0; for (const k of A) if (ps.some((o) => o.id !== p.id && sets[o.id]?.has(k))) shared++; return 1 - shared / A.size; }, 0);
    if (uniq) out.push({ t: '🦄 Goûts uniques', who: [uniq.p], d: `${Math.round(uniq.v * 100)} % de sons que personne d'autre n'a` });
  }
  if (box._k !== key) return;
  box.innerHTML = out.map((a, i) => `<div class="award" style="--i:${i}"><div class="t">${a.t}</div><div class="w">${a.who.map((p) => av(p)).join('')}<span>${a.who.map((p) => esc(p.name)).join(' & ')}</span></div><small>${a.d}</small></div>`).join('');
}

function confetti(n) {
  if (reduced) return;
  const box = $('conf');
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.style.left = Math.random() * 100 + 'vw';
    c.style.background = COLORS[i % COLORS.length];
    c.style.animationDuration = 1.6 + Math.random() * 1.8 + 's';
    c.style.animationDelay = Math.random() * 0.5 + 's';
    box.appendChild(c);
    setTimeout(() => c.remove(), 4300);
  }
}

// ================= frame loop =================
function tick() {
  const r = S.room;
  if (r?.status === 'playing' && r.round) {
    const rd = r.round; const t = now();
    if (rd.phase === 'play' && S.screen === 'play') {
      const pre = rd.t0 - t;
      const n = pre > 0 ? Math.ceil(pre / 1000) : 0;
      if (n !== S.lastCd) {
        S.lastCd = n;
        $('pCd').innerHTML = n > 0 && n <= 3 ? `<span>${n}</span>` : '';
        if (n > 0 && n <= 3) { sfx('tick'); buzz(10); }
      }
      const left = rd.t0 + rd.dur - t;
      const frac = pre > 0 ? 1 : Math.max(0, left / rd.dur);
      $('pRing').style.transform = `scaleX(${frac})`;
      const el = Math.max(0, Math.min(rd.dur, -pre)) / 1000; const rem = rd.dur / 1000 - el;
      const fmt = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
      const t1 = fmt(el), t2 = '-' + fmt(Math.ceil(rem));
      if ($('pT1').textContent !== t1) $('pT1').textContent = t1;
      if ($('pT2').textContent !== t2) $('pT2').textContent = t2;
      $('pIntro').classList.toggle('on', pre > 3200);
      const gw = $('gateWho'); if (gw) { const gt = `Ça démarre tout seul dans ${Math.max(1, Math.ceil((pre - 3200) / 1000))} s`; if (gw.textContent !== gt) gw.textContent = gt; }
      $('pVinyl').classList.toggle('paused', pre > 0);
      const hurry = pre <= 0 && left < 5000 && left > 0;
      if (hurry !== S.hurry) { S.hurry = hurry; $('pDisc').classList.toggle('hurry', hurry); }
      const a = decks[cur];
      $('pEq').classList.toggle('off', pre > 0 || (wantsAudio() && (a.paused || S.muted)));
      if (!S.lastDots || t - S.lastDots > 300) { S.lastDots = t; renderVoted(); }
      const mv = S.myVotes[rd.i];
      if (mv && !mv.sent && left < 900 && left > 0 && !isMine(rd)) {
        if (rd.type === 'who' && mv.sel.length) sendVote(rd, mv.sel.slice());
        if (rd.type === 'intrus' && Number.isInteger(mv.sel[0])) sendVote(rd, [mv.sel[0], mv.sel[1] || null]);
      }
      if (rd.type === 'intrus') { const h = $('pIntrHint'); const t = S.cardsShown >= (rd.cards?.length || 5) ? 'Touche un son pour le réécouter et le choisir' : 'Écoute les 5 sons, puis touche celui qui ne vient pas de la même playlist'; if (h && h.textContent !== t) h.textContent = t; }
      if (rd.type === 'cover') { const cn = $('pCoverNote'); const nt = t < audioT0(rd) ? '🎵 Le son arrive dans un instant' : '🎵 Écoute bien, le son est là'; if (cn && cn.textContent !== nt) cn.textContent = nt; }
      if (rd.type === 'cover') {
        // the cover sharpens slowly: very blurry at the start, sharp at the end
        const p = pre > 0 ? 0 : Math.min(1, -pre / rd.dur);
        const px = Math.round(30 * Math.pow(1 - p, 1.6) * 2) / 2;
        if (px !== S.blurPx) { S.blurPx = px; const im = $('pBlur'); if (im) { im.style.filter = `blur(${px}px)`; im.style.transform = `scale(${1 + px / 120})`; } }
      }
      if ((rd.type === 'playlist' || rd.type === 'intrus') && $('pCards')) {
        const n = rd.cards?.length || 4; const step = rd.type === 'intrus' ? 0.15 : 0.2;
        const shown = pre > 0 ? 0 : Math.min(n, 1 + Math.floor(-pre / (rd.dur * step)));
        if (shown !== S.cardsShown) {
          S.cardsShown = shown;
          $('pCards').querySelectorAll('.pcard').forEach((el) => {
            const i = +el.dataset.i; const c = rd.cards?.[i];
            if (i < shown && c && el.classList.contains('hid')) {
              el.classList.remove('hid'); el.classList.add('in');
              if (i > 0 && i === shown - 1) { playClip(c.preview, rd.t0 + i * rd.dur * step); S.clip = true; }
              const nx = rd.cards?.[i + 1]; if (nx) preload(nx.preview);
              el.innerHTML = `${c.art ? `<img src="${esc(c.art)}" alt="">` : '<span class="ph"></span>'}<div><div class="t">${esc(shortTitle(c.title))}</div><div class="a">${esc(c.artist)}</div></div>`;
              sfx('card');
            }
            el.classList.toggle('now', i === shown - 1 && !el.classList.contains('hid'));
          });
        }
      }
    } else if (rd.phase === 'reveal') updateRevealFoot(rd.i + 1 >= r.queue_len);
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// ================= host logic =================
// with 2 players, "whose song?" has only one possible answer, so Mix uses the quiz modes only
const MIX3 = [['who', 0.25], ['blind', 0.2], ['intrus', 0.15], ['year', 0.17], ['cover', 0.23]];
const MIX2 = [['blind', 0.4], ['year', 0.3], ['cover', 0.3]];
// "de Léa" but "d'Axel"
const deN = (n) => (/^[aeiouyhàâäéèêëîïôöûüœæ]/i.test(n || '') ? 'd\'' : 'de ') + (n || '?');
const isQuiz = (t) => t === 'blind' || t === 'year' || t === 'cover';
function roundTypes(mode, n, players) {
  const duo = players < 3;
  if (mode === 'playlist') mode = 'intrus'; // old setting: Playlist mystère became L'intrus
  if (mode !== 'mix' && !(duo && (mode === 'who' || mode === 'intrus'))) return Array(n).fill(mode);
  const table = duo ? MIX2 : MIX3;
  const out = table.map(([t]) => t).slice(0, n); // every mode shows up at least once
  while (out.length < n) { let r = Math.random(); out.push((table.find(([, w]) => (r -= w) < 0) || table[0])[0]); }
  return shuffle(out);
}
// wrong answers that never give the right one away: either 4 songs by the same artist, or 4 different artists
function pickDecoys(s, pool) {
  const ma = mainArtist(s.artist); const ct = cleanTitle(s.title);
  const cands = shuffle(pool.filter((t) => t && t.title && cleanTitle(t.title) !== ct));
  const same = []; const sameT = new Set([ct]);
  for (const t of cands) { const c = cleanTitle(t.title); if (mainArtist(t.artist) !== ma || sameT.has(c)) continue; sameT.add(c); same.push(t); if (same.length === 3) break; }
  const diff = []; const arts = new Set([ma]); const diffT = new Set([ct]);
  for (const t of cands) { const a = mainArtist(t.artist); const c = cleanTitle(t.title); if (!a || arts.has(a) || diffT.has(c)) continue; arts.add(a); diffT.add(c); diff.push(t); if (diff.length === 3) break; }
  if (same.length === 3 && (diff.length < 3 || Math.random() < 0.5)) return same;
  return diff.length === 3 ? diff : null;
}
// 4 years, at least 2 years apart, so a remaster one year off never makes two answers "right"
function yearChoices(y) {
  const max = new Date().getFullYear(); const out = [y];
  for (const o of shuffle([-9, -7, -5, -4, -3, -2, 2, 3, 4, 5, 7, 9])) {
    const v = y + o; if (v > max || v < 1950 || out.some((x) => Math.abs(x - v) < 2)) continue;
    out.push(v); if (out.length === 4) break;
  }
  return out.length === 4 ? out.sort((a, b) => a - b) : null;
}
function makeRound(type, s, own, pool) {
  if (type === 'cover' && s.art) {
    // the decoys must come from other artists, or several answers could have the same cover
    const d = pickDecoys(s, pool.filter((t) => mainArtist(t.artist) !== mainArtist(s.artist) && (!t.art || t.art !== s.art)));
    if (d) { const right = { t: s.title, a: s.artist }; const choices = shuffle([right, ...d.map((x) => ({ t: x.title, a: x.artist }))]); return { type: 'cover', ...s, owners: own, choices, answer: choices.indexOf(right) }; }
  }
  if (type === 'year' && s.year) { const ys = yearChoices(s.year); if (ys) return { type: 'year', ...s, owners: own, choices: ys, answer: ys.indexOf(s.year) }; }
  if (isQuiz(type)) {
    const d = pickDecoys(s, pool);
    if (d) { const right = { t: s.title, a: s.artist }; const choices = shuffle([right, ...d.map((x) => ({ t: x.title, a: x.artist }))]); return { type: 'blind', ...s, owners: own, choices, answer: choices.indexOf(right) }; }
  }
  return { type: 'who', ...s, owners: own };
}
// the list of rounds lives in its own table: it is big, and phones only need it at the end of a round
async function getQueue() {
  const want = S.room?.qv || 0;
  if (!want) return null;
  if (S.queue && S.qv === want) return S.queue;
  if (!S.qFetch) {
    const code = S.code;
    S.qFetch = sb.from('room_queues').select('queue,qv').eq('code', code).maybeSingle()
      .then(({ data }) => { if (data && S.code === code && Number(data.qv) === (S.room?.qv || 0)) { S.queue = data.queue; S.qv = Number(data.qv); } })
      .catch(() => { })
      .finally(() => { S.qFetch = null; });
  }
  await S.qFetch;
  return S.queue && S.qv === (S.room?.qv || 0) ? S.queue : null;
}
async function startGame() {
  if (S.preparingHere || S.room?.status !== 'lobby') return;
  S.preparingHere = true; S.prepCancel = false;
  const btn = $('start'); busy(btn, true, '<span class="spinner"></span>'); $('lFoot')._h = null;
  const st = S.room.settings;
  const mode = st.mode || 'mix';
  const code = S.code;
  await sb.from('votes').delete().eq('room_code', code);
  const { data: claimed } = await sb.from('rooms').update({ status: 'preparing', round: { prep: Math.round(now()) }, queue: null }).eq('code', code).eq('status', 'lobby').select('code');
  if (!claimed?.length) { S.preparingHere = false; return; }
  $('loadTxt').textContent = 'On prépare les sons'; $('loadBar').style.width = '4%';
  try {
    const { data: pl } = await sb.from('players').select('id,name,tracks').eq('room_code', code);
    const genre = genreOf(st);
    let ps = (pl || []).filter((p) => p.tracks?.length && around(p.id)); // phones gone for more than 3 minutes don't bring their songs
    const crowd = genre === 'all' ? ps.length : (pl || []).filter((p) => around(p.id)).length;
    if (crowd < 2) throw new Error('players');
    const per = Math.max(1, Math.min(st.per || 10, Math.floor(MAX_ROUNDS / crowd)));
    let hits = [];
    if (genre !== 'all') {
      $('loadTxt').textContent = `On cherche les sons ${GENRES[genre][1]}`; $('loadSub').textContent = 'D\'abord dans vos playlists, puis dans les hits.';
      const artists = shuffle([...new Map(ps.flatMap((p) => p.tracks).map((t) => [mainArtist(t.artist), t.artist.split(/,|&|\s(?:feat\.?|ft\.?)\s/i)[0].trim()])).values()]).slice(0, 300);
      let res = null;
      for (let a = 0; a < 2 && !res?.tracks; a++) res = (await sb.functions.invoke('genre', { body: { genre, artists } })).data;
      hits = res?.tracks || []; if (!hits.length) throw new Error('genre');
      const era = genre[0] === 'y'; // a decade is about the song, not the artist
      const songsOk = new Set(hits.map(songKey)); const artOk = new Set([...(res.artists || []), ...(era ? [] : hits.map((t) => mainArtist(t.artist)))]);
      ps = ps.map((p) => ({ ...p, tracks: p.tracks.filter((t) => songsOk.has(songKey(t)) || artOk.has(mainArtist(t.artist))) })).filter((p) => p.tracks.length);
      $('loadTxt').textContent = 'On prépare les sons';
    }
    const { data: qrow } = await sb.from('room_queues').select('used').eq('code', code).maybeSingle();
    const used = new Set(qrow?.used || st.used || []);
    // who owns which song (same title + main artist = same song)
    const owners = new Map();
    const allTracks = [];
    for (const p of ps) for (const t of p.tracks) { const k = songKey(t); if (!owners.has(k)) { owners.set(k, new Set()); allTracks.push(t); } owners.get(k).add(p.id); }
    for (const t of hits) if (!owners.has(songKey(t))) allTracks.push(t);
    const plans = ps.map((p) => {
      let types = roundTypes(mode, per, ps.length);
      const uniq = new Set(p.tracks.map(songKey)).size;
      const needOf = (ts) => ts.reduce((s, x) => s + (x === 'playlist' || x === 'intrus' ? 4 : 1), 0);
      while (needOf(types) > uniq && types.some((t) => t === 'playlist' || t === 'intrus')) { const k = types.findIndex((t) => t === 'playlist' || t === 'intrus'); types[k] = 'blind'; }
      types = types.filter(Boolean).slice(0, uniq);
      return { p, types, need: needOf(types), years: types.includes('year') || types.includes('intrus') };
    });
    // each L'intrus round needs one song from somebody else: everyone brings a few spare songs
    const intrusTotal = plans.reduce((s, x) => s + x.types.filter((t) => t === 'intrus').length, 0);
    const spare = intrusTotal ? Math.ceil(intrusTotal / Math.max(1, ps.length - 1)) + 1 : 0;
    plans.forEach((x) => { x.need = Math.min(x.need + spare, new Set(x.p.tracks.map(songKey)).size); });
    let got = 0; const need = Math.max(1, plans.reduce((s, x) => s + x.need, 0));
    const bump = () => { got++; $('loadBar').style.width = Math.min(100, 4 + 96 * got / Math.max(1, need)) + '%'; $('loadSub').textContent = `${Math.min(got, need)} / ${need} sons prêts`; };
    const taken = new Set();
    const pickFor = async ({ p, need, years }) => {
      const seen = new Set();
      const all = p.tracks.filter((t) => { const k = songKey(t); if (seen.has(k)) return false; seen.add(k); return true; });
      const fresh = shuffle(all.filter((t) => !used.has(songKey(t))));
      const pool = fresh.length >= need ? fresh : [...fresh, ...shuffle(all.filter((t) => used.has(songKey(t))))];
      const out = []; let idx = 0; let tries = 0;
      while (out.length < need && idx < pool.length && tries++ < 6) {
        const batch = [];
        while (batch.length < Math.min(40, (need - out.length) + 4) && idx < pool.length) { const t = pool[idx++]; if (!taken.has(songKey(t))) batch.push(t); }
        if (!batch.length) break;
        let res = null;
        for (let a = 0; a < 2 && !res; a++) { const { data } = await sb.functions.invoke('playlist', { body: { resolve: batch, years } }); res = data?.tracks || null; }
        for (const t of await liveOnly(res || [])) {
          const k = songKey(t);
          if (!t.preview || out.length >= need || taken.has(k)) continue;
          taken.add(k);
          out.push({ title: t.title, artist: t.artist, art: t.art || '', preview: t.preview, year: t.year || null, k });
          bump();
        }
      }
      return out;
    };
    const songs = await Promise.all(plans.map(pickFor));
    // the songs left over after each player's own rounds are the intruders for the others
    const spares = plans.map((plan, gi) => songs[gi].splice(Math.max(0, songs[gi].length - spare)));
    const takeOdd = (target) => {
      for (const gi of shuffle(plans.map((_, k) => k))) {
        if (plans[gi].p.id === target) continue;
        const j = spares[gi].findIndex((x) => !owners.get(x.k)?.has(target));
        if (j >= 0) return { song: spares[gi].splice(j, 1)[0], by: plans[gi].p.id };
      }
      return null;
    };
    const groups = plans.map((plan, gi) => {
      const list = songs[gi]; const rounds = [];
      for (const type of plan.types) {
        if (type === 'intrus') {
          const odd = list.length >= 4 ? takeOdd(plan.p.id) : null;
          if (!odd) { const s1 = list.shift(); if (s1) { const r = makeRound('blind', s1, [...owners.get(s1.k)], allTracks); if (r.type !== 'who' || ps.length >= 3) rounds.push({ ...r, keys: [s1.k], by: plan.p.id }); } continue; }
          const mine = list.splice(0, 4);
          const all = shuffle([...mine, odd.song]);
          rounds.push({ type, target: plan.p.id, odd: odd.by, answer: all.indexOf(odd.song), preview: all[0].preview, cards: all.map(({ title, artist, art, preview, year }) => ({ title, artist, art, preview, year })), keys: all.map((c) => c.k), by: plan.p.id });
        } else if (type === 'playlist') {
          if (list.length < 4) continue;
          const cards = list.splice(0, 4);
          rounds.push({ type, target: plan.p.id, preview: cards[0].preview, cards: cards.map(({ title, artist, art, preview, year }) => ({ title, artist, art, preview, year })), keys: cards.map((c) => c.k), by: plan.p.id });
        } else {
          const s = list.shift(); if (!s) continue;
          const r = makeRound(type === 'who' && owners.get(s.k).size >= crowd ? 'blind' : type, s, [...owners.get(s.k)], allTracks); // a song everybody has leaves nobody to guess
          if (r.type === 'who' && ps.length < 3) continue; // a "whose song?" round with 2 players is pointless
          rounds.push({ ...r, keys: [s.k], by: plan.p.id });
        }
      }
      return rounds;
    });
    let queue = [];
    const target = per * crowd;
    const missing = genre === 'all' ? 0 : target - groups.reduce((n, g) => n + g.length, 0);
    const extra = [];
    if (missing > 0) { // not enough songs of this style in the playlists: the hits fill the rest
      const free = hits.filter((t) => { const k = songKey(t); return !taken.has(k) && !owners.has(k); });
      const wide = [...shuffle(free.filter((t) => !used.has(songKey(t)))), ...shuffle(free.filter((t) => used.has(songKey(t))))];
      const list = [];
      for (let i = 0; i < wide.length && list.length < missing + 4; i += 30) { list.push(...await liveOnly(wide.slice(i, i + 30))); $('loadSub').textContent = `${Math.min(list.length, missing)} / ${missing} hits vérifiés`; }
      list.length = Math.min(list.length, missing + 4);
      const types = roundTypes(mode, list.length, 2);
      const ask = list.filter((_, i) => types[i] === 'year'); const years = new Map();
      for (let i = 0; i < ask.length; i += 60) { const { data } = await sb.functions.invoke('playlist', { body: { resolve: ask.slice(i, i + 60), years: true } }); (data?.tracks || []).forEach((t) => { if (t.year) years.set(songKey(t), t.year); }); }
      list.forEach((t, i) => {
        if (extra.length >= missing) return; const k = songKey(t); if (taken.has(k)) return;
        const r = makeRound(types[i], { title: t.title, artist: t.artist, art: t.art || '', preview: t.preview, year: years.get(k) || null, k }, [], allTracks);
        if (r.type === 'who') return; taken.add(k); extra.push({ ...r, keys: [k], by: null });
      });
    }
    while (groups.some((g) => g.length)) {
      const lap = shuffle(groups.filter((g) => g.length).map((g) => g.shift()));
      if (queue.length && lap.length > 1 && lap[0].by === queue[queue.length - 1].by) lap.push(lap.shift());
      queue.push(...lap);
    }
    if (extra.length) queue = shuffle([...queue, ...extra]);
    // in Mix, avoid the same mode twice in a row
    if (mode === 'mix') for (let i = 1; i < queue.length; i++) {
      if (queue[i].type !== queue[i - 1].type) continue;
      const j = queue.findIndex((x, k) => k > i && x.type !== queue[i - 1].type);
      if (j > 0) [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    if (queue.length < 2) throw new Error('few');
    const newUsed = [...used, ...queue.flatMap((q) => q.keys)].slice(-800);
    const q = queue.map(({ keys, by, k, ...rest }) => rest);
    const ids = ps.map((p) => p.id);
    if (S.prepCancel || S.code !== code) return;
    const qv = Date.now();
    const { error: qe } = await sb.from('room_queues').upsert({ code, queue: q, used: newUsed, qv });
    if (qe) throw qe;
    S.queue = q; S.qv = qv;
    await sb.from('players').update({ score: 0, last_gain: 0, streak: 0, jokers: 2, stats: {} }).eq('room_code', code);
    preload(q[0].preview);
    const { used: _old, ...cleanSettings } = st;
    await sb.from('rooms').update({ status: 'playing', settings: cleanSettings, queue: null, queue_len: q.length, qv, round: newRound(0, q, ids) }).eq('code', code).eq('status', 'preparing');
  } catch (e) {
    console.error(e);
    if (S.code === code && !S.prepCancel) {
      await sb.from('rooms').update({ status: 'lobby', round: null }).eq('code', code).eq('status', 'preparing');
      toast(e.message === 'players' ? 'Il faut au moins 2 joueurs connectés avec une playlist' : e.message === 'genre' ? 'Ce style ne répond pas, réessaie ou choisis-en un autre' : e.message === 'few' ? 'Pas assez d\'extraits dispo, ajoutez d\'autres playlists' : 'Impossible de préparer les sons, réessaie');
    }
  } finally { S.preparingHere = false; if (S.code === code) { $('lFoot')._h = null; if (S.room?.status === 'lobby') renderLobby(); } }
}
function newRound(i, q, ids) {
  const t = q[i];
  const base = (S.room.settings.time || 20) * 1000;
  const here = (id) => !S.players.length || !!byId(id);
  const dur = t.type === 'playlist' ? Math.max(base, 16000) : t.type === 'intrus' ? Math.max(base, 20000) : t.type === 'cover' ? Math.min(base, 15000) : base;
  const r = { i, type: t.type, phase: 'play', t0: Math.round(now() + LEAD_MS), dur, ids: ids.filter(here), track: { preview: t.preview } };
  if (t.type === 'who') r.owners = (t.owners || []).filter(here);
  if (isQuiz(t.type)) r.choices = t.choices;
  if (t.type === 'year') r.track = { preview: t.preview, title: t.title, artist: t.artist, art: t.art || '' }; // the year is the question, the song can be shown
  if (t.type === 'cover') r.track = { preview: t.preview, art: t.art || '' }; // only the cover, the title stays hidden
  if (t.type === 'playlist') { r.target = t.target; r.cards = t.cards; }
  if (t.type === 'intrus') { r.target = t.target; r.odd = t.odd; r.cards = t.cards; }
  // duel surprise: now and then, two players face off on a quiz round and the others bet
  const prev = S.room.round;
  const fighters = shuffle(S.players.map((p) => p.id).filter(online));
  if (isQuiz(t.type) && i >= 2 && i < q.length - 1 && fighters.length >= 3 && !prev?.duel && Math.random() < 0.18) r.duel = fighters.slice(0, 2);
  // golden round: double points, now and then, and always the last one
  if (q.length > 2 && !r.duel && (i === q.length - 1 || (i >= 3 && !prev?.gold && Math.random() < 0.11))) r.gold = true;
  r.g = i === 0 ? S.qv : prev?.g;
  // the first time a mode (or a duel) shows up in this room, the rule stays longer, then the round starts by itself
  const seen = i > 0 ? prev?.seen || [] : S.seenModes || [];
  const fresh = [t.type, r.duel ? 'duel' : null].filter((k) => k && !seen.includes(k));
  r.seen = [...seen, ...fresh];
  if (fresh.length) { r.first = true; r.t0 = Math.round(now() + FIRST_MS); }
  return r;
}
async function reveal(i) {
  if (S.revealingFor === i) return; S.revealingFor = i;
  const code = S.code;
  try {
    const rd = S.room.round; if (rd.i !== i || rd.phase !== 'play') return;
    const q = await getQueue(); const item = q?.[rd.i];
    if (!item) { S.revealingFor = null; return; } // list of rounds not loaded yet: the clock tries again
    const [{ data: votes }, { data: ps }] = await Promise.all([
      sb.from('votes').select('player_id,guesses,voted_at,joker,bluff').eq('room_code', code).eq('round_idx', rd.i),
      sb.from('players').select('id,score,streak,jokers,stats').eq('room_code', code),
    ]);
    if (!ps) throw new Error('players');
    const vOf = (id) => (votes || []).find((x) => x.player_id === id);
    const speed = (v) => v ? Math.max(0, Math.min(1, 1 - (Date.parse(v.voted_at) - rd.t0) / rd.dur)) : 0;
    const present = new Set(ps.map((p) => p.id));
    const quiz = isQuiz(rd.type);
    const allOwners = rd.type === 'playlist' ? [item.target] : rd.type === 'intrus' ? [item.target, item.odd] : (rd.owners || item.owners || []);
    const owners = allOwners.filter((id) => present.has(id));
    const isVoid = !quiz && (rd.type === 'intrus' ? !present.has(item.target) : !owners.length); // the person the round was about left
    const voters = ps.filter((p) => quiz || !owners.includes(p.id));
    // duel: the fastest right answer among the two fighters wins
    const duel = quiz && rd.duel ? rd.duel : null;
    let winner = null;
    if (duel) {
      const right = duel.map(vOf).filter((v) => v && (v.guesses || [])[0] === item.answer).sort((a, b) => Date.parse(a.voted_at) - Date.parse(b.voted_at));
      winner = right[0]?.player_id || null;
    }
    const rankOf = (v) => Date.parse(v.voted_at) || 0;
    const isRight = (p) => { const g = vOf(p.id)?.guesses || []; if (!g.length) return false; return quiz || rd.type === 'intrus' ? g[0] === item.answer : rd.type === 'playlist' ? g[0] === item.target : g.length === owners.length && g.every((x) => owners.includes(x)); };
    // extra points: the 3 fastest right answers, the only right answer, and a push for the last in the ranking
    const rightOnes = isVoid || duel ? [] : voters.filter(isRight).sort((a, b) => rankOf(vOf(a.id)) - rankOf(vOf(b.id)));
    const low = Math.min(...ps.map((p) => p.score)); const lasts = ps.filter((p) => p.score === low);
    const lastOne = rd.i >= 4 && ps.length >= 3 && lasts.length === 1 ? lasts[0].id : null;
    const results = ps.map((p) => {
      const v = vOf(p.id); const g = v?.guesses || [];
      let gain = 0; let role = 'voter'; let ok = false; let fooled = 0;
      if (isVoid) { /* nobody scores */ }
      else if (duel && !duel.includes(p.id)) {
        role = 'bet'; ok = !!winner && g[0] === winner; gain = ok ? 60 : 0;
      } else if (quiz) {
        if (duel) role = 'duel';
        ok = g.length > 0 && g[0] === item.answer;
        const sp = rd.type === 'cover' ? 80 : 50;
        gain = ok ? 100 + Math.round(sp * speed(v)) : 0;
        if (duel) gain = p.id === winner ? 150 : ok ? 50 : 0;
      } else if (owners.includes(p.id)) {
        role = 'owner';
        const miss = rd.type === 'intrus' ? (o) => { const og = vOf(o.id)?.guesses; return og && og.length && og[0] !== item.answer; } : (o) => { const og = vOf(o.id)?.guesses; return og && og.length && !og.includes(p.id); };
        fooled = voters.filter(miss).length;
        gain = Math.min(100, 25 * fooled); // capped, or the owner would win every round in a big group
      } else if (rd.type === 'intrus') {
        ok = g[0] === item.answer;
        const suspects = (rd.ids || []).filter((id) => id !== p.id && id !== item.target).length; // with one suspect the bonus is free, so none
        gain = ok ? 100 + Math.round(50 * speed(v)) + (g[1] === item.odd && suspects >= 2 ? 50 : 0) : 0;
      } else if (rd.type === 'playlist') {
        ok = g[0] === item.target;
        gain = ok ? 100 + Math.round(60 * speed(v)) : 0;
      } else {
        const right = g.filter((x) => owners.includes(x)).length; const wrong = g.length - right;
        ok = right === owners.length && wrong === 0;
        gain = Math.max(0, 100 * right - 60 * wrong + (ok ? Math.round(50 * speed(v)) : 0));
      }
      // streak: right answers in a row multiply the points (x1.5 from 3, x2 from 5)
      const answering = !isVoid && (role === 'voter' || role === 'duel');
      let streak = p.streak || 0;
      if (answering) { streak = ok ? streak + 1 : 0; if (ok && gain > 0) gain = Math.round(gain * (streak >= 5 ? 2 : streak >= 3 ? 1.5 : 1)); }
      const tags = [];
      if (answering && ok && !duel) {
        const pos = rightOnes.findIndex((x) => x.id === p.id);
        if (voters.length >= 3 && rightOnes.length === 1) { gain += 50; tags.push('🧠 seul à trouver +50'); }
        else if (voters.length >= 3 && pos >= 0 && pos < 3) { const b = [30, 20, 10][pos]; gain += b; tags.push(`${['🥇 1er', '🥈 2e', '🥉 3e'][pos]} +${b}`); }
        if (p.id === lastOne) { gain += 40; tags.push('🚀 remontée +40'); }
      }
      // joker: double or -50
      let jokers = p.jokers ?? 2; let joker = null;
      if (answering && v?.joker && jokers > 0 && g.length) { jokers -= 1; if (ok) { gain *= 2; joker = 'win'; } else { gain = -50; joker = 'lose'; } }
      if (rd.gold && gain > 0) gain *= 2;
      const st = { ans: 0, ok: 0, ms: 0, fooled: 0, best: 0, jok: 0, half: 0, ...(p.stats || {}) };
      if (v?.bluff && quiz) st.half += 1; // 50/50 used
      if (answering && g.length) st.ans += 1;
      if (answering && ok) { st.ok += 1; st.ms += Math.max(0, Date.parse(v.voted_at) - rd.t0); }
      st.fooled += fooled; st.best = Math.max(st.best, streak); if (joker === 'win') st.jok += 1;
      return { id: p.id, guesses: g, gain, before: p.score, total: Math.max(0, p.score + gain), role, ok: !!ok, streak, jokers, joker, tags, stats: st };
    });
    const track = { preview: item.preview, title: item.title, artist: item.artist, art: item.art, year: item.year || null };
    const nr = { ...rd, phase: 'reveal', target: item.target, odd: item.odd, answer: item.answer, winner, track, results: results.map(({ stats, ...x }) => x), shown: Math.round(now()), next: Math.round(now() + (isVoid ? 5000 : REVEAL_MS)) };
    if (rd.type !== 'playlist') nr.owners = owners;
    if (isVoid) { nr.void = true; nr.gone = allOwners.filter((id) => !present.has(id)).map((id) => NM[id]).filter(Boolean); }
    // only one phone can switch the round, and the scores change in the same step
    const { error } = await sb.rpc('finish_round', { p_code: code, p_i: i, p_t0: rd.t0, p_round: nr, p_scores: results.map(({ id, total, gain, streak, jokers, stats }) => ({ id, total, gain, streak, jokers, stats })) });
    if (error) throw error;
    refreshRoom();
  } catch (e) { console.error(e); S.revealingFor = null; S.holdAt = now() + 1500; }
}
// turn a round into a quiz round, with wrong answers taken from the other songs of the game
function toQuiz(t, pool) {
  if (isQuiz(t.type)) return t;
  const s = t.type === 'playlist' ? t.cards?.[0] : t.type === 'intrus' ? t.cards?.find((_, k) => k !== t.answer) : t; if (!s?.preview) return null;
  const songsPool = (pool || []).flatMap((x) => (x.type === 'playlist' || x.type === 'intrus' ? x.cards || [] : [x]));
  const pick = s.year && Math.random() < 0.35 ? 'year' : s.art && Math.random() < 0.5 ? 'cover' : 'blind';
  const r = makeRound(pick, { title: s.title, artist: s.artist, art: s.art || '', preview: s.preview, year: s.year || null }, t.type === 'playlist' || t.type === 'intrus' ? [t.target] : t.owners, songsPool);
  return r.type === 'who' ? null : r;
}
async function advance(i) {
  if (S.advancingFor === i) return; S.advancingFor = i;
  const code = S.code;
  try {
    const r = S.room; const rd = r.round; if (rd.i !== i || rd.phase !== 'reveal') return;
    const queue = await getQueue();
    if (!queue) { S.advancingFor = null; return; }
    const here = (id) => !!byId(id);
    const ok = (t) => (t.type === 'playlist' ? here(t.target) : t.type === 'intrus' ? here(t.target) && here(t.odd) : isQuiz(t.type) && !t.owners?.length ? true : (t.owners || []).some(here));
    const rest = queue.slice(i + 1);
    let keep = rest.filter(ok); // rounds that only depended on players who left are dropped
    if ((rd.ids || []).filter(here).length < 3 && keep.some((t) => !isQuiz(t.type))) {
      keep = keep.map((t) => toQuiz(t, queue)).filter(Boolean);
      for (let k = 1; k < keep.length; k++) { // still no same mode twice in a row
        if (keep[k].type !== keep[k - 1].type) continue;
        const j = keep.findIndex((x, m) => m > k && x.type !== keep[k - 1].type);
        if (j > 0) [keep[k], keep[j]] = [keep[j], keep[k]];
      }
    }
    const changed = keep.length !== rest.length || keep.some((t, k) => t !== rest[k]);
    const end = !keep.length || S.players.length < 2;
    const q = changed ? [...queue.slice(0, i + 1), ...keep] : queue;
    const qv = changed ? Date.now() : 0;
    // the round and the list of rounds change together, in one step, or not at all
    const { data, error } = await sb.rpc('next_round', { p_code: code, p_i: i, p_round: end ? null : newRound(i + 1, q, rd.ids), p_queue: changed && !end ? q : null, p_qv: qv, p_end: end });
    if (error) throw error;
    if (data && changed && !end && S.code === code) { S.queue = q; S.qv = qv; }
  } catch (e) { console.error(e); S.advancingFor = null; S.holdAt = now() + 1500; }
}
async function replay() {
  const b = $('again'); busy(b, true, '<span class="spinner"></span>');
  await sb.from('votes').delete().eq('room_code', S.code);
  await sb.from('players').update({ score: 0, last_gain: 0, streak: 0, jokers: 2, stats: {} }).eq('room_code', S.code);
  await sb.from('rooms').update({ status: 'lobby', round: null, queue: null, queue_len: 0 }).eq('code', S.code).eq('status', 'ended');
  await refreshRoom();
  if (S.room?.status === 'ended') { if ($('again')) busy($('again'), false, 'Rejouer'); return toast('Ça n\'a pas marché, réessaie'); }
  setTimeout(openSettings, 450); // choose the mode and the rest before the next game
}
// every phone runs the game clock; the host acts first, the others take over if the host's phone sleeps
function rankHere() {
  const on = S.players.map((p) => p.id).filter(online);
  const order = [S.room.host_id, ...on.filter((x) => x !== S.room.host_id).sort()].filter((x) => online(x));
  const k = order.indexOf(pid); return k < 0 ? 9 : k;
}
setInterval(() => {
  const r = S.room;
  if (!S.code || !r) return;
  const t = now();
  // the host keeps the role when the phone locks or loses the network; it only moves if the host really left the room
  const h = r.host_id;
  if (S.players.length && byId(pid) && !byId(h)) {
    if (!S.hostGone) S.hostGone = t;
    else if (t - S.hostGone > 2500) {
      const first = S.players.map((p) => p.id).filter(online)[0];
      if (first === pid) { S.hostGone = t + 20000; sb.from('rooms').update({ host_id: pid }).eq('code', S.code).eq('host_id', h).then(() => refreshRoom()); }
    }
  } else S.hostGone = 0;
  // the creator is back in the room: the role comes back too
  if (r.settings?.owner === pid && h !== pid && byId(pid) && r.status !== 'preparing' && t > (S.takeAt || 0)) { S.takeAt = t + 4000; sb.from('rooms').update({ host_id: pid }).eq('code', S.code).eq('host_id', h).then(() => refreshRoom()); }
  if (!S.synced) return; // this phone doesn't know the time of the game yet: the others run it
  const k = rankHere(); const grace = k === 0 ? 0 : 1500 + k * 700;
  if (r.status === 'preparing') {
    const p0 = r.round?.prep || 0;
    const limit = S.isHost && !S.preparingHere ? 8000 : 90000; // the phone preparing the songs was closed
    if (p0 && t > p0 + limit + grace && S.code && t > (S.fixAt || 0)) { S.fixAt = t + 3000; sb.from('rooms').update({ status: 'lobby', round: null }).eq('code', S.code).eq('status', 'preparing').then(() => refreshRoom()); }
    return;
  }
  if (r.status !== 'playing' || !r.round) return;
  const rd = r.round; if (t < (S.holdAt || 0)) return; // no network: wait a little before the next try
  // alone in the game: it ends (the request is only sent once it is awaited, hence the .then)
  if (S.players.length < 2 && byId(pid) && t > (rd.t0 || 0) - LEAD_MS + 2000 + grace) {
    if (t > (S.fixAt || 0)) { S.fixAt = t + 3000; sb.from('rooms').update({ status: 'ended' }).eq('code', S.code).eq('status', 'playing').then(() => refreshRoom()); }
    return;
  }
  if (rd.phase === 'play') {
    const done = new Set(S.votes.map((v) => v.player_id));
    const vs = voterIds(rd).filter((id) => !asleep(id) || done.has(id));
    const pend = !!S.myVotes[rd.i]?.sending; // my own answer is still on its way: never close the round before it arrives
    const all = !pend && vs.length > 0 && vs.every((id) => done.has(id));
    const gone = (rd.type === 'who' && !(rd.owners || []).some((id) => byId(id))) || ((rd.type === 'playlist' || rd.type === 'intrus') && !byId(rd.target));
    if (t > rd.t0 + rd.dur + 700 + grace + (pend ? 2500 : 0) || (all && t > rd.t0 + 300 + grace) || (gone && t > rd.t0 - LEAD_MS + 1500 + grace)) reveal(rd.i);
  } else if (rd.phase === 'reveal') {
    if (t > rd.next + grace) advance(rd.i);
  }
}, 250);

setInterval(() => { if (S.code && document.visibilityState === 'visible') syncClock(); }, 90000);

// ================= debug (?debug in the address) =================
if (new URLSearchParams(location.search).has('debug')) {
  const d = document.createElement('pre');
  d.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99;max-width:96vw;margin:0;padding:8px;border-radius:10px;background:rgba(0,0,0,.85);color:#7f7;font:11px/1.35 ui-monospace,monospace;white-space:pre-wrap;pointer-events:none';
  document.body.appendChild(d);
  setInterval(() => {
    const r = S.room || {}; const rd = r.round || {};
    d.textContent = JSON.stringify({ code: S.code, status: r.status, host: (r.host_id === pid ? 'me' : nameOf(r.host_id)), players: S.players.map((p) => p.name), online: S.online ? [...S.online].map(nameOf) : null, round: rd.i, phase: rd.phase, type: rd.type, left: rd.t0 ? Math.round(((rd.phase === 'play' ? rd.t0 + rd.dur : rd.next) - now()) / 1000) : null, qv: r.qv, myQv: S.qv, queue: S.queue?.length, revealingFor: S.revealingFor, advancingFor: S.advancingFor, votes: S.votes.length, drift: S.drift == null ? null : Math.round(S.drift * 1000), src: decks[cur].paused ? null : decks[cur].dataset.src, sync: !!S.sync, chan: S.channel?.state, snd: decks.map((x, i) => `${i === cur ? '>' : ' '}${(x.dataset.src || '').slice(0, 14)} ${x.dataset.wait ? 'wait' : x.error ? 'ERR' : x.paused ? 'pause' : 'play'} ${x.currentTime.toFixed(1)}/${(x.duration || 0).toFixed(0)}`) }, null, 1);
  }, 1000);
}

// ================= boot =================
const cleanUrl = () => history.replaceState(null, '', location.pathname + (SLOT !== 'or:' ? '?slot=' + SLOT.slice(2, -1) : ''));
const qs = new URLSearchParams(location.search).get('code');
resetToken = new URLSearchParams(location.search).get('reset');
if (!resetToken) loadAccount();
if (resetToken) { cleanUrl(); openAuth('reset'); guard(); }
else if (qs) {
  $('jCode').value = qs.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  cleanUrl();
  show('join'); guard();
} else {
  const saved = store.get('room');
  if (saved) {
    sb.from('players').select('id').eq('id', pid).eq('room_code', saved).maybeSingle().then(({ data }) => { if (S.code || S.screen !== 'home') return; if (data) enterRoom(saved); else store.set('room', null); });
  }
}
// a phone that kept an old version open gets the new one, never in the middle of a game
async function checkVersion() {
  try {
    const { v } = await (await fetch('version.json', { cache: 'no-store' })).json();
    const calm = (S.screen === 'home' && !S.code) || (S.screen === 'lobby' && !$('sheet').classList.contains('on') && !$('plUrl')?.value);
    if (!(v > VER) || !calm || sessionStorage.getItem('or-v') === String(v)) return;
    sessionStorage.setItem('or-v', String(v)); location.reload();
  } catch { }
}
if (!qs && !resetToken) checkVersion();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkVersion(); });
}
