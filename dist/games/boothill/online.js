import { movePlayer, STEP } from './game.js';

const MAX_PREDICTION = 900;
const mix = (from, to, amount) => from + (to - from) * amount;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export class OnlineView {
  reset() {
    this.state = null;
    this.from = null;
    this.inputs = [];
    this.offset = { x: 0, y: 0 };
  }

  constructor() {
    this.reset();
  }

  accept(state, you, now, transit, age) {
    if (!this.state || state.round !== this.state.round || state.time < this.state.time || state.result !== null) {
      this.reset();
    }
    const last = this.state;
    const sampledAt = now - Math.min(MAX_PREDICTION, transit / 2 + age);
    if (!last || state.time > last.time) {
      const shown = this.remoteAt(now);
      const before = this.predict(you, now);
      const previousOffset = this.offset;
      const decay = last ? Math.exp(-(now - this.arrived) / 110) : 0;
      this.from = shown;
      this.arrived = now;
      this.blend = last ? clamp((state.time - last.time) * 950, 65, 700) : 90;
      this.sampledAt = last ? Math.max(this.sampledAt, sampledAt) : sampledAt;
      this.state = state;
      const after = this.predict(you, now);
      this.offset = before && after ? {
        x: clamp(before.x + previousOffset.x * decay - after.x, -12, 12),
        y: clamp(before.y + previousOffset.y * decay - after.y, -12, 12),
      } : { x: 0, y: 0 };
    } else {
      this.state = state;
    }
  }

  input(mask, now) {
    if (this.inputs.at(-1)?.mask !== mask) this.inputs.push({ mask, at: now });
    while (this.inputs.length > 1 && this.inputs[1].at < now - MAX_PREDICTION) this.inputs.shift();
  }

  predict(you, now) {
    const state = this.state;
    const player = state?.players.find(other => other.id === you);
    if (!player?.hp || state.ready || state.result || !this.inputs.length) return player;
    const predicted = { ...player };
    let from = this.sampledAt;
    const until = Math.min(now, from + MAX_PREDICTION);
    for (let i = 0; i < this.inputs.length; i++) {
      const command = this.inputs[i];
      if (command.at >= until) break;
      from = Math.max(from, command.at);
      const end = Math.min(until, this.inputs[i + 1]?.at ?? until);
      while (from < end) {
        const duration = Math.min(STEP * 1000, end - from);
        movePlayer(state, predicted, command.mask, duration / 1000);
        from += duration;
      }
    }
    return predicted;
  }

  remoteAt(now) {
    const state = this.state;
    if (!this.from) return state;
    const progress = clamp((now - this.arrived) / this.blend, 0, 1);
    const previousPlayers = new Map(this.from.players.map(player => [player.id, player]));
    const previousBullets = new Map(this.from.bullets.map(bullet => [bullet.id, bullet]));
    return {
      ...state,
      players: state.players.map(player => {
        const last = previousPlayers.get(player.id);
        return last ? { ...player, x: mix(last.x, player.x, progress), y: mix(last.y, player.y, progress) } : player;
      }),
      bullets: state.bullets.map(bullet => {
        const last = previousBullets.get(bullet.id);
        return last && bullet.id !== undefined ? { ...bullet, x: mix(last.x, bullet.x, progress) } : bullet;
      }),
    };
  }

  frame(you, now, input, muzzle) {
    this.input(input, now);
    const remote = this.remoteAt(now);
    const local = this.predict(you, now);
    if (!local?.hp) return remote;
    const correction = Math.exp(-(now - this.arrived) / 110);
    return {
      ...remote,
      players: remote.players.map(player => player.id === you ? {
        ...local,
        x: local.x + this.offset.x * correction,
        y: local.y + this.offset.y * correction,
        shot: muzzle ? .11 : 0,
      } : player),
    };
  }
}
