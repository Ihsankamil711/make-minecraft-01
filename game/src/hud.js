// The DOM heads-up display: Sunshard progress, clock, the gravity state (with the mirrored-strafe
// reminder), the hotbar, the aimed-block hints, and the title, pause and end cards. Reads the game
// state; never changes it.
import { BLOCKS, HOTBAR } from './config.js';
import { MODE } from './game.js';

const colorOf = (id) => `#${BLOCKS[id].colors[1].toString(16).padStart(6, '0')}`;

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function createHud() {
  const $ = (id) => document.getElementById(id);
  const el = {
    hud: $('hud'), title: $('title'), pause: $('pause'), end: $('end'),
    shards: $('shards'), shardTotal: $('shardTotal'), pips: $('pips'),
    time: $('time'), best: $('best'),
    gravityBadge: $('gravityBadge'), gravityWord: $('gravityWord'), gravityNote: $('gravityNote'),
    toast: $('toast'), hint: $('hint'), hotbar: $('hotbar'), flash: $('flash'),
    endEyebrow: $('endEyebrow'), endTitle: $('endTitle'), endText: $('endText'),
    endShards: $('endShards'), endTime: $('endTime'), endDug: $('endDug'), endFlips: $('endFlips'),
  };
  let pipCount = 0;
  const slots = HOTBAR.map((id, index) => {
    const slot = document.createElement('div');
    slot.className = 'slot';
    const swatch = document.createElement('div');
    swatch.className = 'swatch';
    swatch.style.background = colorOf(id);
    const key = document.createElement('span');
    key.className = 'key';
    key.textContent = String(index + 1);
    const count = document.createElement('span');
    count.className = 'count';
    slot.append(key, swatch, count);
    el.hotbar.append(slot);
    return { id, slot, count };
  });

  function setPips(total) {
    el.pips.replaceChildren();
    for (let i = 0; i < total; i += 1) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      el.pips.append(pip);
    }
    pipCount = total;
  }

  function show(node, visible) {
    node.classList.toggle('hidden', !visible);
  }

  function update(game) {
    const { run } = game;
    if (pipCount !== run.total) setPips(run.total);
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
    el.hint.innerHTML = inverted
      ? 'The <b>Hollow Sky</b>: every gold tile in the ceiling is a Sunshard. Break a violet mirror in the ceiling to fall home. A / D are mirrored up here.'
      : `Mine the gold Sunshards. Dig to the <b>Mirrorstrata</b> seam at the quarry's roots to fall upward. Avoid the Emberflow, and do not walk off the island.`;

    for (const entry of slots) {
      const count = run.carried[entry.id] ?? 0;
      entry.count.textContent = String(count);
      entry.slot.classList.toggle('selected', entry.id === HOTBAR[run.selected]);
      entry.slot.classList.toggle('empty', count <= 0);
    }

    if (run.flash.value > 0) {
      el.flash.style.background = run.flash.color;
      el.flash.style.opacity = String(Math.min(0.85, run.flash.value));
    } else {
      el.flash.style.opacity = '0';
    }

    show(el.title, run.mode === MODE.TITLE);
    show(el.pause, run.mode === MODE.PAUSED);
    const over = run.mode === MODE.WON || run.mode === MODE.LOST;
    show(el.end, over);
    show(el.hud, run.mode === MODE.PLAY || run.mode === MODE.PAUSED);

    if (over) {
      const won = run.mode === MODE.WON;
      el.endEyebrow.textContent = won ? 'All seven found' : 'Run over';
      el.endTitle.textContent = won ? 'The quarry is emptied' : (run.message || 'The quarry wins');
      el.endTitle.className = won ? 'win' : 'lose';
      el.endText.textContent = won
        ? 'Every Sunshard is yours, and both floors of the world have been turned over. The Hollow Sky will hang there, patient, for the next miner.'
        : 'The mirror seam is still down there. Mine it, fall upward, and remember that the ceiling is a floor when you get there.';
      el.endShards.textContent = `${run.shards} / ${run.total}`;
      el.endTime.textContent = formatTime(run.time);
      el.endDug.textContent = String(run.dug);
      el.endFlips.textContent = String(run.flips);
    }
  }

  return { update, formatTime };
}
