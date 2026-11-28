// The four staged screenshot scenes behind ?shot=start|play|sky|lost. Each one uses the real world and
// the real rules, then poses miner, camera and state at a moment worth a still: the title orbit, a
// quarry floor mid-run, the Hollow Sky walked in inverted gravity, and the Emberflow failure card.
import { MODE } from './game.js';
import { QUARRY, SKY, SUNSHARD } from './config.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Aim a `look` object from one point at another, the way a player would turn their head. */
function aimAt(look, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  look.yaw = Math.atan2(-dx, -dz);
  look.pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -1.5, 1.5);
}

/** Hold a HUD line on screen for the whole capture instead of letting its timer run out. */
function holdMessage(game, text) {
  game.run.message = text;
  game.run.messageTimer = 999;
}

const SCENES = {
  /** A quarry floor with two shards banked, the crater's glow in the distance. */
  play(game) {
    game.start();
    game.player.spawn(QUARRY.cx + 6.5, QUARRY.cz + 11.5);
    game.stageShards(2);
    game.run.time = 83;
    holdMessage(game, 'Sunshard 3 of 7 — the Emberflow is east');
    aimAt(game.look, game.player.eye(), { x: QUARRY.cx + 11, y: 21, z: QUARRY.cz - 7 });
    game.updateAim();
    return null;
  },

  /** Standing on the ceiling of the world, looking at a shard no ordinary miner could reach. */
  sky(game) {
    game.start();
    game.player.spawnInverted(SKY.cx + 4.5, SKY.cz + 5.5);
    game.run.gravity = 1;
    game.stageShards(5);
    game.run.time = 146;
    holdMessage(game, 'GRAVITY UP — A / D mirrored, the ceiling is the floor');
    const shard = game.world.state.shards.find(
      ([x, y, z]) => x > SKY.cx && z < SKY.cz + 10 && game.world.get(x, y, z) === SUNSHARD,
    );
    const target = shard
      ? { x: shard[0] + 0.5, y: shard[1] + 0.5, z: shard[2] + 0.5 }
      : { x: SKY.cx, y: SKY.floor, z: SKY.cz };
    aimAt(game.look, game.player.eye(), target);
    game.updateAim();
    return null;
  },

  /** The moment the Emberflow wins, with the run summary on the card. */
  lost(game) {
    game.start();
    game.stageShards(3);
    game.run.time = 132;
    game.player.spawn(game.world.state.ember.x - 4.5, game.world.state.ember.z - 1.5);
    aimAt(game.look, game.player.eye(), {
      x: game.world.state.ember.x,
      y: 17.5,
      z: game.world.state.ember.z,
    });
    game.run.mode = MODE.LOST;
    game.run.message = 'The Emberflow took you';
    game.flash('rgba(255, 96, 28, 0.38)', 0.85);
    game.updateAim();
    return null;
  },
};

/** Pose `game` for the named scene, returning the orbit view for the title or null for first person. */
export function stageShot(name, game) {
  if (SCENES[name]) return SCENES[name](game);
  game.run.mode = MODE.TITLE;
  return {
    orbit: {
      eye: [QUARRY.cx + 44, 34, QUARRY.cz + 47],
      target: [QUARRY.cx, 33, QUARRY.cz],
    },
  };
}
