// Needs Playwright with a Chromium build (not a project dependency): npx tsx sim/board-demo.mts
import { mkdirSync } from 'node:fs';
import { once } from 'node:events';
import { chromium } from 'playwright';
import WebSocket from 'ws';
import { fakeLlm } from '../src/llm/fake.ts';
import { makeApp } from '../src/server.ts';

const port = 8931, base = `http://127.0.0.1:${port}`;
const { server } = makeApp({ llm: fakeLlm(), publicUrl: base, log: () => {}, dataDir: '/tmp/dam-demo',
  browser: { accountSid: 'AC' + 'a'.repeat(32), apiKeySid: 'SK' + 'b'.repeat(32), apiKeySecret: 'x', appSid: 'AP' + 'c'.repeat(32) } });
server.listen(port); await once(server, 'listening');
const shots = new URL('../shots', import.meta.url).pathname; // gitignored
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
for (const vp of [{ width: 1280, height: 1100, name: 'desktop' }, { width: 390, height: 1400, name: 'phone' }]) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
  await page.goto(base + '/');
  await page.waitForSelector('#suspects li');
  if (vp.name === 'desktop') await page.screenshot({ path: `${shots}/home.png`, fullPage: true });
  const id = await page.evaluate(async () => { const j = await (await fetch('/api/token', { method: 'POST' })).json(); (window as any).listen(j.board); (window as any).inCall?.(true); return j.board; });
  const ws = new WebSocket(base.replace('http', 'ws') + '/relay');
  await once(ws, 'open');
  const say = async (m: object) => { ws.send(JSON.stringify(m)); await new Promise((r) => setTimeout(r, 120)); };
  await say({ type: 'setup', callSid: 'CAdemo', from: 'client:' + id, customParameters: { caseId: 'sabotaged-sponge', board: id } });
  await say({ type: 'prompt', voicePrompt: 'Put me through to Gerald', last: true });
  await say({ type: 'prompt', voicePrompt: 'What do you think happened to the cake?', last: true });
  await say({ type: 'prompt', voicePrompt: 'Thanks, bye', last: true });
  await say({ type: 'prompt', voicePrompt: 'Priya please', last: true });
  await say({ type: 'prompt', voicePrompt: 'Did you see anyone near the tent?', last: true });
  await page.screenshot({ path: `${shots}/board-${vp.name}.png`, fullPage: true });
  await say({ type: 'dtmf', digit: '9' });
  await say({ type: 'prompt', voicePrompt: 'Gerald. He said salt and Priya saw him with a bag.', last: true });
  await new Promise((r) => setTimeout(r, 400));
  await page.screenshot({ path: `${shots}/verdict-${vp.name}.png`, fullPage: true });
  ws.close();
  if (vp.name === 'desktop') {
    await new Promise((r) => setTimeout(r, 300));
    await page.goto(base + '/r/' + id); await page.waitForTimeout(400);
    await page.screenshot({ path: `${shots}/report.png`, fullPage: true });
    await page.goto(base + '/how'); await page.waitForTimeout(400);
    await page.screenshot({ path: `${shots}/how.png`, fullPage: true });
  }
}
await browser.close(); server.close();
console.log('done');
