// The three.js view. Chunks of textured voxels are rebuilt as blocks change; a gradient dome, drifting
// blocky clouds, a height-aware star shell and distance fog give the void depth; additive sprites mark
// Sunshards, glowcrystals and the Emberflow; and short-lived particles, crack overlays and a soft
// camera bob carry the feedback of mining. The camera is the miner's eye or the title screen's orbit.
import * as THREE from '../vendor/three.module.min.js';
import { CRYSTAL, SUNSHARD, WORLD } from './config.js';
import { buildChunkGeometry } from './mesher.js';
import { createBlockAtlas, createCrackTextures } from './textures.js';

const CHUNK = WORLD.chunk;
const GRID_X = Math.ceil(WORLD.width / CHUNK);
const GRID_Y = Math.ceil(WORLD.height / CHUNK);
const GRID_Z = Math.ceil(WORLD.depth / CHUNK);
const chunkKey = (cx, cy, cz) => `${cx},${cy},${cz}`;

const STAR_COUNT = 620;
const FOG = { color: 0x1a2a42, near: 54, far: 155 };
const AIM_COLOR = 0xfff2b0;
const EYE_FOV = 72;
const ORBIT_FOV = 58;
const WORLD_CENTER = { x: WORLD.width / 2, y: 30, z: WORLD.depth / 2 };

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

/** A vertical gradient dome, so the sky has a top and a horizon instead of the page showing through. */
function buildSkyDome(scene) {
  const geometry = new THREE.SphereGeometry(420, 32, 20);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenith: { value: new THREE.Color(0x171332) },
      horizon: { value: new THREE.Color(0x27415f) },
      nadir: { value: new THREE.Color(0x05080e) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 zenith;
      uniform vec3 horizon;
      uniform vec3 nadir;
      void main() {
        float h = vDir.y;
        vec3 upper = mix(horizon, zenith, smoothstep(0.0, 0.78, h));
        vec3 sky = mix(nadir, upper, smoothstep(-0.32, 0.04, h));
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geometry, material);
  dome.position.set(WORLD_CENTER.x, WORLD_CENTER.y, WORLD_CENTER.z);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  scene.add(dome);
}

/** A far shell of points. Opacity rises with the camera, so the stars belong to the Hollow Sky. */
function buildStars(scene) {
  const positions = new Float32Array(STAR_COUNT * 3);
  for (let i = 0; i < STAR_COUNT; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 185 + Math.random() * 110;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = -30 + Math.random() * 220;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xcfe4ff, size: 0.8, sizeAttenuation: true, fog: false,
    transparent: true, opacity: 0.2, depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.renderOrder = -5;
  points.frustumCulled = false;
  scene.add(points);
  return material;
}

/** Loose stacks of flat boxes: blocky clouds that drift, wrap and never need a texture. */
function buildClouds(scene) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const pale = new THREE.MeshBasicMaterial({ color: 0x637da4, transparent: true, opacity: 0.44, fog: true, depthWrite: false });
  const dark = new THREE.MeshBasicMaterial({ color: 0x3e5578, transparent: true, opacity: 0.48, fog: true, depthWrite: false });
  const clouds = [];
  const span = 280;
  const minX = -140;

  for (let i = 0; i < 11; i += 1) {
    const group = new THREE.Group();
    const angle = (i / 11) * Math.PI * 2 + Math.random() * 0.4;
    const radius = 24 + Math.random() * 82;
    const band = i % 3;
    const depth = band === 0 ? -2 + Math.random() * 8
      : band === 1 ? 46 + Math.random() * 11
        : 59 + Math.random() * 17;
    group.position.set(Math.cos(angle) * radius, depth, Math.sin(angle) * radius);
    const pieces = 3 + Math.floor(Math.random() * 4);
    for (let p = 0; p < pieces; p += 1) {
      const mesh = new THREE.Mesh(box, p % 2 === 0 ? pale : dark);
      mesh.scale.set(5 + Math.random() * 9, 1.2 + Math.random() * 1.4, 3 + Math.random() * 5);
      mesh.position.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 8);
      group.add(mesh);
    }
    scene.add(group);
    clouds.push({ group, baseX: group.position.x, speed: 0.45 + Math.random() * 0.9, span, minX });
  }

  return function drift(seconds) {
    for (const cloud of clouds) {
      const travelled = cloud.baseX + seconds * cloud.speed;
      const wrapped = ((travelled - cloud.minX) % cloud.span + cloud.span) % cloud.span;
      cloud.group.position.x = cloud.minX + wrapped;
    }
  };
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: true, powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x05080e, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG.color, FOG.near, FOG.far);
  const camera = new THREE.PerspectiveCamera(EYE_FOV, 1280 / 720, 0.08, 700);
  camera.rotation.order = 'YXZ';

  buildSkyDome(scene);
  const starMaterial = buildStars(scene);
  const driftClouds = buildClouds(scene);

  const atlas = createBlockAtlas();
  atlas.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const voxelMaterial = new THREE.MeshBasicMaterial({
    map: atlas, vertexColors: true, side: THREE.DoubleSide, fog: true,
  });
  const chunks = new Map();

  const glowTexture = makeGlowTexture();
  const glows = new Map();
  const emberSprites = [];

  const crackTextures = createCrackTextures();
  const crackMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.02, 1.02, 1.02),
    new THREE.MeshBasicMaterial({
      map: crackTextures[0], transparent: true, opacity: 0.95, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }),
  );
  crackMesh.visible = false;
  crackMesh.renderOrder = 3;
  scene.add(crackMesh);

  const aimBox = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
    new THREE.LineBasicMaterial({ color: AIM_COLOR, transparent: true, opacity: 0.85, depthTest: true }),
  );
  aimBox.visible = false;
  scene.add(aimBox);

  const bursts = [];
  let lastFrame = performance.now() / 1000;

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
   * One breathing sprite over every glowing thing still in the world: gold over Sunshards, violet over
   * glowcrystals, amber over the crater. Mining a shard takes its sprite with it, so the goal is
   * visible before the HUD says a word, and the danger reads from across the quarry.
   */
  function syncGlow(world) {
    for (const [key, sprite] of [...glows]) {
      if (sprite.userData.kind === 'ember') continue;
      const { x, y, z, block } = sprite.userData;
      if (world.get(x, y, z) !== block) clearGlow(key);
    }
    for (const [x, y, z] of world.state.shards) {
      const key = `shard:${x},${y},${z}`;
      if (world.get(x, y, z) !== SUNSHARD) continue;
      if (glows.has(key)) continue;
      const sprite = makeSprite(0xffcf62, 0.5, x + 0.5, y + 0.5, z + 0.5, 2.4, 2.4);
      sprite.userData = { kind: 'shard', block: SUNSHARD, x, y, z };
      glows.set(key, sprite);
    }
    for (const [x, y, z] of world.state.crystals ?? []) {
      const key = `crystal:${x},${y},${z}`;
      if (world.get(x, y, z) !== CRYSTAL) continue;
      if (glows.has(key)) continue;
      const sprite = makeSprite(0xc99bff, 0.32, x + 0.5, y + 0.5, z + 0.5, 2.0, 2.0);
      sprite.userData = { kind: 'crystal', block: CRYSTAL, x, y, z };
      glows.set(key, sprite);
    }
    if (emberSprites.length === 0) {
      const ex = world.state.ember.x + 0.5;
      const ez = world.state.ember.z + 0.5;
      emberSprites.push(makeSprite(0xff7326, 0.5, ex, 18.2, ez, 13, 8));
      emberSprites.push(makeSprite(0xff9b3d, 0.3, ex + 5, 19.2, ez - 3, 7, 5));
      emberSprites.push(makeSprite(0xff5a1f, 0.26, ex - 5, 18.4, ez + 4, 6, 4));
      for (const sprite of emberSprites) sprite.userData = { kind: 'ember' };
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
    for (const sprite of emberSprites) {
      scene.remove(sprite);
      sprite.material.dispose();
    }
    emberSprites.length = 0;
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

  /**
   * A short-lived burst of points in a block's colour. Dirt particles fall under gravity; sparkles
   * ignore it and blend additively, so a shard pickup and a gravity flip read as light, not debris.
   */
  function burst(position, color, {
    count = 14, speed = 3.2, life = 0.8, gravity = -16, size = 0.1, spread = 0.28, additive = false,
  } = {}) {
    const positions = new Float32Array(count * 3);
    const colours = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const tint = new THREE.Color(color);

    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = position.x + (Math.random() - 0.5) * spread;
      positions[i * 3 + 1] = position.y + (Math.random() - 0.5) * spread;
      positions[i * 3 + 2] = position.z + (Math.random() - 0.5) * spread;
      const theta = Math.random() * Math.PI * 2;
      const rise = Math.random() * 2 - 1;
      const flat = Math.sqrt(Math.max(0, 1 - rise * rise));
      const velocity = speed * (0.35 + Math.random() * 0.85);
      velocities[i * 3] = Math.cos(theta) * flat * velocity;
      velocities[i * 3 + 1] = rise * velocity;
      velocities[i * 3 + 2] = Math.sin(theta) * flat * velocity;
      const light = 0.82 + Math.random() * 0.36;
      colours[i * 3] = tint.r * light;
      colours[i * 3 + 1] = tint.g * light;
      colours[i * 3 + 2] = tint.b * light;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    const material = new THREE.PointsMaterial({
      size, vertexColors: true, transparent: true, opacity: 1, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    scene.add(points);
    bursts.push({ points, velocities, age: 0, life, gravity });
  }

  function updateBursts(dt) {
    for (let index = bursts.length - 1; index >= 0; index -= 1) {
      const entry = bursts[index];
      entry.age += dt;
      const positions = entry.points.geometry.attributes.position.array;
      for (let i = 0; i < positions.length; i += 3) {
        entry.velocities[i + 1] += entry.gravity * dt;
        positions[i] += entry.velocities[i] * dt;
        positions[i + 1] += entry.velocities[i + 1] * dt;
        positions[i + 2] += entry.velocities[i + 2] * dt;
      }
      entry.points.geometry.attributes.position.needsUpdate = true;
      entry.points.material.opacity = Math.max(0, 1 - entry.age / entry.life);
      if (entry.age >= entry.life) {
        scene.remove(entry.points);
        entry.points.geometry.dispose();
        entry.points.material.dispose();
        bursts.splice(index, 1);
      }
    }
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
      const body = game.player.body;
      // A small walk bob and landing dip; both are view-only and never touch the body's position.
      const bob = body.grounded ? Math.sin(body.bob * 2.1) * 0.03 : 0;
      const dip = (body.impact ?? 0) * 0.11;
      camera.fov = EYE_FOV;
      camera.position.set(eye.x, eye.y + bob - dip, eye.z);
      camera.rotation.set(game.look.pitch, game.look.yaw, 0, 'YXZ');
    }
    camera.updateProjectionMatrix();
  }

  function render(game, view) {
    const { run } = game;
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, Math.max(0, now - lastFrame));
    lastFrame = now;

    placeCamera(game, view);
    driftClouds(now);
    starMaterial.opacity = 0.12 + Math.min(0.72, Math.max(0, (camera.position.y - 18) / 30) * 0.72);
    updateBursts(dt);

    aimBox.visible = run.mode === 'play' && Boolean(run.aim);
    if (run.aim) aimBox.position.set(run.aim.x + 0.5, run.aim.y + 0.5, run.aim.z + 0.5);

    if (run.mining) {
      const stage = Math.min(crackTextures.length - 1, Math.max(0, run.mining.stage ?? 0));
      crackMesh.visible = true;
      crackMesh.position.set(run.mining.x + 0.5, run.mining.y + 0.5, run.mining.z + 0.5);
      crackMesh.material.map = crackTextures[stage];
      crackMesh.material.opacity = 0.55 + Math.min(1, run.mining.progress ?? 0) * 0.35;
    } else {
      crackMesh.visible = false;
    }

    for (const sprite of glows.values()) {
      if (sprite.userData.kind === 'ember') continue;
      const rate = sprite.userData.kind === 'crystal' ? 1.6 : 2.4;
      sprite.material.opacity = 0.4 + Math.sin(now * rate + sprite.position.x) * 0.12;
    }
    emberSprites.forEach((sprite, i) => {
      sprite.material.opacity = 0.34 + Math.sin(now * 1.3 + i * 1.7) * 0.1;
    });

    renderer.render(scene, camera);
  }

  resize();
  window.addEventListener('resize', resize);

  return { render, rebuildAll, syncDirty, burst, scene, camera, renderer };
}
