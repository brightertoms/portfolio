{
// ---------- setup ----------
const SB_URL = 'https://knutedfphxyyeveiqmha.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtudXRlZGZwaHh5eWV2ZWlxbWhhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2NzM2MzAsImV4cCI6MjExMzI0OTYzMH0.lOceQNrv6Ot8LYLIkbdyUNB8CJsJ588bC_QIjmRiCBg';
const sb = supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
const COLORS = ['#e6ff3b', '#ff5fa2', '#ff9a3c', '#3de0ff', '#7dff8a', '#ffd84d', '#c9a7ff', '#ff6b6b', '#9ef0ff', '#ffffff', '#ffb3d1', '#b6ff5c'];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SLOT = 'or' + ((new URLSearchParams(location.search).get('slot') || '').replace(/\W/g, '')) + ':';
const store = {
  get(k) { try { return localStorage.getItem(SLOT + k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(SLOT + k) : localStorage.setItem(SLOT + k, v); } catch { } },
};
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
let pid = store.get('pid');
if (!pid) { pid = uuid(); store.set('pid', pid); }

const S = { screen: 'home', code: null, room: null, players: [], votes: [], isHost: false, offset: 0, channel: null, poll: null, lastKey: '', myVotes: {}, revealing: false, advancing: false, mineKey: '' };
const now = () => Date.now() + S.offset;
const color = (p) => COLORS[(p?.color ?? 0) % COLORS.length];
const initial = (n) => esc((n || '?').trim().charAt(0).toUpperCase());
const av = (p, cls = '') => `<span class="av ${cls}" style="background:${color(p)}">${initial(p?.name)}</span>`;
const byId = (id) => S.players.find((p) => p.id === id);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s*[\(\[].*?[\)\]]/g, '').replace(/\s-\s.*$/, '').replace(/[^a-z0-9]+/g, '');
const songKey = (t) => norm(t.title) + '|' + norm(String(t.artist).split(/,|&| feat\.?| x /i)[0]);

const setHTML = (el, h) => { if (el._h !== h) { el.innerHTML = h; el._h = h; } };
function show(name) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === 's-' + name));
  S.screen = name;
  window.scrollTo(0, 0);
}
let toastT;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600);
}
function setErr(id, msg) { const e = $(id); e.textContent = msg || ''; e.classList.toggle('on', !!msg); }

// ---------- clock ----------
async function syncClock() {
  let best = null;
  for (let i = 0; i < 4; i++) {
    const a = Date.now();
    const { data, error } = await sb.rpc('server_now');
    const b = Date.now();
    if (error || typeof data !== 'number') continue;
    if (!best || b - a < best.rtt) best = { rtt: b - a, off: data - (a + b) / 2 };
  }
  if (best) S.offset = best.off;
}

// ---------- audio ----------
const audio = new Audio();
audio.preload = 'auto';
audio.setAttribute('playsinline', '');
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
let unlocked = false;
let playTimer = null;
function unlock() {
  if (unlocked) return;
  unlocked = true;
  if (audio.dataset.src) return;
  try {
    audio.src = SILENT;
    const p = audio.play();
    if (p) p.then(() => audio.pause()).catch(() => { unlocked = false; });
  } catch { unlocked = false; }
}
['pointerdown', 'touchend', 'click'].forEach((e) => document.addEventListener(e, unlock, { capture: true, passive: true }));
const wantsAudio = () => (S.room?.settings?.audio !== 'host') || S.isHost;
function loadTrack(r) {
  clearTimeout(playTimer);
  if (!wantsAudio()) { audio.pause(); return; }
  const src = r.track.preview;
  if (audio.dataset.src !== src) { audio.dataset.src = src; audio.src = src; audio.load(); }
  playTimer = setTimeout(() => startAt(r), Math.max(0, r.t0 - now()));
}
function startAt(r) {
  if (!wantsAudio() || S.room?.round?.i !== r.i) return;
  const el = (now() - r.t0) / 1000;
  try { if (el > 0.3) audio.currentTime = el; else audio.currentTime = 0; } catch { }
  const p = audio.play();
  if (p) p.then(() => $('unlock').classList.remove('on')).catch(() => $('unlock').classList.add('on'));
}
audio.addEventListener('playing', () => {
  const r = S.room?.round;
  if (!r) return;
  const exp = (now() - r.t0) / 1000;
  if (exp > 0 && exp < 29 && Math.abs(audio.currentTime - exp) > 0.35) { try { audio.currentTime = exp; } catch { } }
});
function stopAudio() { clearTimeout(playTimer); audio.pause(); }
$('unlockBtn').onclick = () => { $('unlock').classList.remove('on'); const r = S.room?.round; if (r) startAt(r); };

// ---------- data ----------
async function refreshRoom() {
  const { data, error } = await sb.from('rooms').select('*').eq('code', S.code).maybeSingle();
  if (error) return;
  if (!data) { toast('Cette partie n\'existe plus'); return exitRoom(); }
  S.room = data; onRoom();
}
async function refreshPlayers() {
  const { data, error } = await sb.from('players').select('id,name,color,playlist,score,last_gain,joined_at').eq('room_code', S.code).order('joined_at');
  if (error) return;
  S.players = data;
  if (S.code && !data.some((p) => p.id === pid)) { toast('Tu n\'es plus dans la partie'); return exitRoom(); }
  render();
}
async function refreshVotes() {
  const r = S.room?.round;
  if (!r) { S.votes = []; return; }
  const { data } = await sb.from('votes').select('player_id,guess_id,voted_at').eq('room_code', S.code).eq('round_idx', r.i);
  S.votes = data || [];
  if (S.room?.round?.phase === 'play') renderVoted();
}
let plT;
function subscribe() {
  if (S.channel) sb.removeChannel(S.channel);
  S.channel = sb.channel('room-' + S.code + '-' + pid.slice(0, 6))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: 'code=eq.' + S.code }, (p) => { if (p.new && p.new.code) { S.room = p.new; onRoom(); } })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: 'room_code=eq.' + S.code }, () => { clearTimeout(plT); plT = setTimeout(refreshPlayers, 120); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'votes', filter: 'room_code=eq.' + S.code }, () => refreshVotes())
    .subscribe();
  clearInterval(S.poll);
  S.poll = setInterval(() => { if (!S.code) return; refreshRoom(); refreshPlayers(); if (S.room?.status === 'playing') refreshVotes(); }, 3000);
}
async function enterRoom(code) {
  S.code = code; store.set('room', code);
  S.lastKey = ''; S.mineKey = null; S.revealing = false; S.advancing = false;
  await syncClock();
  await refreshRoom();
  if (!S.code) return;
  await refreshPlayers();
  subscribe();
}
function exitRoom() {
  if (S.channel) sb.removeChannel(S.channel);
  clearInterval(S.poll);
  stopAudio();
  Object.assign(S, { code: null, room: null, players: [], votes: [], channel: null, isHost: false, lastKey: '', mineKey: null });
  store.set('room', null);
  show('home');
}

// ---------- home / create / join ----------
const settings = { per: 5, time: 20, audio: 'all' };
document.querySelectorAll('.seg').forEach((seg) => {
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    const k = seg.dataset.set; settings[k] = k === 'audio' ? b.dataset.v : +b.dataset.v;
  });
});
$('cName').value = $('jName').value = store.get('name') || '';
$('goCreate').onclick = () => { setErr('cErr'); show('create'); };
$('goJoin').onclick = () => { setErr('jErr'); show('join'); };
document.querySelectorAll('[data-back]').forEach((b) => (b.onclick = () => show('home')));
$('jCode').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const busy = (btn, on, label) => { btn.disabled = on; if (label) btn.textContent = label; };

$('doCreate').onclick = async () => {
  const name = $('cName').value.trim();
  if (!name) return setErr('cErr', 'Mets ton prénom');
  setErr('cErr'); store.set('name', name);
  const btn = $('doCreate'); busy(btn, true, 'Création…');
  try {
    let code = null;
    for (let i = 0; i < 6 && !code; i++) {
      const c = Array.from({ length: 4 }, () => LETTERS[Math.random() * LETTERS.length | 0]).join('');
      const { error } = await sb.from('rooms').insert({ code: c, host_id: pid, settings: { ...settings } });
      if (!error) code = c; else if (error.code !== '23505') throw error;
    }
    if (!code) throw new Error('code');
    const { error } = await sb.from('players').upsert({ id: pid, room_code: code, name, color: 0, playlist: null, tracks: null, score: 0, last_gain: 0, joined_at: new Date().toISOString() });
    if (error) throw error;
    await enterRoom(code);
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
  const btn = $('doJoin'); busy(btn, true, 'Connexion…');
  try {
    const { data: room } = await sb.from('rooms').select('code,status').eq('code', code).maybeSingle();
    if (!room) return setErr('jErr', 'Aucune partie avec ce code');
    const { data: ps } = await sb.from('players').select('id,color,name').eq('room_code', code);
    const me = ps.find((p) => p.id === pid);
    if (room.status !== 'lobby' && !me) return setErr('jErr', 'La partie a déjà commencé');
    if (ps.length >= 12 && !me) return setErr('jErr', 'La partie est pleine (12 joueurs max)');
    if (!me && ps.some((p) => p.name.toLowerCase() === name.toLowerCase())) return setErr('jErr', 'Ce prénom est déjà pris dans la partie');
    if (me) {
      await sb.from('players').update({ name }).eq('id', pid);
    } else {
      const used = new Set(ps.map((p) => p.color));
      let c = 0; while (used.has(c) && c < COLORS.length) c++;
      const { error } = await sb.from('players').upsert({ id: pid, room_code: code, name, color: c % COLORS.length, playlist: null, tracks: null, score: 0, last_gain: 0, joined_at: new Date().toISOString() });
      if (error) throw error;
    }
    await enterRoom(code);
  } catch (e) {
    console.error(e); setErr('jErr', 'Impossible de rejoindre. Vérifie ta connexion et réessaie.');
  } finally { busy(btn, false, 'Rejoindre'); }
};

$('leave').onclick = async () => {
  const code = S.code;
  if (S.isHost) {
    const other = S.players.find((p) => p.id !== pid);
    if (other) await sb.from('rooms').update({ host_id: other.id }).eq('code', code);
  }
  await sb.from('players').delete().eq('id', pid);
  exitRoom();
};
$('invite').onclick = async () => {
  const url = location.origin + location.pathname + '?code=' + S.code;
  const text = `Rejoins ma partie On Repeat avec le code ${S.code} 🎧`;
  if (navigator.share) { try { await navigator.share({ title: 'On Repeat', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('Lien copié !'); } catch { toast('Code : ' + S.code); }
};

// ---------- playlist ----------
const ERRS = {
  BAD_LINK: 'Ce lien n\'est pas un lien de playlist Apple Music ou Spotify.',
  PRIVATE: 'Ce lien est privé. Dans Apple Music, ouvre la playlist → Partager → Copier le lien.',
  NOT_FOUND: 'Playlist introuvable. Vérifie qu\'elle est bien publique.',
  EMPTY: 'Cette playlist est vide.',
  NO_DATA: 'Impossible de lire cette playlist. Vérifie qu\'elle est publique ou essaie une autre.',
};
async function addPlaylist() {
  const inp = $('plUrl'); const btn = $('plAdd');
  const url = inp.value.trim();
  if (!url) return setErr('plErr', 'Colle d\'abord le lien de ta playlist');
  setErr('plErr'); busy(btn, true, '…');
  try {
    const { data, error } = await sb.functions.invoke('playlist', { body: { url } });
    if (error) {
      let code = 'NO_DATA';
      try { code = (await error.context.json()).error || code; } catch { }
      throw new Error(code);
    }
    const playlist = { name: data.name || 'Ma playlist', cover: data.cover || '', source: data.source, count: data.tracks.length };
    const { error: e2 } = await sb.from('players').update({ playlist, tracks: data.tracks }).eq('id', pid);
    if (e2) throw new Error('NET');
    toast(`${data.tracks.length} sons trouvés 🎶`);
    await refreshPlayers();
  } catch (e) {
    setErr('plErr', ERRS[e.message] || 'Ça n\'a pas marché. Vérifie le lien et réessaie.');
  } finally { if ($('plAdd')) busy($('plAdd'), false, 'Ajouter'); }
}
async function removePlaylist() {
  await sb.from('players').update({ playlist: null, tracks: null }).eq('id', pid);
  await refreshPlayers();
}

// ---------- rendering ----------
function onRoom() {
  S.isHost = S.room.host_id === pid;
  render();
}
function render() {
  const r = S.room; if (!r || !S.code) return;
  if (r.status === 'lobby') { stopAudio(); S.lastKey = ''; S.myVotes = {}; S.endKey = ''; renderLobby(); if (S.screen !== 'lobby') show('lobby'); return; }
  if (r.status === 'preparing') { if (S.screen !== 'load') show('load'); return; }
  if (r.status === 'ended') { renderEnd(); return; }
  const rd = r.round; if (!rd) return;
  const key = rd.i + '-' + rd.phase;
  if (key !== S.lastKey) {
    S.lastKey = key;
    if (rd.phase === 'play') { S.revealing = false; S.advancing = false; S.votes = []; loadTrack(rd); refreshVotes(); renderPlay(); show('play'); }
    else { renderReveal(); show('reveal'); }
  } else if (rd.phase === 'play') renderPlay();
  else renderReveal();
}

function renderLobby() {
  const me = byId(pid);
  const mk = me ? JSON.stringify(me.playlist) : '';
  if (mk !== S.mineKey) {
    S.mineKey = mk;
    const p = me?.playlist;
    $('mine').innerHTML = p
      ? `<h3>Ta playlist</h3><div class="pl">${p.cover ? `<img src="${esc(p.cover)}" alt="">` : '<span class="ph"></span>'}<div><div class="t">${esc(p.name)}</div><div class="s">${p.count} sons · ${p.source === 'apple' ? 'Apple Music' : 'Spotify'}</div></div><button id="plChange">Changer</button></div>`
      : `<h3>Colle le lien de ta playlist</h3>
         <div class="row"><input class="input" id="plUrl" inputmode="url" autocomplete="off" placeholder="https://music.apple.com/… ou open.spotify.com/…"><button class="addbtn" id="plAdd">Ajouter</button></div>
         <div class="err" id="plErr"></div>
         <p class="how">Dans <b>Apple Music</b> ou <b>Spotify</b> : ouvre une de tes playlists → <b>Partager</b> → <b>Copier le lien</b>, puis colle-le ici. Tes titres likés ne marchent pas directement : mets-les dans une playlist.</p>`;
    if (p) $('plChange').onclick = removePlaylist;
    else { $('plAdd').onclick = addPlaylist; $('plUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') addPlaylist(); }); }
  }
  $('lCode').textContent = S.code;
  const ready = S.players.filter((p) => p.playlist);
  $('lCount').textContent = `· ${S.players.length}`;
  setHTML($('plist'), S.players.map((p) => `<div class="pitem">${av(p)}<div class="n">${esc(p.name)}${p.id === pid ? ' <span class="muted small">(toi)</span>' : ''}${p.id === S.room.host_id ? '<span class="crown">HÔTE</span>' : ''}</div><div class="st ${p.playlist ? 'ok' : ''}">${p.playlist ? `✓ ${p.playlist.count} sons` : 'choisit sa playlist…'}</div></div>`).join(''));
  const st = S.room.settings || {};
  const recap = `${st.per} sons par joueur · ${st.time} s pour voter · son ${st.audio === 'host' ? 'sur le tel de l\'hôte' : 'sur tous les tels'}`;
  if (S.isHost) {
    const ok = ready.length >= 2;
    setHTML($('lFoot'), `<p class="muted small" style="text-align:center;margin:0">${ok ? (ready.length < S.players.length ? 'Ceux qui n\'ont pas mis de playlist voteront quand même.' : recap) : 'Il faut au moins 2 joueurs avec une playlist.'}</p><button class="btn main" id="start" ${ok ? '' : 'disabled'}>Lancer la partie</button>`);
  } else {
    setHTML($('lFoot'), `<p class="muted small" style="text-align:center;margin:0">${recap}</p><div class="wait dots">En attente de l'hôte</div>`);
  }
}

function renderPlay() {
  const rd = S.room.round; const total = S.room.queue_len;
  $('pRound').textContent = `Son ${rd.i + 1}/${total}`;
  const me = byId(pid); $('pScore').textContent = `${me?.score ?? 0} pts`;
  const lab = $('pLabel');
  if (lab.dataset.k !== String(rd.i)) {
    lab.dataset.k = rd.i;
    lab.innerHTML = rd.track.art ? `<img src="${esc(rd.track.art)}" alt="">` : 'ON<br>REPEAT';
    $('pTitle').textContent = rd.track.title; $('pArtist').textContent = rd.track.artist;
  }
  const mine = S.myVotes[rd.i];
  const opts = (rd.ids || []).map(byId).filter(Boolean);
  setHTML($('pVotes'), opts.map((p) => `<button class="vote ${mine === p.id ? 'sel' : ''}" data-id="${p.id}">${av(p)}<span>${esc(p.name)}${p.id === pid ? ' <span class="small">(toi)</span>' : ''}</span></button>`).join(''));
  $('pNote').textContent = (S.room.settings?.audio === 'host' && !S.isHost) ? '🔊 Le son joue sur le téléphone de l\'hôte' : '';
  renderVoted();
}
function renderVoted() {
  const done = new Set(S.votes.map((v) => v.player_id));
  setHTML($('pVoted'), S.players.map((p) => av(p, done.has(p.id) ? 'y' : '')).join(''));
}
$('pVotes').addEventListener('click', async (e) => {
  const b = e.target.closest('.vote'); if (!b) return;
  const rd = S.room?.round; if (!rd || rd.phase !== 'play') return;
  const id = b.dataset.id;
  S.myVotes[rd.i] = id;
  document.querySelectorAll('#pVotes .vote').forEach((x) => x.classList.toggle('sel', x === b));
  if (navigator.vibrate) navigator.vibrate(15);
  const { error } = await sb.from('votes').upsert({ room_code: S.code, round_idx: rd.i, player_id: pid, guess_id: id, voted_at: new Date(now()).toISOString() });
  if (error) toast('Vote pas envoyé, réessaie');
  refreshVotes();
});

function renderReveal() {
  const rd = S.room.round; const total = S.room.queue_len;
  $('rRound').textContent = `Son ${rd.i + 1}/${total}`;
  const me = byId(pid); $('rScore').textContent = `${me?.score ?? 0} pts`;
  $('rLabel').innerHTML = rd.track.art ? `<img src="${esc(rd.track.art)}" alt="">` : 'ON<br>REPEAT';
  $('rTitle').textContent = rd.track.title; $('rArtist').textContent = rd.track.artist;
  const owners = (rd.owners || []).map((id) => byId(id) || { name: '?', color: 0 });
  $('rOwners').innerHTML = owners.map((p) => `<span class="owner" style="background:${color(p)}">${av(p)}${esc(p.name)}</span>`).join('');
  const res = (rd.results || []).slice().sort((a, b) => b.gain - a.gain);
  const myRes = res.find((x) => x.id === pid);
  const mb = $('rMine');
  if (myRes?.gain > 0) { mb.textContent = `Bien vu ! +${myRes.gain}`; mb.className = 'mybanner good'; }
  else if (myRes?.guess) { mb.textContent = 'Raté…'; mb.className = 'mybanner'; }
  else { mb.textContent = 'Pas de vote'; mb.className = 'mybanner'; }
  if (S.confFor !== rd.i && myRes?.gain > 0) { S.confFor = rd.i; confetti(40); }
  $('rRes').innerHTML = res.map((x) => {
    const p = byId(x.id); if (!p) return '';
    const g = x.guess ? byId(x.guess) : null;
    return `<div class="ritem">${av(p)}<div><div>${esc(p.name)}</div><div class="g">${g ? 'a dit ' + esc(g.name) : 'n\'a pas voté'}</div></div><div class="pts ${x.gain ? 'good' : 'zero'}">${x.gain ? '+' + x.gain : '0'}</div></div>`;
  }).join('');
  const last = rd.i + 1 >= total;
  if (S.isHost) {
    if (!$('nextBtn')) { $('rFoot').innerHTML = `<button class="btn main" id="nextBtn" style="width:100%"></button>`; $('nextBtn').onclick = advance; }
  } else if (!$('rWait')) $('rFoot').innerHTML = `<div class="wait" id="rWait"></div>`;
  updateRevealFoot(last);
}
function updateRevealFoot(last) {
  const rd = S.room?.round; if (!rd || rd.phase !== 'reveal') return;
  const s = Math.max(0, Math.ceil((rd.next - now()) / 1000));
  const txt = last ? `Résultats dans ${s} s` : `Son suivant dans ${s} s`;
  if ($('nextBtn')) $('nextBtn').textContent = last ? `Voir le classement (${s})` : `Son suivant (${s})`;
  if ($('rWait')) $('rWait').textContent = txt;
}

function renderEnd() {
  stopAudio();
  const ps = S.players.slice().sort((a, b) => b.score - a.score);
  const k = 'end-' + ps.map((p) => p.id + p.score).join();
  if (S.screen !== 'end' || S.endKey !== k) {
    S.endKey = k;
    const podium = [ps[1], ps[0], ps[2]];
    const h = [120, 170, 90];
    $('ePod').innerHTML = podium.map((p, i) => p ? `<div class="pod">${av(p)}<div class="nm">${esc(p.name)}</div><div class="sc">${p.score} pts</div><div class="blk" style="height:${h[i]}px;background:${color(p)};animation-delay:${[0.3, 0.6, 0][i]}s">${[2, 1, 3][i]}</div></div>` : '<div></div>').join('');
    $('eList').innerHTML = ps.map((p, i) => `<div class="ritem"><span class="muted" style="width:22px;font-weight:800">${i + 1}</span>${av(p)}<div>${esc(p.name)}${p.id === pid ? ' <span class="muted small">(toi)</span>' : ''}</div><div class="pts good">${p.score}</div></div>`).join('');
    $('eFoot').innerHTML = (S.isHost ? `<button class="btn main" id="again">Rejouer</button>` : `<div class="wait">L'hôte peut relancer une partie</div>`) + `<button class="btn ghost" id="quit">Quitter</button>`;
    if (S.isHost) $('again').onclick = replay;
    $('quit').onclick = () => $('leave').click();
    if (S.screen !== 'end') { show('end'); if (ps[0]?.id === pid) confetti(90); }
  }
}

function confetti(n) {
  const box = $('conf');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.style.left = Math.random() * 100 + 'vw';
    c.style.background = COLORS[i % COLORS.length];
    c.style.animationDuration = 1.6 + Math.random() * 1.8 + 's';
    c.style.animationDelay = Math.random() * 0.5 + 's';
    box.appendChild(c);
    setTimeout(() => c.remove(), 4200);
  }
}

$('lFoot').addEventListener('click', (e) => { if (e.target.closest('#start') && S.isHost) startGame(); });

// ---------- frame loop ----------
function tick() {
  const r = S.room;
  if (r?.status === 'playing' && r.round) {
    const rd = r.round; const t = now();
    if (rd.phase === 'play' && S.screen === 'play') {
      const pre = rd.t0 - t;
      $('pCd').textContent = pre > 0 ? Math.ceil(pre / 1000) : '';
      const frac = pre > 0 ? 1 : Math.max(0, (rd.t0 + rd.dur - t) / rd.dur);
      $('pBar').style.transform = `scaleX(${frac})`;
      $('pDisc').classList.toggle('spin', pre <= 0);
      $('pEq').classList.toggle('off', pre > 0 || (wantsAudio() && audio.paused));
    } else if (rd.phase === 'reveal') updateRevealFoot(rd.i + 1 >= r.queue_len);
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// ---------- host logic ----------
async function startGame() {
  if (S.starting || S.room?.status !== 'lobby') return; S.starting = true; setTimeout(() => (S.starting = false), 4000);
  const btn = $('start'); if (btn) busy(btn, true, 'Préparation…'); $('lFoot')._h = null;
  const st = S.room.settings;
  await sb.from('votes').delete().eq('room_code', S.code);
  await sb.from('rooms').update({ status: 'preparing', round: null, queue: null }).eq('code', S.code);
  try {
    const { data: pl } = await sb.from('players').select('id,name,tracks').eq('room_code', S.code);
    const ps = pl.filter((p) => p.tracks?.length);
    const owners = new Map();
    for (const p of ps) for (const t of p.tracks) { const k = songKey(t); if (!owners.has(k)) owners.set(k, new Set()); owners.get(k).add(p.id); }
    const pickFor = async (p) => {
      const seen = new Set(); const pool = shuffle(p.tracks.filter((t) => { const k = songKey(t); if (seen.has(k)) return false; seen.add(k); return true; }));
      const got = []; let idx = 0;
      while (got.length < st.per && idx < pool.length) {
        const batch = pool.slice(idx, idx + Math.min(40, (st.per - got.length) * 2 + 2)); idx += batch.length;
        const { data } = await sb.functions.invoke('playlist', { body: { resolve: batch } });
        for (const t of data?.tracks || []) if (t.preview && got.length < st.per) got.push({ title: t.title, artist: t.artist, art: t.art || '', preview: t.preview, k: songKey(t), by: p.id });
      }
      return got;
    };
    const lists = await Promise.all(ps.map(pickFor));
    const used = new Set(); const groups = lists.map((l) => l.filter((t) => (used.has(t.k) ? false : used.add(t.k))));
    const queue = [];
    while (groups.some((g) => g.length)) {
      const lap = shuffle(groups.filter((g) => g.length).map((g) => g.shift()));
      if (queue.length && lap.length > 1 && lap[0].by === queue[queue.length - 1].by) lap.push(lap.shift());
      queue.push(...lap);
    }
    if (queue.length < 2) throw new Error('few');
    const q = queue.map((t) => ({ title: t.title, artist: t.artist, art: t.art, preview: t.preview, owners: [...owners.get(t.k)] }));
    const ids = ps.map((p) => p.id);
    await sb.from('players').update({ score: 0, last_gain: 0 }).eq('room_code', S.code);
    await sb.from('rooms').update({ status: 'playing', queue: q, queue_len: q.length, round: newRound(0, q, ids) }).eq('code', S.code);
  } catch (e) {
    console.error(e);
    await sb.from('rooms').update({ status: 'lobby' }).eq('code', S.code);
    toast('Impossible de préparer les sons, réessaie');
  }
}
function newRound(i, q, ids) {
  const t = q[i];
  return { i, phase: 'play', t0: Math.round(now() + 4500), dur: (S.room.settings.time || 20) * 1000, ids, track: { title: t.title, artist: t.artist, art: t.art, preview: t.preview } };
}
async function reveal() {
  if (S.revealing) return; S.revealing = true;
  const rd = S.room.round;
  const owners = S.room.queue[rd.i].owners;
  const { data: votes } = await sb.from('votes').select('player_id,guess_id,voted_at').eq('room_code', S.code).eq('round_idx', rd.i);
  const { data: ps } = await sb.from('players').select('id,score').eq('room_code', S.code);
  const results = ps.map((p) => {
    const v = (votes || []).find((x) => x.player_id === p.id);
    const ok = v && owners.includes(v.guess_id);
    const speed = v ? Math.max(0, 1 - (Date.parse(v.voted_at) - rd.t0) / rd.dur) : 0;
    return { id: p.id, guess: v?.guess_id || null, gain: ok ? 100 + Math.round(50 * Math.min(1, speed)) : 0, score: p.score };
  });
  await Promise.all(results.map((x) => sb.from('players').update({ score: x.score + x.gain, last_gain: x.gain }).eq('id', x.id)));
  await sb.from('rooms').update({ round: { ...rd, phase: 'reveal', owners, results: results.map(({ id, guess, gain }) => ({ id, guess, gain })), next: Math.round(now() + 9000) } }).eq('code', S.code);
}
async function advance() {
  if (S.advancing || !S.isHost) return; S.advancing = true;
  const r = S.room; const rd = r.round;
  if (rd.i + 1 >= r.queue_len) await sb.from('rooms').update({ status: 'ended' }).eq('code', S.code);
  else await sb.from('rooms').update({ round: newRound(rd.i + 1, r.queue, rd.ids) }).eq('code', S.code);
}
async function replay() {
  const b = $('again'); busy(b, true, '…');
  await sb.from('votes').delete().eq('room_code', S.code);
  await sb.from('players').update({ score: 0, last_gain: 0 }).eq('room_code', S.code);
  await sb.from('rooms').update({ status: 'lobby', round: null, queue: null, queue_len: 0 }).eq('code', S.code);
}
setInterval(() => {
  const r = S.room;
  if (!S.isHost || r?.status !== 'playing' || !r.round) return;
  const rd = r.round; const t = now();
  if (rd.phase === 'play' && !S.revealing) {
    const voters = new Set(S.votes.map((v) => v.player_id));
    const all = S.players.length > 0 && S.players.every((p) => voters.has(p.id));
    if (t > rd.t0 + rd.dur || (all && t > rd.t0 + 1500)) reveal();
  } else if (rd.phase === 'reveal' && t > rd.next) advance();
}, 400);

// ---------- boot ----------
const qs = new URLSearchParams(location.search).get('code');
if (qs) {
  $('jCode').value = qs.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  history.replaceState(null, '', location.pathname + (SLOT !== 'or:' ? '?slot=' + SLOT.slice(2, -1) : ''));
  show('join');
  if (!$('jName').value) $('jName').focus();
} else {
  const saved = store.get('room');
  if (saved) {
    sb.from('players').select('id').eq('id', pid).eq('room_code', saved).maybeSingle().then(({ data }) => { if (data) enterRoom(saved); else store.set('room', null); });
  }
}
}
