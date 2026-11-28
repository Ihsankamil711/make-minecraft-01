// The rules of a run: the world, the miner, the satchel, the Sunshard count, the clock, and how a run
// ends (every Sunshard found, the Emberflow touched, or a fall out of the world). Mining a block of
// Mirrorstrata turns gravity over and sends the miner up to the Hollow Sky; mining one up there turns
// it back. Game logic only emits events; sound and screen flashes are the caller's business.
import {
  AIR, BEST_KEY, BLOCKS, CLOUDSTONE, HOTBAR, LOAM, MIRROR, PEAT, SHARDS, START_CARRIED, SUNSHARD, WORLD,
} from './config.js';
import { createPlayer } from './player.js';
import { createWorld } from './world.js';

export const MODE = { TITLE: 'title', PLAY: 'play', PAUSED: 'paused', WON: 'won', LOST: 'lost' };

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function writeBest(seconds) {
  try {
    window.localStorage.setItem(BEST_KEY, String(seconds));
  } catch {
    // Storage can be off: the best time then only lasts this visit.
  }
}

export function createGame(seed) {
  const world = createWorld(seed);
  const player = createPlayer(world);
  const run = {
    mode: MODE.TITLE,
    time: 0,
    shards: 0,
    total: SHARDS,
    selected: 0,
    carried: { ...START_CARRIED },
    placed: 0,
    dug: 0,
    flips: 0,
    gravity: -1,
    message: '',
    messageTimer: 0,
    best: readBest(),
    aim: null,
    flash: { color: '', value: 0 },
  };
  const look = { yaw: player.body.yaw, pitch: player.body.pitch };
  const events = [];

  const emit = (type, detail = {}) => events.push({ type, ...detail });
  const say = (text, seconds = 2.6) => {
    run.message = text;
    run.messageTimer = seconds;
  };

  function freshRun() {
    run.time = 0;
    run.shards = 0;
    run.total = SHARDS;
    run.selected = 0;
    run.carried = { ...START_CARRIED };
    run.placed = 0;
    run.dug = 0;
    run.flips = 0;
    run.gravity = -1;
    run.message = '';
    run.messageTimer = 0;
    run.aim = null;
    run.best = readBest();
    look.yaw = player.body.yaw;
    look.pitch = player.body.pitch;
  }

  /** Begin a run in the world that is already generated. */
  function start() {
    player.spawn();
    freshRun();
    look.yaw = player.body.yaw;
    look.pitch = player.body.pitch;
    run.mode = MODE.PLAY;
    say('Find all seven Sunshards. The violet seam at the roots is a door.');
  }

  /** Build a new world (or rebuild this one) and begin again. */
  function restart(nextSeed = Math.floor(Math.random() * 4294967296)) {
    world.generate(nextSeed);
    player.spawn();
    freshRun();
    look.yaw = player.body.yaw;
    look.pitch = player.body.pitch;
    run.mode = MODE.PLAY;
    say('A fresh quarry. Find all seven Sunshards.');
    emit('restart');
  }

  /** The camera's forward ray, and the block it finds within reach. */
  function updateAim() {
    const eye = player.eye();
    const cos = Math.cos(look.pitch);
    const direction = { x: -Math.sin(look.yaw) * cos, y: Math.sin(look.pitch), z: -Math.cos(look.yaw) * cos };
    run.aim = world.raycast(eye, direction, 6);
    return run.aim;
  }

  function win() {
    if (run.mode !== MODE.PLAY) return;
    run.mode = MODE.WON;
    const seconds = Math.max(1, Math.floor(run.time));
    if (run.best === 0 || seconds < run.best) {
      run.best = seconds;
      writeBest(seconds);
    }
    emit('win');
  }

  function lose(reason) {
    if (run.mode !== MODE.PLAY) return;
    run.mode = MODE.LOST;
    run.message = reason;
    emit('lose', { reason });
  }

  function mine() {
    const aim = run.aim;
    if (!aim) return;
    const block = BLOCKS[aim.block];
    if (!block.breakable) {
      say('Anchorstone is the world\'s own bone: it will not break.');
      emit('refuse');
      return;
    }
    world.set(aim.x, aim.y, aim.z, AIR);
    run.dug += 1;
    if (aim.block === SUNSHARD) {
      run.shards += 1;
      emit('shard');
      say(run.shards === run.total ? 'The last Sunshard answers.' : `Sunshard ${run.shards} of ${run.total}`);
      if (run.shards >= run.total) win();
      return;
    }
    if (aim.block === MIRROR) {
      player.flip();
      run.gravity = player.body.gravity;
      run.flips += 1;
      emit('flip', { gravity: run.gravity });
      say(run.gravity === 1
        ? 'Mirrorstrata breaks. Gravity turns over: down is behind you now.'
        : 'The mirror answers. Gravity pulls down again, toward the quarry.');
      return;
    }
    if (block.yield !== undefined) {
      run.carried[block.yield] = (run.carried[block.yield] ?? 0) + 1;
    }
    const kind = aim.block === CLOUDSTONE || aim.block === LOAM || aim.block === PEAT ? 'loam' : 'stone';
    emit('dig', { kind });
  }

  function build() {
    const aim = run.aim;
    if (!aim) return;
    const id = HOTBAR[run.selected];
    const block = BLOCKS[id];
    if ((run.carried[id] ?? 0) <= 0) {
      say(`No ${block.name} left: mine some first.`);
      emit('refuse');
      return;
    }
    const x = aim.x + aim.normal[0];
    const y = aim.y + aim.normal[1];
    const z = aim.z + aim.normal[2];
    if (!world.inBounds(x, y, z) || world.get(x, y, z) !== AIR) return;
    const p = player.box();
    if (x + 1 > p.minX && x < p.maxX && y + 1 > p.minY && y < p.maxY && z + 1 > p.minZ && z < p.maxZ) {
      say('Not through your own boots.');
      return;
    }
    world.set(x, y, z, id);
    run.carried[id] -= 1;
    run.placed += 1;
    emit('place');
  }

  /**
   * Advance one step of play. `controls` is { move, jump, clicks: {dig, place}, slot } with `move`
   * relative to the current look. Mining and building happen after movement, against the fresh aim.
   */
  function step(dt, controls) {
    if (run.mode !== MODE.PLAY) return;
    run.time += dt;
    if (controls.slot !== undefined && controls.slot >= 0) run.selected = controls.slot;
    player.body.yaw = look.yaw;
    player.body.pitch = look.pitch;
    player.step(dt, controls);
    updateAim();
    if (controls.clicks?.dig) mine();
    if (controls.clicks?.place) build();

    const box = player.box();
    if (world.hazardInBox(box.minX, box.minY, box.minZ, box.maxX, box.maxY, box.maxZ)) {
      lose('The Emberflow took you.');
      return;
    }
    if (player.body.y < 2) lose('You fell into the void.');
    else if (player.body.y > WORLD.height - 2) lose('The sky swallowed you.');

    if (run.messageTimer > 0) {
      run.messageTimer -= dt;
      if (run.messageTimer <= 0) run.message = '';
    }
    if (run.flash.value > 0) run.flash.value = Math.max(0, run.flash.value - dt * 2.2);
  }

  /** Stick a short-lived full-screen flash on the next frames. */
  function flash(color, value = 1) {
    run.flash.color = color;
    run.flash.value = value;
  }

  /** Remove the first `count` Sunshards still in the world, for a staged screenshot scene. */
  function stageShards(count) {
    let taken = 0;
    for (const [x, y, z] of world.state.shards) {
      if (taken >= count) break;
      if (world.get(x, y, z) !== SUNSHARD) continue;
      world.set(x, y, z, AIR);
      run.shards += 1;
      taken += 1;
    }
    return taken;
  }

  /** The hotbar block the miner would place, for HUD labels. */
  function selectedBlock() {
    return HOTBAR[run.selected] ?? HOTBAR[0];
  }

  function takeEvents() {
    return events.splice(0, events.length);
  }

  player.spawn();
  look.yaw = player.body.yaw;
  look.pitch = player.body.pitch;

  return {
    world, player, run, look,
    start, restart, step, updateAim, mine, build, flash, stageShards, selectedBlock,
    takeEvents, lose, win,
  };
}
