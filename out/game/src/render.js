// The three.js view. One mesh per 16-cube chunk is kept and rebuilt as blocks change; a star shell and
// additive glow sprites give the void and the bright blocks some life; the camera is either the
// miner's eye or a slow orbit over the quarry for the title screen. The page's own gradient shows
// through the clear canvas, so the sky needs no geometry of its own.
import * as THREE from '../vendor/three.module.min.js';
import { SUNSHARD, WORLD } from './config.js';
import { buildChunkGeometry } from './mesher.js';

const CHUNK = WORLD.chunk;
const GRID_X = Math.ceil(WORLD.width / CHUNK);
const GRID_Y = Math.ceil(WORLD.height / CHUNK);
const GRID_Z = Math.ceil(WORLD.depth / CHUNK);
const chunkKey = (cx, cy, cz) => `${cx},${cy},${cz}`;

const STAR_COUNT = 520;
const FOG = { color: 0x17263a, near: 70, far: 165 };
const AIM_COLOR = 0xfff2b0;
const EYE_FOV = 72;
const ORBIT_FOV = 58;

/** A soft round sprite drawn once on a 2D canvas: a glow with no image file and no request. */
function makeGlowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  const falloff = g.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  falloff.addColorStop(0, 'rgba(255,255,255,0.95)');
  falloff.addColorStop(0.35, 'rgba(255,255,255,0.4)');
  falloff.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = falloff;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A far shell of points, outside the fog's reach so it never dims. */
function buildStars(scene) {
  const positions = new Float32Array(STAR_COUNT * 3);
  for (let i = 0; i < STAR_COUNT; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 190 + Math.random() * 90;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = 30 + (0.1 + Math.random() * 0.9) * 150;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xcfe4ff, size: 0.9, sizeAttenuation: true, fog: false,
    transparent: true, opacity: 0.8, depthWrite: false,
  });
  scene.add(new THREE.Points(geometry, material));
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: true, powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG.color, FOG.near, FOG.far);
  const camera = new THREE.PerspectiveCamera(EYE_FOV, 1280 / 720, 0.08, 700);
  camera.rotation.order = 'YXZ';

  const voxelMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true });
  const chunks = new Map();

  const glowTexture = makeGlowTexture();
  const glows = new Map();
  let emberSprite = null;

  buildStars(scene);

  const aimBox = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
    new THREE.LineBasicMaterial({ color: AIM_COLOR, transparent: true, opacity: 0.85, depthTest: true }),
  );
  aimBox.visible = false;
  scene.add(aimBox);

  /** Throw a chunk's mesh away, geometry and all. */
  function dropChunk(key) {
    const mesh = chunks.get(key);
    if (!mesh) return;
    scene.remove(mesh);
    mesh.geometry.dispose();
    chunks.delete(key);
  }

  /** Rebuild one chunk's geometry, or drop the mesh when the chunk went empty. */
  function refreshChunk(world, cx, cy, cz) {
    const key = chunkKey(cx, cy, cz);
    const geometry = buildChunkGeometry(world, cx, cy, cz);
    if (geometry === null) {
      dropChunk(key);
      return;
    }
    const mesh = chunks.get(key);
    if (mesh) {
      mesh.geometry.dispose();
      mesh.geometry = geometry;
      return;
    }
    const created = new THREE.Mesh(geometry, voxelMaterial);
    created.matrixAutoUpdate = false;
    scene.add(created);
    chunks.set(key, created);
  }

  function makeSprite(color, opacity, x, y, z, sx, sy) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture, color, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    sprite.position.set(x, y, z);
    sprite.scale.set(sx, sy, 1);
    scene.add(sprite);
    return sprite;
  }

  function clearGlow(key) {
    const sprite = glows.get(key);
    if (!sprite) return;
    scene.remove(sprite);
    sprite.material.dispose();
    glows.delete(key);
  }

  /**
   * One breathing sprite over every Sunshard still in the world, and one steady one over the crater.
   * Mining a shard takes its sprite with it, so the goal is visible before the HUD says a word.
   */
  function syncGlow(world) {
    for (const [key, sprite] of [...glows]) {
      if (sprite.userData.kind === 'ember') continue;
      const { x, y, z } = sprite.userData;
      if (world.get(x, y, z) !== SUNSHARD) clearGlow(key);
    }
    for (const [x, y, z] of world.state.shards) {
      const key = `shard:${x},${y},${z}`;
      if (world.get(x, y, z) !== SUNSHARD) continue;
      if (glows.has(key)) continue;
      const sprite = makeSprite(0xffcf62, 0.5, x + 0.5, y + 0.5, z + 0.5, 2.4, 2.4);
      sprite.userData = { kind: 'shard', x, y, z };
      glows.set(key, sprite);
    }
    if (!emberSprite) {
      emberSprite = makeSprite(0xff7326, 0.45, world.state.ember.x + 0.5, 18.2, world.state.ember.z + 0.5, 11, 7);
      emberSprite.userData = { kind: 'ember' };
    }
  }

  /** Build every chunk and reset the glow field: for a new world, or the first one. */
  function rebuildAll(world) {
    for (const key of [...chunks.keys()]) dropChunk(key);
    for (let cy = 0; cy < GRID_Y; cy += 1) {
      for (let cz = 0; cz < GRID_Z; cz += 1) {
        for (let cx = 0; cx < GRID_X; cx += 1) refreshChunk(world, cx, cy, cz);
      }
    }
    for (const key of [...glows.keys()]) clearGlow(key);
    emberSprite = null;
    syncGlow(world);
  }

  /** Rebuild only the chunks a block edit marked, then refresh the glow field. */
  function syncDirty(world) {
    for (const key of world.takeDirty()) {
      const [cx, cy, cz] = key.split(',').map(Number);
      refreshChunk(world, cx, cy, cz);
    }
    syncGlow(world);
  }

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }

  /** Point the camera down the miner's eye, or along the title screen's slow orbit. */
  function placeCamera(game, view) {
    if (view && view.orbit) {
      const [ex, ey, ez] = view.orbit.eye;
      const [tx, ty, tz] = view.orbit.target;
      camera.fov = ORBIT_FOV;
      camera.position.set(ex, ey, ez);
      camera.lookAt(tx, ty, tz);
    } else {
      const eye = game.player.eye();
      camera.fov = EYE_FOV;
      camera.position.set(eye.x, eye.y, eye.z);
      camera.rotation.set(game.look.pitch, game.look.yaw, 0, 'YXZ');
    }
    camera.updateProjectionMatrix();
  }

  function render(game, view) {
    const { run } = game;
    placeCamera(game, view);

    aimBox.visible = run.mode === 'play' && Boolean(run.aim);
    if (run.aim) aimBox.position.set(run.aim.x + 0.5, run.aim.y + 0.5, run.aim.z + 0.5);

    const seconds = performance.now() / 1000;
    for (const sprite of glows.values()) {
      if (sprite.userData.kind === 'ember') continue;
      sprite.material.opacity = 0.42 + Math.sin(seconds * 2.4 + sprite.position.x) * 0.12;
    }

    renderer.render(scene, camera);
  }

  resize();
  window.addEventListener('resize', resize);

  return { render, rebuildAll, syncDirty, scene, camera, renderer };
}
