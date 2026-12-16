import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = (f) => path.join(dir, f);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(dir, 'index.html')).href);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);

await page.locator('#brand').screenshot({ path: out('01-brand-system.png') });
await page.locator('#board').screenshot({ path: out('00-board.png') });
await page.locator('#dark-board').screenshot({ path: out('10-dark-board.png') });

await page.evaluate(() => {
  document.getElementById('board').style.display = 'none';
  document.getElementById('brand').style.display = 'none';
  document.getElementById('dark-board').style.display = 'none';
  document.getElementById('screens').style.display = 'block';
  document.documentElement.style.background = '#F5EFE4';
  document.body.style.background = 'transparent';
});
const map = {
  's-onboarding': '02-onboarding.png',
  's-calendar': '03-calendar.png',
  's-overview': '04-overview.png',
  's-insights': '05-insights.png',
  's-sheet': '06-day-sheet.png',
  's-settings': '07-settings.png',
  's-private': '08-private-locked.png',
  's-calendar-dark': '09-calendar-dark.png',
};
for (const [id, file] of Object.entries(map)) {
  await page.locator('#' + id).screenshot({ path: out(file) });
}

// dark full-resolution renders
const darkMap = {
  's-onboarding': 'dark-01-onboarding.png',
  's-calendar': 'dark-02-calendar.png',
  's-overview': 'dark-03-overview.png',
  's-insights': 'dark-04-insights.png',
  's-sheet': 'dark-05-day-sheet.png',
  's-settings': 'dark-06-settings.png',
  's-private': 'dark-07-private-locked.png',
};
await page.evaluate((ids) => {
  const screens = document.getElementById('screens');
  for (const id of ids) {
    const src = document.getElementById(id);
    const clone = src.cloneNode(true);
    clone.removeAttribute('id');
    clone.classList.add('dark');
    if (id === 's-sheet') clone.classList.add('dark-sheet');
    clone.id = 'd-' + id;
    screens.appendChild(clone);
    src.style.display = 'none';
  }
  // hide leftover clone screens from earlier (none have ids besides sources and clones)
  screens.querySelectorAll('.screen:not([id^="d-"])').forEach(el => el.style.display = 'none');
}, Object.keys(darkMap));
for (const [id, file] of Object.entries(darkMap)) {
  await page.locator('#d-' + id).screenshot({ path: out(file) });
}

await browser.close();
console.log('rendered');
