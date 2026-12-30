/*
 * Uses the built page the way a visitor does, in a real browser, with the live site's headers.
 * Set BROWSER_CHANNEL to "chrome" to use Chrome instead of Edge.
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

/** One accepting state named "q" with a loop on 1. */
const shared = '#m=AdQ_EFVudGl0bGVkIG1hY2hpbmUAAAABAnEBAAEAAAExnAQB6AI';
const SIZES = [[320, 640], [390, 844], [768, 1024], [844, 390], [1440, 900]];

const server = await preview({ preview: { port: 4396 } });
const address = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4396/';
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });

/** Opens the page in a fresh browser profile, runs the check, and fails on any page error. */
async function check(name, visit, { storage = {}, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', ...options });
  await context.addInitScript((saved) => {
    for (const [key, value] of Object.entries(saved)) if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, storage);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(address);
  await page.locator('.state').first().waitFor();
  await visit(page);
  assert.deepEqual(errors, [], name);
  await context.close();
  console.log(`ok  ${name}`);
}

const states = (page, count) => page.waitForFunction((n) => document.querySelectorAll('.state').length === n, count);

async function openSheet(page, title) {
  await page.click('#sheetsMenu summary');
  await page.click(`#sheetList button:has-text("${title}")`);
}

async function run(page, word) {
  await page.fill('#word', word);
  await page.evaluate(() => { document.querySelector('#speed').value = '4'; });
  await page.click('#play');
  await page.waitForFunction(() => /^(Accepted|Rejected)/.test(document.querySelector('#status').textContent));
  return (await page.textContent('#status')).split('.', 1)[0];
}

async function middle(page, selector, index) {
  const box = await page.locator(selector).nth(index).boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
}

try {
  await check('draw with the mouse, run, undo everything', async (page) => {
    await openSheet(page, 'Blank sheet');
    await states(page, 0);
    for (const [i, x] of [300, 700].entries()) {
      await page.mouse.dblclick(x, 400);
      await states(page, i + 1);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(450); // Longer than a double click.
    }
    const [from, to] = [await middle(page, '.state .wash', 0), await middle(page, '.state .wash', 1)];
    await page.keyboard.down('Shift');
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await page.keyboard.type('a');
    await page.keyboard.press('Enter');
    await page.mouse.dblclick(...to);
    assert.equal(await run(page, 'a'), 'Accepted');
    assert.equal(await run(page, 'aa'), 'Rejected');
    await page.keyboard.press('Escape');
    while (await page.isEnabled('#undo')) await page.click('#undo');
    await states(page, 3);
    const last = await page.locator('.state').last().boundingBox();
    assert.ok(last.x + last.width < 1124, 'the old sheet is back in sight');
  });

  await check('undo by keyboard right after a double click', async (page) => {
    await page.mouse.dblclick(500, 700);
    await states(page, 4);
    await page.keyboard.press('Control+z');
    await states(page, 3);
  });

  await check('two tabs never replace each other\'s machine unasked', async (page) => {
    const other = await page.context().newPage();
    await other.goto(address);
    await states(other, 3);
    await page.mouse.dblclick(300, 700);
    await states(page, 4);

    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('lamp-table')).machine.states.length);
    await openSheet(other, 'Turnstile');
    await other.locator('#shared').waitFor();
    assert.match(await other.textContent('#shared'), /Another tab/);
    assert.equal(await saved(), 4, 'the first tab is still what is saved');

    const [note, toast] = [await other.locator('#shared').boundingBox(), await other.locator('#toast').boundingBox()];
    assert.ok(toast.y + toast.height <= note.y, 'the message is not on the buttons');

    await other.click('#keepShared');
    assert.equal(await saved(), 2);
    await other.click('#undo');
    await states(other, 4);
    await other.click('#redo');
    await states(other, 2);

    await page.keyboard.press('Escape');
    await page.mouse.dblclick(700, 700);
    await page.locator('#shared').waitFor();
    await page.click('#backToMine');
    await states(page, 2);
    assert.equal(await page.isVisible('#shared'), false);
    await page.close();
    await other.reload();
    await states(other, 2);
    assert.equal(await other.isVisible('#shared'), false);
  });

  await check('a drawing from the 2022 site', async (page) => {
    assert.match(await page.textContent('#toast'), /brought over/);
    await states(page, 1);
    assert.equal(await page.locator('.edge').count(), 1);
  }, {
    storage: {
      fsm: JSON.stringify({
        nodes: [{ x: 200, y: 200, text: 'S_0', isAcceptState: true }],
        links: [{ type: 'SelfLink', node: 0, text: '0', anchorAngle: 0 }],
      }),
    },
  });

  for (const [width, height] of SIZES) {
    await check(`${width} × ${height}`, async (page) => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 0, 'nothing is wider than the window');
      assert.equal(await run(page, '01'), 'Accepted');
      // The stamp stays clear of the note that a machine from a link carries.
      await page.evaluate((hash) => { location.hash = hash; }, shared);
      await page.locator('#shared').waitFor();
      await run(page, '1');
      const [stamp, note] = [await page.locator('#stamp .print').boundingBox(), await page.locator('#shared').boundingBox()];
      assert.ok(stamp.y + stamp.height <= note.y + 2, 'the stamp is not under the note');
    }, { viewport: { width, height }, hasTouch: width < 1000 });
  }
} finally {
  await browser.close();
  await server.close();
}
