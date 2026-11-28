// Capture FALLUP's screenshot scenes with headless Chrome over the DevTools protocol. This is a
// development tool, not part of the entry: it opens each ?shot= URL, waits for window.__shotReady,
// prints any page error, and saves the real frame as a JPEG at 1280x720.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:8123/';
const outDir = process.argv[3] ?? 'screenshots';
const PORT = 9333;
const shots = [
  { name: '1-title.jpg', query: '?shot=start&seed=20261128' },
  { name: '2-quarry.jpg', query: '?shot=play&seed=20261128' },
  { name: '3-hollow-sky.jpg', query: '?shot=sky&seed=20261128' },
  { name: '4-emberflow.jpg', query: '?shot=lost&seed=20261128' },
];

const profile = '/tmp/fallup-chrome-profile';
rmSync(profile, { recursive: true, force: true });
const chrome = spawn('/usr/bin/google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars',
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--window-size=1280,720', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore'] });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function pageTarget() {
  for (let i = 0; i < 120; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((target) => target.type === 'page');
      if (page) return page;
    } catch {
      // Chrome is still starting.
    }
    await sleep(100);
  }
  throw new Error('Chrome never opened a page target');
}

class Cdp {
  constructor(url) {
    this.next = 1;
    this.pending = new Map();
    this.ws = new WebSocket(url);
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      }
    });
  }

  open() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
  }

  send(method, params = {}) {
    const id = this.next;
    this.next += 1;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

async function evaluate(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}

try {
  const target = await pageTarget();
  const cdp = new Cdp(target.webSocketDebuggerUrl);
  await cdp.open();
  const problems = [];
  cdp.ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails;
      problems.push(`exception: ${details.exception?.description ?? details.text}`);
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      problems.push(`console: ${message.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ')}`);
    }
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      problems.push(`log: ${message.params.entry.text} (${message.params.entry.url ?? 'no url'}:${message.params.entry.lineNumber ?? '?'})`);
    }
  });
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  mkdirSync(outDir, { recursive: true });

  for (const shot of shots) {
    await cdp.send('Page.navigate', { url: `${base}${shot.query}` });
    let ready = false;
    for (let i = 0; i < 160; i += 1) {
      await sleep(100);
      try {
        if (await evaluate(cdp, 'window.__shotReady === true')) {
          ready = true;
          break;
        }
      } catch {
        // Navigation in flight.
      }
    }
    if (!ready) {
      console.log(`PAGE PROBLEMS before ${shot.name}:\n${problems.join('\n')}`);
      try {
        console.log('DOM:', await evaluate(cdp, 'document.body.innerText.slice(0, 400)'));
        console.log('READY?', await evaluate(cdp, '`${window.__shotReady} ${typeof window.__shotReady}`'));
      } catch {
        // The page may not be inspectable.
      }
      throw new Error(`${shot.name}: window.__shotReady never became true`);
    }
    await sleep(250);
    const frame = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88, fromSurface: true });
    const bytes = Buffer.from(frame.data, 'base64');
    writeFileSync(join(outDir, shot.name), bytes);
    console.log(`${shot.name} ${(bytes.length / 1024).toFixed(1)} KiB`);
  }
  if (problems.length > 0) console.log('PAGE PROBLEMS:\n' + problems.join('\n'));
  cdp.ws.close();
} finally {
  chrome.kill('SIGTERM');
}
