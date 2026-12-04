import { KEY, RELOAD, ROOM_CODE, STEP, TEAMS, TARGET, newMatch, soloRoster, teamSizes, tick } from './game.js';
import { GameAudio } from './audio.js';
import { makeRenderer } from './render.js';
import { OnlineView } from './online.js';

const $ = id => document.getElementById(id);
const defaults = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', fire: 'Space' };
const labels = { up: 'Haut', down: 'Bas', left: 'Gauche', right: 'Droite', fire: 'Tirer' };
const overlays = ['menu', 'setup', 'lobby', 'finish'];
const actions = ['launch', 'switch', 'leave', 'replay', 'finish-leave', 'exit'];
const preview = newMatch(soloRoster(1));
const draw = makeRenderer($('arena'));
const pressed = new Set();
const invite = new URL(location.href).searchParams.get('salon');
const endpoint = new URL('api/room', location.href);
const hostedGame = document.body.dataset.onlineUrl;

function readPreferences() {
  try { return JSON.parse(localStorage.getItem('boothill:settings')) ?? {}; }
  catch { return {}; }
}

const saved = readPreferences();
const prefs = { keys: { ...defaults, ...saved.keys }, music: saved.music !== false, effects: saved.effects !== false };
const audio = new GameAudio(prefs.music, prefs.effects);
let capture = null;
let screen = 'menu';
let chosen = 'solo';
let mode = null;
let room = null;
let game = null;
let busy = false;
let poll = null;
let polling = null;
let generation = 0;
let failureCount = 0;
let seen = 0;
let sparks = [];
let lastFrame = performance.now();
let accumulator = 0;
const onlineView = new OnlineView();
let soloShot = false;
let fire = 0;
let fireRound = 0;
let lastLocalShot = -Infinity;

const save = () => {
  try { localStorage.setItem('boothill:settings', JSON.stringify(prefs)); } catch {}
};
const physicalKey = event => event.code.startsWith('Numpad') ? event.code :
  /^[a-z0-9]$/i.test(event.key) ? event.key.toUpperCase() : event.code;
const nameOf = key => ({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Espace' }[key] ??
  String(key).replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Pavé '));
const text = (id, value) => { if ($(id).textContent !== String(value)) $(id).textContent = value; };
const selectedFormat = () => {
  const value = $('size').value;
  return value === '4v2' ? value : Number(value);
};
const eligible = () => mode && screen === 'arena' && !$('preferences').open;
const mask = () => eligible() ? Object.keys(KEY).reduce((value, action) =>
  value | (action !== 'fire' && pressed.has(prefs.keys[action]) ? KEY[action] : 0), 0) : 0;

function show(id) {
  if (screen !== id) {
    pressed.clear();
    soloShot = false;
  }
  screen = id;
  for (const overlay of overlays) $(overlay).hidden = overlay !== id;
  $('exit').hidden = id !== 'arena';
  $('banner').hidden = id !== 'arena';
}

function showSetup(type) {
  chosen = type;
  show('setup');
  const online = type === 'online';
  $('online-fields').hidden = !online;
  $('join').hidden = !online;
  text('setup-title', online ? 'Multijoueur' : 'Partie solo');
  text('start', online ? 'Créer un salon' : 'Lancer la partie');
  text('setup-status', online ? 'Créez avec votre code ou laissez-le vide. Pour rejoindre des amis, saisissez leur code puis cliquez sur Rejoindre.' : 'Vous jouez dans l’équipe Cuivre. Les bots complètent les équipes.');
}

function paintKeys() {
  const table = $('bindings');
  table.replaceChildren(...Object.entries(labels).map(([action, label]) => {
    const row = document.createElement('div');
    row.className = 'binding';
    const title = document.createElement('span');
    title.textContent = label;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = nameOf(prefs.keys[action]);
    button.setAttribute('aria-label', label + ' : ' + button.textContent);
    button.addEventListener('click', () => {
      capture = action;
      text('binding-status', label + ' : appuyez sur une touche.');
    });
    row.append(title, button);
    return row;
  }));
  const hint = $('controls-hint');
  const keycaps = Object.values(prefs.keys).map(key => {
    const box = document.createElement('kbd');
    box.textContent = nameOf(key);
    return box;
  });
  hint.replaceChildren(...keycaps.slice(0, 4).flatMap(key => [key, ' ']), 'Déplacer · ', keycaps[4], ' Tirer · un appui par tir');
}

function markAudio() {
  for (const control of ['music', 'effects']) {
    $(control).setAttribute('aria-pressed', String(prefs[control]));
    const label = control === 'music' ? 'Musique' : 'Tirs';
    text(control, label + (prefs[control] ? ' : oui' : ' : non'));
  }
}

function startSolo() {
  audio.unlock();
  mode = 'solo';
  game = newMatch(soloRoster(selectedFormat()), $('difficulty').value);
  seen = 0;
  sparks = [];
  accumulator = 0;
  show('arena');
  text('game-status', '');
}

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(data) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(6500),
  });
  const result = await response.json().catch(() => null);
  if (!result || !response.ok) throw new RequestError(response.status, result?.error || 'Le service des salons est indisponible.');
  return result;
}

function accept(result, transit = 0) {
  const previous = game;
  room = { ...result, token: result.token ?? room?.token };
  game = room.game;
  if (!game) {
    show('lobby');
    paintLobby();
    return;
  }
  if (game.time < (previous?.time ?? 0)) {
    seen = 0;
    sparks = [];
    lastLocalShot = -Infinity;
  }
  onlineView.accept(game, room.you, performance.now(), transit, result.stateAge ?? 0);
  show(game.result?.match ? 'finish' : 'arena');
}

function paintLobby() {
  text('room-code', room.code);
  const capacity = room.teamSizes ?? teamSizes(room.size);
  text('lobby-info', capacity.join(' contre ') + ' · Les places libres seront occupées par des bots.');
  for (const [team, id] of ['west', 'east'].entries()) {
    const players = room.members.filter(player => player.team === team);
    text(id + '-label', TEAMS[team] + ' · ' + players.length + ' / ' + capacity[team]);
    $(id).replaceChildren(...players.map(player => {
      const line = document.createElement('li');
      line.textContent = player.name + (player.id === room.you ? ' (vous)' : '') + (player.id === room.host ? ' · hôte' : '');
      return line;
    }));
  }
  $('launch').hidden = room.host !== room.you;
  $('launch').disabled = busy || room.members.length < 2;
}

function setBusy(value) {
  busy = value;
  for (const id of ['start', 'join', 'setup-back', ...actions]) $(id).disabled = value;
  if (room && screen === 'lobby') paintLobby();
}

function schedulePoll(delay) {
  clearTimeout(poll);
  const version = generation;
  poll = setTimeout(async () => {
    if (version !== generation || !room || busy) return;
    const currentRoom = room;
    const sentAt = performance.now();
    const round = game?.round ?? 0;
    polling = request({
      action: 'sync', code: room.code, token: room.token, mask: mask(),
      round, fire: fireRound === round ? fire : 0,
    });
    try {
      const result = await polling;
      if (version !== generation) return;
      accept(result, performance.now() - sentAt);
      failureCount = 0;
      text('game-status', '');
    } catch (error) {
      if (version !== generation) return;
      if ([401, 404].includes(error.status)) {
        reset();
        showSetup('online');
        text('setup-status', error.message);
        return;
      }
      failureCount++;
      if (failureCount > 1) text('game-status', 'Connexion au salon interrompue. Reconnexion…');
    } finally {
      polling = null;
      if (version === generation && !busy && currentRoom.code === room?.code) {
        const interval = screen === 'arena' ? 80 : 450;
        schedulePoll(failureCount ? 550 : Math.max(0, interval - (performance.now() - sentAt)));
      }
    }
  }, delay);
}

async function enter(action) {
  if (busy) return;
  audio.unlock();
  setBusy(true);
  text('setup-status', 'Connexion…');
  try {
    const result = await request({
      action, name: $('name').value, code: $('code').value.trim().toUpperCase(),
      size: selectedFormat(), difficulty: $('difficulty').value,
    });
    mode = 'online';
    generation++;
    text('setup-status', '');
    text('lobby-status', '');
    accept(result);
    schedulePoll(0);
  } catch (error) {
    text('setup-status', error.message || 'Connexion impossible. Réessayez.');
  } finally {
    setBusy(false);
  }
}

function reset() {
  generation++;
  clearTimeout(poll);
  room = null;
  mode = null;
  game = null;
  onlineView.reset();
  fire = 0;
  fireRound = 0;
  lastLocalShot = -Infinity;
  seen = 0;
  failureCount = 0;
  sparks = [];
  pressed.clear();
  text('game-status', '');
  show('menu');
  if (new URL(location.href).searchParams.has('salon')) history.replaceState(null, '', location.pathname);
}

async function roomAction(action) {
  if (busy || !room) return;
  setBusy(true);
  clearTimeout(poll);
  const code = room.code;
  const token = room.token;
  try {
    if (polling) await polling.catch(() => {});
    if (!room) return;
    const result = await request({ action, code, token });
    if (action === 'leave') reset();
    else {
      accept(result);
      text('lobby-status', '');
      text('game-status', '');
    }
  } catch (error) {
    if (action === 'leave') reset();
    else text(screen === 'lobby' ? 'lobby-status' : 'game-status', error.message);
  } finally {
    setBusy(false);
    if (room) schedulePoll(0);
  }
}

function paintMatch(state) {
  text('copper', String(state?.score[0] ?? 0).padStart(2, '0'));
  text('sage', String(state?.score[1] ?? 0).padStart(2, '0'));
  text('timer', String(state ? Math.ceil(state.left) : 45).padStart(2, '0'));
  text('round', state ? 'MANCHE ' + state.round : 'PREMIER À ' + TARGET);
  if (screen === 'arena') {
    const banner = state.ready ? (state.ready > .75 ? 'À vos marques' : 'Prêts ?') :
      state.result ? (state.result.winner === null ? 'Manche nulle' : 'Manche pour ' + TEAMS[state.result.winner]) : '';
    text('banner', banner);
    $('banner').hidden = !banner;
  }
  if (screen === 'finish') {
    text('finish-title', TEAMS[state.result.winner] + ' remporte le duel');
    text('finish-score', 'Cuivre ' + state.score[0] + ' — ' + state.score[1] + ' Sauge' +
      (room && room.host !== room.you ? ' · L’hôte peut relancer.' : ''));
    $('replay').hidden = Boolean(room && room.host !== room.you);
  }
}

function sendInput() {
  if (mode === 'online' && room && !polling && !busy) schedulePoll(0);
}

function pullTrigger() {
  if (!game || game.ready || game.result) return;
  if (mode === 'solo') {
    soloShot = true;
    return;
  }
  if (!game.players.find(player => player.id === room.you)?.hp) return;
  const now = performance.now();
  if (now - lastLocalShot < RELOAD * 1000) return;
  lastLocalShot = now;
  fire++;
  fireRound = game.round;
  audio.play('shot');
}

function frame(now) {
  const elapsed = Math.min(.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (mode === 'solo' && game && !$('preferences').open && screen === 'arena') {
    accumulator += elapsed;
    while (accumulator >= STEP) {
      tick(game, { solo: mask() }, { solo: soloShot });
      soloShot = false;
      accumulator -= STEP;
    }
    if (game.result?.match) show('finish');
  }
  if (game) {
    for (const event of game.events) {
      if (event.id <= seen) continue;
      seen = event.id;
      const localShot = mode === 'online' && event.type === 'shot' && event.player === room.you;
      if (!localShot && (event.type === 'shot' || event.type === 'hit' || event.type === 'cover')) audio.play(event.type);
      if (event.type === 'hit' || event.type === 'cover') sparks.push({ ...event, at: now });
    }
    sparks = sparks.filter(spark => now - spark.at < 260);
  }
  paintMatch(game);
  const visual = mode === 'online' && game ? onlineView.frame(room.you, now, mask(), now - lastLocalShot < 110) : game;
  draw(visual ?? preview, room?.you ?? (mode === 'solo' ? 'solo' : null), sparks);
  requestAnimationFrame(frame);
}

$('solo-menu').onclick = () => { audio.unlock(); showSetup('solo'); };
$('online-menu').onclick = () => {
  if (hostedGame) {
    const destination = new URL(hostedGame);
    destination.searchParams.set('mode', 'online');
    location.assign(destination);
  } else {
    audio.unlock();
    showSetup('online');
  }
};
$('setup-back').onclick = reset;
$('setup-form').onsubmit = event => {
  event.preventDefault();
  if (chosen === 'solo') startSolo();
  else enter('create');
};
$('join').onclick = () => enter('join');
$('launch').onclick = () => roomAction('launch');
$('switch').onclick = () => roomAction('switch');
for (const id of ['exit', 'leave', 'finish-leave']) $(id).onclick = () => (room ? roomAction('leave') : reset());
$('replay').onclick = () => (room ? roomAction('replay') : startSolo());
$('copy').onclick = async () => {
  const url = new URL(location.href);
  url.searchParams.set('salon', room.code);
  try {
    await navigator.clipboard.writeText(url.href);
    text('lobby-status', 'Lien copié. Partagez-le avec vos amis.');
  } catch {
    text('lobby-status', 'Partagez ce code : ' + room.code);
  }
};
$('settings').onclick = () => {
  audio.unlock();
  releaseInputs();
  $('preferences').showModal();
};
$('preferences').addEventListener('close', () => {
  capture = null;
  text('binding-status', '');
});
$('reset').onclick = () => {
  prefs.keys = { ...defaults };
  capture = null;
  text('binding-status', 'Touches restaurées.');
  save();
  paintKeys();
};
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('cabinet').requestFullscreen();
  } catch { text('game-status', 'Plein écran indisponible dans ce navigateur.'); }
};
for (const control of ['music', 'effects']) {
  $(control).onclick = () => {
    prefs[control] = !prefs[control];
    audio[control] = prefs[control];
    audio.unlock();
    audio.levels();
    save();
    markAudio();
  };
}
window.addEventListener('keydown', event => {
  const key = physicalKey(event);
  if (capture && $('preferences').open) {
    event.preventDefault();
    if (event.key === 'Escape') {
      capture = null;
      text('binding-status', 'Modification annulée.');
    } else if (!event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey &&
      /^([A-Z0-9]|Arrow(Up|Down|Left|Right)|Space|Numpad[0-9])$/.test(key)) {
      const duplicate = Object.keys(prefs.keys).find(action => action !== capture && prefs.keys[action] === key);
      if (duplicate) {
        text('binding-status', 'Cette touche commande déjà « ' + labels[duplicate] + ' ».');
        return;
      }
      prefs.keys[capture] = key;
      capture = null;
      text('binding-status', 'Touche enregistrée.');
      save();
      paintKeys();
    }
    return;
  }
  if (eligible() && Object.values(prefs.keys).includes(key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    if (event.repeat || pressed.has(key)) return;
    pressed.add(key);
    if (key === prefs.keys.fire) pullTrigger();
    sendInput();
  }
}, { capture: true });
window.addEventListener('keyup', event => {
  if (pressed.delete(physicalKey(event))) sendInput();
});
function releaseInputs() {
  pressed.clear();
  soloShot = false;
  sendInput();
}
window.addEventListener('blur', releaseInputs);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseInputs(); });

paintKeys();
markAudio();
if (!hostedGame && invite && ROOM_CODE.test(invite.toUpperCase())) {
  showSetup('online');
  $('code').value = invite.toUpperCase();
} else if (!hostedGame && new URL(location.href).searchParams.get('mode') === 'online') showSetup('online');
requestAnimationFrame(frame);
