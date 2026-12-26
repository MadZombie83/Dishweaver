import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.REELCIPE_TEST_ORIGIN;
if (!origin) throw new Error('Run npm run test:accessibility (the runner starts a local server).');
const browser = await chromium.launch({ channel: process.env.REELCIPE_TEST_BROWSER || 'chrome', headless: true });
// Focus moves once the browser settles. A loaded machine can take a while.
const FOCUS_TIMEOUT = 8000;
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 850 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByText('Opening your cookbook...').waitFor({ state: 'hidden' });

  // One saved recipe gives the library a real card to inspect.
  const sample = { id: '11111111-2222-4333-8444-555555555555', title: 'Family soup', ingredients: ['2 onions'], steps: ['Simmer 20 minutes.'], servings: '2', time: '20 min', sourceUrl: '', platform: 'Text', creator: '', image: '', sourceText: '', notes: '', createdAt: 1, updatedAt: 2 };
  await page.evaluate(async recipe => {
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('reelcipe-local-cookbook');
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('recipes', 'readwrite');
        tx.objectStore('recipes').put(recipe);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
  }, sample);
  await page.reload();
  await page.getByRole('heading', { name: sample.title, exact: true }).waitFor();

  // The skip link is the first tab stop, hidden until focused, and it lands on main.
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'skip-link', 'first tab stop is the skip link');
  const skipBox = await page.locator('.skip-link').boundingBox();
  assert.ok(skipBox && skipBox.y >= 0, 'focused skip link is on screen');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'main', 'Enter moves focus to the main landmark');
  assert.ok(await page.locator('main#main').count(), 'main landmark has id="main"');

  // A card carries its heading and gets its name from a separate button, not from a heading inside a button.
  assert.equal(await page.evaluate(() => document.querySelectorAll('button h1, button h2, button h3').length), 0, 'no heading inside a button');
  assert.equal(await page.locator('article.recipe-card h3').count(), 1, 'the card is an article with its own heading');
  const openButton = page.getByRole('button', { name: `Open ${sample.title}`, exact: true });
  assert.equal(await openButton.count(), 1, 'the card button is named for its recipe');
  await openButton.focus();
  const ring = await page.evaluate(() => { const style = getComputedStyle(document.querySelector('.recipe-card-open')); return { width: style.outlineWidth, style: style.outlineStyle }; });
  assert.deepEqual(ring, { width: '3px', style: 'solid' }, 'the card button shows a visible focus ring');
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').waitFor();
  assert.equal(await page.getByRole('dialog').getByRole('heading', { name: sample.title, exact: true }).count(), 1, 'the card button opens its recipe');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.waitForFunction(title => document.activeElement?.getAttribute('aria-label') === `Open ${title}`, sample.title, { timeout: FOCUS_TIMEOUT });
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), `Open ${sample.title}`, 'closing the recipe returns focus to its card button');

  // The shopping list is opened from the header basket and must hand focus back.
  const basket = page.getByRole('button', { name: 'Shopping list', exact: true });
  await basket.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').waitFor();
  // Wait for the opening animation before testing Escape on the new dialog.
  await page.getByRole('dialog').evaluate(dialog => Promise.all(dialog.getAnimations().map(animation => animation.finished)));
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Shopping list', null, { timeout: FOCUS_TIMEOUT });
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Shopping list', 'closing the shopping list returns focus to the basket button');

  // The library filter tabs have a name of their own.
  assert.equal(await page.getByRole('tablist', { name: 'Filter recipes by source', exact: true }).count(), 1, 'the filter tab list is named');

  // No tap target drops under the 24 px minimum WCAG 2.2 allows. Links inline in
  // a sentence are exempt, and the skip link is off screen until it has focus.
  // Position is not filtered, so controls below the fold are measured too.
  const undersized = await page.evaluate(() => {
    const small = [];
    for (const element of document.querySelectorAll('button, [role="tab"], a[href]')) {
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.display === 'inline' || style.visibility === 'hidden') continue;
      if (element.classList.contains('skip-link') && document.activeElement !== element) continue;
      const box = element.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      if (box.height < 24 || box.width < 24) small.push({ label: (element.getAttribute('aria-label') || element.textContent || '').trim().slice(0, 40), width: Math.round(box.width), height: Math.round(box.height) });
    }
    return small;
  });
  assert.deepEqual(undersized, [], 'every visible control is at least 24 by 24 pixels');

  // One dialog replaces another: saving a draft opens the recipe dialog as the
  // review dialog closes, and Edit recipe swaps them back. Focus must stay inside
  // a dialog and never touch the page body, even for a single frame.
  // A frame sampler misses the one-frame gap, so watch the DOM instead: any
  // mutation while a dialog is open that leaves focus on the body or outside the
  // dialog is a failure. The first dialog is exempt because focus moves in after
  // it mounts.
  const recordFocusBreaks = () => page.evaluate(() => {
    window.__focusBreaks = [];
    window.__focusObserver?.disconnect();
    cancelAnimationFrame(window.__focusFrame);
    const openDialogs = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';
    const outside = element => !element || element === document.body || !element.closest('[role="dialog"],[role="alertdialog"]');
    // Painted frames: focus must never stay on the body while a dialog is open.
    // One sample can land before a queued focus move runs, and that move still
    // happens before the frame is painted. So a break must be outside on two
    // painted frames in a row. A real break lasts until something moves focus,
    // so it is still caught, and a loaded machine no longer reports a race.
    let outsideFrames = 0;
    const sample = () => {
      const active = document.activeElement;
      if (!document.querySelector(openDialogs) || !outside(active)) outsideFrames = 0;
      else if (++outsideFrames === 2) window.__focusBreaks.push({ when: 'frames', tag: active?.tagName || null });
      window.__focusFrame = requestAnimationFrame(sample);
    };
    window.__focusFrame = requestAnimationFrame(sample);
    // Focus lost during a DOM change counts only if it lasts past the next task;
    // a restore in the same task never reaches the screen.
    let hadDialog = false;
    const check = () => {
      const dialogOpen = Boolean(document.querySelector(openDialogs));
      const active = document.activeElement;
      if (dialogOpen && hadDialog && outside(active)) {
        setTimeout(() => {
          const later = document.activeElement;
          // Still outside while a dialog is still open: this one reached the screen.
          if (document.querySelector(openDialogs) && outside(later)) window.__focusBreaks.push({ when: 'pending', tag: later?.tagName || null });
        }, 0);
      }
      hadDialog = dialogOpen;
    };
    window.__focusObserver = new MutationObserver(check);
    window.__focusObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-state'] });
  });
  const focusBreaks = () => page.evaluate(() => { window.__focusObserver?.disconnect(); cancelAnimationFrame(window.__focusFrame); return window.__focusBreaks; });
  const focusInDialog = () => page.evaluate(() => Boolean(document.activeElement?.closest?.('[role="dialog"]')));
  const settled = () => page.waitForFunction(() => document.getAnimations().every(animation => animation.playState !== 'running'), null, { timeout: FOCUS_TIMEOUT }).then(() => page.waitForTimeout(150));

  await page.getByRole('button', { name: 'Add recipe text', exact: true }).click();
  await page.getByLabel('Recipe text', { exact: true }).fill('Focus soup\nIngredients\n1 onion\nInstructions\nSimmer for 10 minutes.');
  await page.getByRole('button', { name: 'Create recipe draft', exact: true }).click();
  await page.getByRole('button', { name: 'Save recipe', exact: true }).waitFor();
  await recordFocusBreaks();
  await page.getByRole('button', { name: 'Save recipe', exact: true }).click();
  await page.getByRole('dialog').getByRole('heading', { name: 'Focus soup', exact: true }).waitFor();
  await settled();
  assert.equal(await focusInDialog(), true, 'saving keeps focus in the recipe dialog it opens');
  assert.deepEqual(await focusBreaks(), [], 'saving never leaves focus on the page body or behind the dialog');

  // Reopen the saved recipe from its card, so the card is the control behind
  // both dialogs.
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Open Focus soup', exact: true }).click();
  await page.getByRole('dialog').getByRole('heading', { name: 'Focus soup', exact: true }).waitFor();

  await recordFocusBreaks();
  await page.getByRole('button', { name: 'Edit recipe', exact: true }).click();
  await page.getByRole('dialog').getByRole('heading', { name: 'Edit recipe', exact: true }).waitFor();
  await settled();
  assert.equal(await focusInDialog(), true, 'Edit recipe keeps focus in the review dialog');
  assert.deepEqual(await focusBreaks(), [], 'Edit recipe never leaves focus on the page body or behind the dialog');

  // Cancel closes the review whose Edit button is gone; focus goes back to the card.
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Open Focus soup', null, { timeout: FOCUS_TIMEOUT });
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Open Focus soup', 'Cancel after Edit returns focus to the recipe card that opened it');

  // Delete confirmation: Keep recipe hands focus back to the trash button in the
  // recipe dialog behind it; Delete recipe closes both dialogs and parks focus on
  // the main landmark. Neither may leave focus on the page body.
  const trash = () => page.getByRole('dialog').getByRole('button', { name: 'Delete recipe', exact: true });
  const waitForAlertFocus = () => page.waitForFunction(() => Boolean(document.activeElement?.closest?.('[role="alertdialog"]')), null, { timeout: FOCUS_TIMEOUT });
  await page.getByRole('button', { name: 'Open Focus soup', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  await trash().click();
  await page.getByRole('alertdialog').waitFor();
  await waitForAlertFocus();
  assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest?.('[role="alertdialog"]'))), true, 'the delete confirmation takes focus');
  await recordFocusBreaks();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Keep recipe', exact: true }).click();
  await page.getByRole('alertdialog').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Delete recipe', null, { timeout: FOCUS_TIMEOUT });
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Delete recipe', 'Keep recipe returns focus to the delete button');
  assert.equal(await page.getByRole('dialog').count(), 1, 'the recipe dialog stays open after Keep recipe');
  assert.deepEqual(await focusBreaks(), [], 'Keep recipe never leaves focus on the page body');

  await trash().click();
  await page.getByRole('alertdialog').waitFor();
  await waitForAlertFocus();
  await recordFocusBreaks();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete recipe', exact: true }).click();
  await page.getByRole('alertdialog').waitFor({ state: 'hidden' });
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.id === 'main', null, { timeout: FOCUS_TIMEOUT });
  assert.equal(await page.getByRole('button', { name: 'Open Focus soup', exact: true }).count(), 0, 'the deleted recipe leaves the cookbook');
  assert.deepEqual(await focusBreaks(), [], 'deleting never leaves focus on the page body while a dialog is open');

  // Help & About: focus enters the dialog, stays trapped, both tabs answer the
  // arrow keys, and closing puts focus back on the control that opened it.
  const focusInsideDialog = () => page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return Boolean(dialog && dialog.contains(document.activeElement));
  });
  const helpButton = page.getByRole('button', { name: 'Help and about', exact: true });
  await helpButton.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').waitFor();
  assert.equal(await focusInsideDialog(), true, 'focus moves into the Help dialog');
  for (let press = 1; press <= 15; press++) {
    await page.keyboard.press('Tab');
    assert.equal(await focusInsideDialog(), true, `Tab ${press} keeps focus inside the Help dialog`);
  }
  const helpTab = page.getByRole('dialog').getByRole('tab', { name: 'Help', exact: true });
  const aboutTab = page.getByRole('dialog').getByRole('tab', { name: 'About', exact: true });
  await helpTab.focus();
  const selectedTab = () => page.evaluate(() => document.querySelector('[role="dialog"] [role="tab"][aria-selected="true"]')?.textContent?.trim());
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('[role="dialog"] [role="tab"][aria-selected="true"]')?.textContent?.trim() === 'About', null, { timeout: FOCUS_TIMEOUT });
  assert.equal(await selectedTab(), 'About', 'ArrowRight reaches the About tab');
  await page.getByRole('dialog').getByText('Find it anywhere. Cook it at home.', { exact: true }).waitFor();
  assert.equal(await focusInsideDialog(), true, 'focus stays in the dialog after switching tabs');
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => document.querySelector('[role="dialog"] [role="tab"][aria-selected="true"]')?.textContent?.trim() === 'Help', null, { timeout: FOCUS_TIMEOUT });
  assert.equal(await selectedTab(), 'Help', 'ArrowLeft returns to the Help tab');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Help and about', null, { timeout: FOCUS_TIMEOUT });
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Help and about', 'closing returns focus to the help button');

  // The footer link opens the same dialog; focus must come back to it, not to the header.
  const footerHelp = page.getByRole('button', { name: 'Help & about', exact: true });
  await footerHelp.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Help & about', null, { timeout: FOCUS_TIMEOUT });
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), 'Help & about', 'closing returns focus to the footer link that opened it');

  assert.deepEqual(errors, []);
  console.log('PASS: skip link is the first tab stop and focuses the main landmark; recipe cards name themselves through a button with no heading inside it; the card button shows a focus ring and opens the recipe; the filter tab list is named; every visible control is at least 24 by 24 pixels; the recipe and shopping dialogs return focus to the control that opened them; saving a recipe and Edit recipe never leave focus on the page body while one dialog replaces another, and Cancel after Edit returns focus to the recipe card; the delete confirmation takes focus, Keep recipe returns it to the delete button, and Delete recipe parks it on the main landmark without a body focus; Help & About traps focus, reaches both tabs by arrow key, and returns focus to the header button or footer link that opened it.');
} finally { await browser.close(); }
