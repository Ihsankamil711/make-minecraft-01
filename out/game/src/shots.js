// The screenshot scenes behind ?shot=start|play|sky|lost. Each runs the real game rules and world,
// then poses the miner and camera at a readable moment: the title orbit, a quarry floor with the
// score mid-run, the upside-down Hollow Sky in inverted gravity, and the Emberflow failure screen.
import { MODE } from './game.js';
import { QUARRY, SKY, SUNSHARD } from './config.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Point a look vector from `from` toward `to`. */
function lookAt(look, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  look.yaw = Math.atan2(-dx, -dz);
  look.pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -1.5, 1.5);
}

/** Set `game` to the named scene, returning the orbit view for the title or null for first-person. */
export function stageShot(name, game) {
  if (name === 'play') {
    game.start();
    game.player.spawn(QUARRY.cx + 6.5, QUARRY.cz + 11.5);
    game.stageShards(2);
    game.run.time = 83;
    game.run.message = 'Sunshard 3 of 7 — the Emberflow is east';
    game.run.messageTimer = 999;
    lookAt(game.look, game.player.eye(), { x: QUARRY.cx + 11, y: 21, z: QUARRY.cz - 7 });
    game.updateAim();
    return null;
  }

  if (name === 'sky') {
    game.start();
    game.player.spawnInverted(SKY.cx + 4.5, SKY.cz + 5.5);
    game.run.gravity = 1;
    game.stageShards(5);
    game.run.time = 146;
    game.run.message = 'GRAVITY UP — A / D mirrored, the ceiling is the floor';
    game.run.messageTimer = 999;
    const shard = game.world.state.shards.find(([x, y, z]) => x > SKY.cx && z < SKY.cz + 10 && game.world.get(x, y, z) === SUNSHARD);
    const target = shard ? { x: shard[0] + 0.5, y: shard[1] + 0.5, z: shard[2] + 0.5 } : { x: SKY.cx, y: SKY.floor, z: SKY.cz };
    lookAt(game.look, game.player.eye(), target);
    game.updateAim();
    return null;
  }

  if (name === 'lost') {
    game.start();
    game.stageShards(3);
    game.run.time = 132;
    game.player.spawn(game.world.state.ember.x - 4.5, game.world.state.ember.z - 1.5);
    lookAt(game.look, game.player.eye(), { x: game.world.state.ember.x, y: 17.5, z: game.world.state.ember.z });
    game.run.mode = MODE.LOST;
    game.run.message = 'The Emberflow took you';
    game.flash('rgba(255, 96, 28, 0.38)', 0.85);
    game.updateAim();
    return null;
  }

  game.run.mode = MODE.TITLE;
  return {
    orbit: {
      eye: [QUARRY.cx + 44, 34, QUARRY.cz + 47],
      target: [QUARRY.cx, 33, QUARRY.cz],
    },
  };
}
