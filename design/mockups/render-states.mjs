import { chromium } from 'playwright';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = '/Users/tugcetekincan/Projects/privatecycle/design/mockups';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(dir, 'states.html')).href);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(400);
const boards = await page.locator('.sb-board').evaluateAll(els => els.map(e => e.id));
for (const id of boards) {
  const num = id.replace('board-','');
  await page.locator('#' + id).screenshot({ path: path.join(dir, (num === '16' ? '16-dialogs.png' : num + '-states.png')) });
  console.log('shot', id);
}
await browser.close();
