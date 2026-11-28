// The three.js view: one mesh per 16-cube chunk, rebuilt as blocks change; a star field and soft
// glow sprites for Sunshards and the Emberflow; and the camera, either the miner's first-person eye
// or a slow orbit for the title screen. The page's own gradient shows through the transparent canvas.
import * as THREE from '../vendor/three.module.min.js';
import { SUNSHARD, WORLD } from './config.js';
import { buildChunkGeometry } from './mesher.js';

const C = WORLD.chunk;
const CHUNKS_X = Math.ceil(WORLD.width / C);
const CHUNKS_Y = Math.ceil(WORLD.height / C);
const CHUNKS_Z = Math.ceil(WORLD.depth / C);
const keyOf = (cx, cy, cz) => `${cx},${cy},${cz}`;

/** A soft round sprite texture, drawn once on a canvas: no image file, no network. */
function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  const gradient = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.4)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x17263a, 70, 165);
  const camera = new THREE.PerspectiveCamera(72, 1280 / 720, 0.08, 700);
  camera.rotation.order = 'YXZ';

  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true });
  const chunks = new Map();
  const glow = glowTexture();
  const glows = new Map();

  // A loose shell of stars, far outside the islands and untouched by fog.
  const starCount = 520;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const height = 0.1 + Math.random() * 0.9;
    const radius = 190 + Math.random() * 90;
    starPositions[i * 3] = Math.cos(angle) * radius;
    starPositions[i * 3 + 1] = 30 + height * 150;
    starPositions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  const stars = new THREE.BufferGeometry();
  stars.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0xcfe4ff, size: 0.9, sizeAttenuation: true, fog: false, transparent: true, opacity: 0.8, depthWrite: false })));

  const aimBox = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
    new THREE.LineBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.85, depthTest: true }),
  );
  aimBox.visible = false;
  scene.add(aimBox);

  function removeChunk(key) {
    const mesh = chunks.get(key);
    if (!mesh) return;
    scene.remove(mesh);
    mesh.geometry.dispose();
    chunks.delete(key);
  }

  function rebuildChunk(world, cx, cy, cz) {
    const key = keyOf(cx, cy, cz);
    const geometry = buildChunkGeometry(world, cx, cy, cz);
    if (geometry === null) {
      removeChunk(key);
      return;
    }
    const existing = chunks.get(key);
    if (existing) {
      existing.geometry.dispose();
      existing.geometry = geometry;
    } else {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      chunks.set(key, mesh);
    }
  }

  /** Build every chunk from scratch (world generation or reset). */
  function rebuildAll(world) {
    for (const key of [...chunks.keys()]) removeChunk(key);
    for (let cy = 0; cy < CHUNKS_Y; cy += 1) {
      for (let cz = 0; cz < CHUNKS_Z; cz += 1) {
        for (let cx = 0; cx < CHUNKS_X; cx += 1) rebuildChunk(world, cx, cy, cz);
      }
    }
    for (const [, sprite] of glows) {
      scene.remove(sprite);
      sprite.material.dispose();
    }
    glows.clear();
    syncGlow(world);
  }

  /** Keep one additive sprite over every Sunshard still in the world, and one over the Emberflow. */
  function syncGlow(world) {
    for (const [key, sprite] of [...glows]) {
      if (key.startsWith('ember:')) continue;
      if (world.get(sprite.userData.x, sprite.userData.y, sprite.userData.z) !== SUNSHARD) {
        scene.remove(sprite);
        sprite.material.dispose();
        glows.delete(key);
      }
    }
    for (const [x, y, z] of world.state.shards) {
      const key = `shard:${x},${y},${z}`;
      if (glows.has(key) || world.get(x, y, z) !== SUNSHARD) continue;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffcf62, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      sprite.position.set(x + 0.5, y + 0.5, z + 0.5);
      sprite.scale.set(2.4, 2.4, 1);
      sprite.userData = { x, y, z };
      scene.add(sprite);
      glows.set(key, sprite);
    }
    const emberKey = `ember:${world.state.ember.x},${world.state.ember.z}`;
    if (!glows.has(emberKey)) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff7326, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      sprite.position.set(world.state.ember.x + 0.5, 18.2, world.state.ember.z + 0.5);
      sprite.scale.set(11, 7, 1);
      scene.add(sprite);
      glows.set(emberKey, sprite);
    }
  }

  /** Rebuild only the chunks a block edit touched, then refresh the glow sprites. */
  function syncDirty(world) {
    for (const key of world.takeDirty()) {
      const [cx, cy, cz] = key.split(',').map(Number);
      rebuildChunk(world, cx, cy, cz);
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

  function render(game, view) {
    const { run } = game;
    if (view?.orbit) {
      camera.fov = 58;
      camera.position.set(view.orbit.eye[0], view.orbit.eye[1], view.orbit.eye[2]);
      camera.lookAt(view.orbit.target[0], view.orbit.target[1], view.orbit.target[2]);
    } else {
      camera.fov = 72;
      const eye = game.player.eye();
      camera.position.set(eye.x, eye.y, eye.z);
      camera.rotation.set(game.look.pitch, game.look.yaw, 0, 'YXZ');
    }
    camera.updateProjectionMatrix();

    aimBox.visible = run.mode === 'play' && Boolean(run.aim);
    if (run.aim) aimBox.position.set(run.aim.x + 0.5, run.aim.y + 0.5, run.aim.z + 0.5);

    // Keep the glow sprites breathing without adding a light or a post-processing pass.
    const t = performance.now() / 1000;
    glows.forEach((sprite, key) => {
      if (!key.startsWith('ember:')) sprite.material.opacity = 0.42 + Math.sin(t * 2.4 + sprite.position.x) * 0.12;
    });

    renderer.render(scene, camera);
  }

  resize();
  window.addEventListener('resize', resize);

  return { render, rebuildAll, syncDirty, scene, camera, renderer };
}
