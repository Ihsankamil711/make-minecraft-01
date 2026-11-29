// The DOM heads-up display: Sunshard progress, the clock, the gravity badge with its mirrored-strafe
// reminder, the hotbar, the aimed-block hints and the title, pause and end cards. It reads the run
// state and writes the page; it never changes the game.
import { BLOCKS, HOTBAR } from './config.js';
import { MODE } from './game.js';
import { tileDataURL } from './textures.js';

const sideColor = (id) => `#${BLOCKS[id].colors[1].toString(16).padStart(6, '0')}`;

export function formatTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  return `${String(minutes).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

const HINTS = {
  inverted: 'The <b>Hollow Sky</b>: every gold tile in the ceiling is a Sunshard. Break a violet mirror in the ceiling to fall home. A / D are mirrored up here.',
  normal: 'Mine the gold Sunshards. Dig to the <b>Mirrorstrata</b> seam at the quarry\'s roots to fall upward. Avoid the Emberflow, and do not walk off the island.',
};

const END_COPY = {
  won: 'Every Sunshard is yours, and both floors of the world have been turned over. The Hollow Sky will hang there, patient, for the next miner.',
  lost: 'The mirror seam is still down there. Mine it, fall upward, and remember that the ceiling is a floor when you get there.',
};

/** The page nodes one run needs, looked up once so no update ever queries the document. */
const NODES = [
  'hud', 'title', 'pause', 'end', 'shards', 'shardTotal', 'pips', 'time', 'best',
  'gravityBadge', 'gravityWord', 'gravityNote', 'toast', 'hint', 'hotbar', 'flash',
  'endEyebrow', 'endTitle', 'endText', 'endShards', 'endTime', 'endDug', 'endFlips',
];

export function createHud() {
  const el = {};
  for (const id of NODES) el[id] = document.getElementById(id);

  let pipTotal = 0;

  /** The five hotbar slots, built once: key hint, painted side-texture swatch and a live count. */
  const slots = HOTBAR.map((id, index) => {
    const slot = document.createElement('div');
    slot.className = 'slot';
    const key = document.createElement('span');
    key.className = 'key';
    key.textContent = String(index + 1);
    const swatch = document.createElement('div');
    swatch.className = 'swatch';
    swatch.style.background = sideColor(id);
    swatch.style.backgroundImage = `url("${tileDataURL(id, 1)}")`;
    swatch.title = BLOCKS[id].name;
    const count = document.createElement('span');
    count.className = 'count';
    slot.append(key, swatch, count);
    el.hotbar.append(slot);
    return { id, slot, count };
  });

  function setVisible(node, visible) {
    node.classList.toggle('hidden', !visible);
  }

  function buildPips(total) {
    const pips = [];
    for (let i = 0; i < total; i += 1) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      pips.push(pip);
    }
    el.pips.replaceChildren(...pips);
    pipTotal = total;
  }

  function updateSlotBar(run) {
    for (const entry of slots) {
      const count = run.carried[entry.id] ?? 0;
      entry.count.textContent = String(count);
      entry.slot.classList.toggle('selected', entry.id === HOTBAR[run.selected]);
      entry.slot.classList.toggle('empty', count <= 0);
    }
  }

  function updateEndCard(run, won) {
    el.endEyebrow.textContent = won ? 'All seven found' : 'Run over';
    el.endTitle.textContent = won ? 'The quarry is emptied' : (run.message || 'The quarry wins');
    el.endTitle.className = won ? 'win' : 'lose';
    el.endText.textContent = won ? END_COPY.won : END_COPY.lost;
    el.endShards.textContent = `${run.shards} / ${run.total}`;
    el.endTime.textContent = formatTime(run.time);
    el.endDug.textContent = String(run.dug);
    el.endFlips.textContent = String(run.flips);
  }

  function updateFlash(run) {
    if (run.flash.value > 0) {
      el.flash.style.background = run.flash.color;
      el.flash.style.opacity = String(Math.min(0.85, run.flash.value));
    } else {
      el.flash.style.opacity = '0';
    }
  }

  function update(game) {
    const { run } = game;
    if (pipTotal !== run.total) buildPips(run.total);

    el.shards.textContent = String(run.shards);
    el.shardTotal.textContent = String(run.total);
    [...el.pips.children].forEach((pip, i) => pip.classList.toggle('filled', i < run.shards));
    el.time.textContent = formatTime(run.time);
    el.best.textContent = run.best > 0 ? `BEST ${formatTime(run.best)}` : 'BEST --:--';

    const inverted = run.gravity === 1;
    el.gravityBadge.classList.toggle('inverted', inverted);
    el.gravityWord.textContent = inverted ? 'GRAVITY UP' : 'GRAVITY DOWN';
    el.gravityNote.textContent = inverted ? 'A / D mirrored · Space pushes down' : 'A / D normal';

    el.toast.textContent = run.message;
    el.toast.classList.toggle('show', Boolean(run.message));
    el.hint.innerHTML = inverted ? HINTS.inverted : HINTS.normal;

    updateSlotBar(run);
    updateFlash(run);

    setVisible(el.title, run.mode === MODE.TITLE);
    setVisible(el.pause, run.mode === MODE.PAUSED);
    const finished = run.mode === MODE.WON || run.mode === MODE.LOST;
    setVisible(el.end, finished);
    setVisible(el.hud, run.mode === MODE.PLAY || run.mode === MODE.PAUSED);

    if (finished) updateEndCard(run, run.mode === MODE.WON);
  }

  return { update, formatTime };
}
