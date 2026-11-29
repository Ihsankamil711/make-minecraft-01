// The rules of a run, in one place: a generated world, the miner's body, the satchel, the Sunshard
// count, the clock and the three ways a run can end. Mining a block of Mirrorstrata turns gravity
// over, which sends the miner upward to the Hollow Sky; mining one up there turns it back down.
// Rules only record events — sound and screen flashes are the caller's business.
import {
  AIR, BEST_KEY, BLOCKS, CLOUDSTONE, CRYSTAL, DEADWOOD, HOTBAR, LOAM, MINING, MIRROR, PEAT, REACH,
  SHARDS, START_CARRIED, SUNSHARD, WORLD,
} from './config.js';
import { createPlayer } from './player.js';
import { createWorld } from './world.js';

export const MODE = { TITLE: 'title', PLAY: 'play', PAUSED: 'paused', WON: 'won', LOST: 'lost' };

/** A best time of zero means "none yet", so the clock starts from nothing. */
const NO_BEST = 0;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || NO_BEST;
  } catch {
    return NO_BEST;
  }
}

function writeBest(seconds) {
  try {
    window.localStorage.setItem(BEST_KEY, String(seconds));
  } catch {
    // Private modes and blocked storage: a best time just lasts this visit.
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
    mining: null,
    flash: { color: '', value: 0 },
  };

  const look = { yaw: player.body.yaw, pitch: player.body.pitch };
  const events = [];

  function emit(type, detail = {}) {
    events.push({ type, ...detail });
  }

  /** Put a line on the HUD that clears itself. */
  function say(text, seconds = 2.6) {
    run.message = text;
    run.messageTimer = seconds;
  }

  /** Take the card back to the moment a run begins, whatever ended the last one. */
  function resetRun() {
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
    run.mining = null;
    run.best = readBest();
    look.yaw = player.body.yaw;
    look.pitch = player.body.pitch;
  }

  function syncLookToBody() {
    look.yaw = player.body.yaw;
    look.pitch = player.body.pitch;
  }

  /** Begin a run in the world as generated. */
  function start() {
    player.spawn();
    resetRun();
    run.mode = MODE.PLAY;
    say('Find all seven Sunshards. The violet seam at the roots is a door.');
  }

  /** Generate a fresh world and begin a run in it. */
  function restart(nextSeed = Math.floor(Math.random() * 4294967296)) {
    world.generate(nextSeed);
    player.spawn();
    resetRun();
    run.mode = MODE.PLAY;
    say('A fresh quarry. Find all seven Sunshards.');
    emit('restart');
  }

  /** Aim down the camera's forward ray and remember the first block within reach. */
  function updateAim() {
    const eye = player.eye();
    const flat = Math.cos(look.pitch);
    const direction = {
      x: -Math.sin(look.yaw) * flat,
      y: Math.sin(look.pitch),
      z: -Math.cos(look.yaw) * flat,
    };
    run.aim = world.raycast(eye, direction, REACH);
    return run.aim;
  }

  function win() {
    if (run.mode !== MODE.PLAY) return;
    run.mode = MODE.WON;
    const seconds = Math.max(1, Math.floor(run.time));
    if (run.best === NO_BEST || seconds < run.best) {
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

  /** Mine whatever the aim ray found: shards score, mirrors flip gravity, the rest go in the bag. */
  function mine(target = run.aim) {
    const aim = target;
    run.mining = null;
    if (!aim) return;
    const block = BLOCKS[aim.block];
    if (!block.breakable) {
      say('Anchorstone is the world\'s own bone: it will not break.');
      emit('refuse');
      return;
    }

    // The burst keeps the block's own colour, so a stone hit and a gold hit read differently.
    const tint = block.colors[1];
    world.set(aim.x, aim.y, aim.z, AIR);
    run.dug += 1;

    if (aim.block === SUNSHARD) {
      run.shards += 1;
      emit('shard', { x: aim.x, y: aim.y, z: aim.z });
      if (run.shards >= run.total) {
        say('The last Sunshard answers.');
        win();
      } else {
        say(`Sunshard ${run.shards} of ${run.total}`);
      }
      return;
    }

    if (aim.block === MIRROR) {
      player.flip();
      run.gravity = player.body.gravity;
      run.flips += 1;
      emit('flip', { gravity: run.gravity, x: player.body.x, y: player.body.y, z: player.body.z });
      say(run.gravity === 1
        ? 'Mirrorstrata breaks. Gravity turns over: down is behind you now.'
        : 'The mirror answers. Gravity pulls down again, toward the quarry.');
      return;
    }

    if (block.yield !== undefined) {
      run.carried[block.yield] = (run.carried[block.yield] ?? 0) + 1;
    }
    const soft = aim.block === CLOUDSTONE || aim.block === LOAM || aim.block === PEAT;
    const kind = aim.block === DEADWOOD ? 'wood' : aim.block === CRYSTAL ? 'crystal'
      : soft ? 'loam' : 'stone';
    emit('dig', { kind, x: aim.x, y: aim.y, z: aim.z, color: tint });
  }

  /** A click starts a short crack animation on the aimed block; the break happens when it completes. */
  function beginMining() {
    const aim = run.aim;
    if (!aim) return;
    if (!BLOCKS[aim.block].breakable) {
      mine(aim);
      return;
    }
    const key = `${aim.x},${aim.y},${aim.z}`;
    if (run.mining && run.mining.key === key) return;
    run.mining = { key, x: aim.x, y: aim.y, z: aim.z, progress: 0, stage: 0 };
    emit('chip', { stage: 0 });
  }

  /** Advance the crack animation one fixed step, and break the block when it is through. */
  function advanceMining(dt) {
    const mining = run.mining;
    if (!mining) return;
    const aim = run.aim;
    if (!aim || aim.x !== mining.x || aim.y !== mining.y || aim.z !== mining.z) {
      run.mining = null;
      return;
    }
    mining.progress += dt / MINING.seconds;
    const stage = Math.min(MINING.stages - 1, Math.floor(mining.progress * MINING.stages));
    if (stage !== mining.stage) {
      mining.stage = stage;
      emit('chip', { stage });
    }
    if (mining.progress >= 1) mine(aim);
  }

  /** Would a block at this cell be inside the miner's own box? */
  function throughBody(box, x, y, z) {
    return x + 1 > box.minX && x < box.maxX
      && y + 1 > box.minY && y < box.maxY
      && z + 1 > box.minZ && z < box.maxZ;
  }

  /** Put the selected hotbar block against the aimed face, if it fits and is not inside the body. */
  function build() {
    const aim = run.aim;
    if (!aim) return;
    const id = HOTBAR[run.selected];
    if ((run.carried[id] ?? 0) <= 0) {
      say(`No ${BLOCKS[id].name} left: mine some first.`);
      emit('refuse');
      return;
    }

    const x = aim.x + aim.normal[0];
    const y = aim.y + aim.normal[1];
    const z = aim.z + aim.normal[2];
    if (!world.inBounds(x, y, z) || world.get(x, y, z) !== AIR) return;

    if (throughBody(player.box(), x, y, z)) {
      say('Not through your own boots.');
      return;
    }

    world.set(x, y, z, id);
    run.carried[id] -= 1;
    run.placed += 1;
    emit('place');
  }

  /** The three ways a step can end a run, checked in the order the player would notice them. */
  function checkFatal() {
    const body = player.box();
    if (world.hazardInBox(body.minX, body.minY, body.minZ, body.maxX, body.maxY, body.maxZ)) {
      lose('The Emberflow took you.');
      return true;
    }
    if (player.body.y < 2) {
      lose('You fell into the void.');
      return true;
    }
    if (player.body.y > WORLD.height - 2) {
      lose('The sky swallowed you.');
      return true;
    }
    return false;
  }

  /**
   * Advance one fixed step of play. `controls` carries the movement axes, a jump flag, the clicks of
   * this step and an optional hotbar slot. Mining and building happen last, against the fresh aim.
   */
  function step(dt, controls) {
    if (run.mode !== MODE.PLAY) return;
    run.time += dt;

    if (controls.slot !== undefined && controls.slot >= 0) run.selected = controls.slot;
    player.body.yaw = look.yaw;
    player.body.pitch = look.pitch;
    // The body wants the movement axes and the jump flag, which controls carries in separate fields.
    const axes = controls.move ?? { forward: 0, strafe: 0 };
    player.step(dt, { forward: axes.forward, strafe: axes.strafe, jump: controls.jump === true });
    updateAim();

    if (controls.clicks && controls.clicks.dig) beginMining();
    advanceMining(dt);
    if (controls.clicks && controls.clicks.place) build();

    if (checkFatal()) return;

    if (run.messageTimer > 0) {
      run.messageTimer -= dt;
      if (run.messageTimer <= 0) run.message = '';
    }
    if (run.flash.value > 0) run.flash.value = Math.max(0, run.flash.value - dt * 2.2);
  }

  /** Ask the view for a short full-screen flash on the next frames. */
  function flash(color, value = 1) {
    run.flash.color = color;
    run.flash.value = value;
  }

  /** Take the first `count` live Sunshards out of the world, for a staged screenshot scene. */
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

  /** The block the hotbar would place, for labels. */
  function selectedBlock() {
    return HOTBAR[run.selected] ?? HOTBAR[0];
  }

  function takeEvents() {
    return events.splice(0, events.length);
  }

  player.spawn();
  syncLookToBody();

  return {
    world, player, run, look,
    start, restart, step, updateAim, mine, build, flash, stageShards, selectedBlock,
    takeEvents, lose, win,
  };
}
