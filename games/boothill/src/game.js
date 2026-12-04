export const WIDTH = 320;
export const HEIGHT = 144;
export const TOP = 63;
export const STEP = 1 / 40;
export const DURATION = 45;
export const TARGET = 5;
export const RELOAD = 0.4;
export const ROOM_CODE = /^[A-Z0-9]{6}$/;
export const KEY = { up: 1, down: 2, left: 4, right: 8, fire: 16 };
export const TEAMS = ['Cuivre', 'Sauge'];

export function teamSizes(format) {
  if (format === '4v2') return [4, 2];
  const size = [1, 2, 3, 4].includes(format) ? format : 1;
  return [size, size];
}

const obstacles = [
  [156, 76, 9, 11, 3, 'wagon'], [156, 116, 9, 11, 3, 'wagon'],
  [126, 92, 5, 8, 2, 'cactus'], [185, 102, 5, 8, 2, 'cactus'],
  [108, 127, 7, 5, 2, 'crate'], [205, 71, 7, 5, 2, 'crate'],
];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const overlaps = (x, y, box, rx = 0, ry = rx) =>
  Math.abs(x - box.x) < box.w + rx && Math.abs(y - box.y) < box.h + ry;

export function newMatch(roster, difficulty = 'normal') {
  const game = { time: 0, seq: 0, events: [], score: [0, 0], round: 0, difficulty };
  nextRound(game, roster);
  return game;
}

function nextRound(game, roster = game.players) {
  const count = [0, 0];
  game.round++;
  game.players = roster.map(({ id, name, team, bot }) => {
    const slot = count[team]++;
    const y = roster.filter(player => player.team === team).length === 1 ? 99 : 70 + slot * 19;
    return { id, name, team, bot, x: team ? 283 : 37, y, hp: 2, cooldown: 0, shot: 0, hit: 0, phase: slot * 0.81 + team };
  });
  game.cover = obstacles.map(([x, y, w, h, hp, type]) => ({ x, y, w, h, hp, type }));
  game.bullets = [];
  game.left = DURATION;
  game.ready = 1.5;
  game.result = null;
  game.break = 0;
}

function event(game, type, x, y, player) {
  const id = ++game.seq;
  game.events.push({ id, type, x, y, player });
  return id;
  if (game.events.length > 32) game.events.shift();
}

function botInput(game, player) {
  let target;
  let closest = Infinity;
  for (const other of game.players) {
    if (other.team === player.team || !other.hp) continue;
    const distance = Math.abs(other.y - player.y) * 2 + Math.abs(other.x - player.x) * 0.16;
    if (distance < closest) {
      target = other;
      closest = distance;
    }
  }
  if (!target) return 0;
  const { time, difficulty } = game;
  const wave = Math.sin(time * (difficulty === 'hard' ? 3 : 2) + player.phase);
  const y = target.y - player.y + wave * (difficulty === 'easy' ? 12 : 5);
  const desiredX = (player.team ? 248 : 72) + wave * 20;
  let input = Math.abs(y) > 2 ? (y < 0 ? KEY.up : KEY.down) : 0;
  if (Math.abs(desiredX - player.x) > 4) input |= desiredX < player.x ? KEY.left : KEY.right;
  if (Math.abs(target.y - player.y) < (difficulty === 'hard' ? 7 : 4) || wave > 0.86) input |= KEY.fire;
  return input;
}

export function movePlayer(game, player, input, dt) {
  const dx = Number(Boolean(input & KEY.right)) - Number(Boolean(input & KEY.left));
  const dy = Number(Boolean(input & KEY.down)) - Number(Boolean(input & KEY.up));
  const speed = player.bot ? { easy: 25, normal: 36, hard: 49 }[game.difficulty] : 52;
  const stride = speed * dt * (dx && dy ? Math.SQRT1_2 : 1);
  const x = clamp(player.x + dx * stride, player.team ? 173 : 12, player.team ? 308 : 147);
  const y = clamp(player.y + dy * stride, TOP + 4, HEIGHT - 8);
  if (!game.cover.some(box => box.hp && overlaps(x, player.y, box, 4, 3))) player.x = x;
  if (!game.cover.some(box => box.hp && overlaps(player.x, y, box, 4, 3))) player.y = y;
}

function shoot(game, player) {
  const direction = player.team ? -1 : 1;
  const id = event(game, 'shot', player.x, player.y, player.id);
  game.bullets.push({ id, x: player.x + direction * 7, y: player.y, direction, team: player.team });
  player.cooldown = player.bot ? { easy: 0.93, normal: 0.66, hard: 0.48 }[game.difficulty] : RELOAD;
  player.shot = 0.11;
}

function moveBullets(game, dt) {
  game.bullets = game.bullets.filter(bullet => {
    // Steps of two pixels keep fast projectiles from skipping narrow scenery.
    const travel = 170 * dt;
    const steps = Math.ceil(travel / 2);
    for (let step = 0; step < steps; step++) {
      bullet.x += bullet.direction * travel / steps;
      if (bullet.x < 0 || bullet.x > WIDTH) return false;
      const cover = game.cover.find(box => box.hp && overlaps(bullet.x, bullet.y, box));
      if (cover) {
        cover.hp--;
        event(game, 'cover', bullet.x, bullet.y);
        return false;
      }
      const target = game.players.find(player => player.team !== bullet.team && player.hp &&
        Math.abs(player.x - bullet.x) < 4 && Math.abs(player.y - bullet.y) < 4);
      if (target) {
        target.hp--;
        target.hit = 0.23;
        event(game, 'hit', target.x, target.y);
        return false;
      }
    }
    return true;
  });
}

export function tick(game, inputs = {}, shots = {}) {
  const dt = STEP;
  if (game.result?.match) return;
  game.time += dt;
  if (game.result) {
    game.break -= dt;
    if (game.break <= 0) nextRound(game);
    return;
  }
  if (game.ready > 0) {
    game.ready = Math.max(0, game.ready - dt);
    for (const player of game.players) player.trigger = Boolean(inputs[player.id] & KEY.fire);
    return;
  }
  game.left = Math.max(0, game.left - dt);
  for (const player of game.players) {
    if (!player.hp) continue;
    player.cooldown -= dt;
    player.shot = Math.max(0, player.shot - dt);
    player.hit = Math.max(0, player.hit - dt);
    const input = player.bot ? botInput(game, player) : (inputs[player.id] ?? 0);
    const held = Boolean(input & KEY.fire);
    const firing = player.bot ? held : shots[player.id] || (held && !player.trigger);
    player.trigger = held;
    movePlayer(game, player, input, dt);
    if (firing && player.cooldown <= 0) shoot(game, player);
  }
  moveBullets(game, dt);
  const health = [0, 0];
  const players = [0, 0];
  for (const player of game.players) {
    health[player.team] += player.hp;
    players[player.team]++;
  }
  if (!health[0] || !health[1] || !game.left) {
    const advantage = health[0] * players[1] - health[1] * players[0];
    const winner = advantage === 0 ? null : Number(advantage < 0);
    if (winner !== null) game.score[winner]++;
    game.result = { winner, match: game.score.includes(TARGET) };
    game.break = 2.6;
    event(game, 'round');
  }
}

export function soloRoster(format) {
  const [copper, sage] = teamSizes(format);
  return [{ id: 'solo', name: 'Vous', team: 0, bot: false }, ...botRoster([copper - 1, sage])];
}

export function botRoster(count) {
  return count.flatMap((total, team) => Array.from({ length: total }, (_, i) => ({
    id: 'bot-' + team + '-' + i, name: 'Bot ' + (i + 1), team, bot: true,
  })));
}
