import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.REELCIPE_TEST_ORIGIN;
if (!origin) throw new Error('Run npm run test:categories (the runner starts a local server).');
const browser = await chromium.launch({ channel: process.env.REELCIPE_TEST_BROWSER || 'chrome', headless: true });
// Focus and save moves can take a while on a loaded machine.
const WAIT = 8000;
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 850 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByText('Opening your cookbook...').waitFor({ state: 'hidden' });

  // One saved recipe with no category, so it must start in Miscellaneous.
  const sample = { id: '66666666-7777-4888-8999-000000000000', title: 'Category soup', ingredients: ['2 onions'], steps: ['Simmer 20 minutes.'], servings: '2', time: '20 min', sourceUrl: '', platform: 'Text', creator: '', image: '', sourceText: '', notes: '', createdAt: 1, updatedAt: 2 };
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

  const filter = page.getByLabel('Filter recipes by category', { exact: true });
  assert.equal(await filter.count(), 1, 'the library has a category filter');
  assert.deepEqual(await filter.locator('option').allTextContents(), ['All categories', 'Miscellaneous'], 'the filter starts with only All categories and Miscellaneous');
  await filter.selectOption({ label: 'Miscellaneous' });
  assert.equal(await page.locator('.recipe-card').count(), 1, 'a recipe with no category lists under Miscellaneous');
  await filter.selectOption({ label: 'All categories' });

  // A new category: the name is cleaned, it is chosen in the filter, and focus
  // comes back to the button that opened the dialog.
  const newCategory = page.getByRole('button', { name: 'New category', exact: true });
  await newCategory.focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Category name', { exact: true }).fill('  Slow   cooker ');
  await page.getByRole('button', { name: 'Add category', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'New category', null, { timeout: WAIT });
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), 'New category', 'the new-category dialog returns focus to its button');
  assert.equal(await filter.inputValue(), 'Slow cooker', 'the cleaned name is chosen in the filter');
  assert.equal(await page.getByRole('heading', { name: 'No recipes found', exact: true }).count(), 1, 'the empty new category hides the uncategorised recipe');

  // Move the recipe into the category from its own page.
  await filter.selectOption({ label: 'All categories' });
  await page.getByRole('button', { name: `Open ${sample.title}`, exact: true }).click();
  await page.getByRole('dialog').waitFor();
  await page.getByLabel('Recipe category', { exact: true }).selectOption({ label: 'Slow cooker' });
  await page.waitForFunction(() => document.querySelector('.category-tag')?.textContent === 'Slow cooker', null, { timeout: WAIT });
  assert.equal(await page.locator('.category-tag').first().textContent(), 'Slow cooker', 'the moved recipe shows its category on the card');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });

  await filter.selectOption({ label: 'Slow cooker' });
  assert.equal(await page.locator('.recipe-card').count(), 1, 'the category filter finds the moved recipe');
  assert.equal(await page.locator('.recipe-card h3').textContent(), sample.title, 'the moved recipe is the one shown');
  await filter.selectOption({ label: 'Miscellaneous' });
  assert.equal(await page.locator('.recipe-card').count(), 0, 'a moved recipe leaves Miscellaneous');

  // Both the category list and the recipe's category must come back after a reload.
  await page.reload();
  await page.getByRole('heading', { name: sample.title, exact: true }).waitFor();
  const reloaded = page.getByLabel('Filter recipes by category', { exact: true });
  assert.deepEqual(await reloaded.locator('option').allTextContents(), ['All categories', 'Miscellaneous', 'Slow cooker'], 'the category list survives a reload');
  await reloaded.selectOption({ label: 'Slow cooker' });
  assert.equal(await page.locator('.recipe-card').count(), 1, 'the recipe stays in its category after a reload');
  assert.equal(await page.locator('.category-tag').first().textContent(), 'Slow cooker', 'the recipe keeps its category after a reload');

  // A new recipe gets its category in the review form, and Miscellaneous is the default.
  await page.getByRole('button', { name: 'New category', exact: true }).click();
  await page.getByLabel('Category name', { exact: true }).fill('Weeknight');
  await page.getByRole('button', { name: 'Add category', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(await reloaded.inputValue(), 'Weeknight', 'the second new category is chosen in the filter');
  await page.getByRole('button', { name: 'Add recipe text', exact: true }).click();
  await page.getByLabel('Recipe text', { exact: true }).fill('Egg casserole\nIngredients\n1 egg\nInstructions\nCook for 2 minutes.');
  await page.getByRole('button', { name: 'Create recipe draft', exact: true }).click();
  await page.getByRole('heading', { name: 'Review your recipe', exact: true }).waitFor();
  const reviewCategory = page.getByLabel('Category', { exact: true });
  assert.equal(await reviewCategory.inputValue(), 'Miscellaneous', 'the review form starts at Miscellaneous');
  await reviewCategory.selectOption({ label: 'Weeknight' });
  await page.getByRole('button', { name: 'Save recipe', exact: true }).click();
  await page.getByRole('heading', { name: 'Egg casserole', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.recipe-card').count(), 1, 'the saved recipe shows under the chosen category');
  assert.equal(await page.locator('.category-tag').first().textContent(), 'Weeknight', 'the saved recipe shows its review-form category');
  await page.reload();
  await page.getByRole('heading', { name: 'Egg casserole', exact: true }).waitFor();
  const savedFilter = page.getByLabel('Filter recipes by category', { exact: true });
  await savedFilter.selectOption({ label: 'Weeknight' });
  assert.equal(await page.locator('.recipe-card').count(), 1, 'the review-form category survives a reload');
  assert.equal(await page.locator('.category-tag').first().textContent(), 'Weeknight', 'the saved recipe keeps its review-form category');

  assert.deepEqual(errors, []);
  console.log('PASS: a recipe with no category lists under Miscellaneous; New category trims the name, is chosen in the filter, hides uncategorised recipes and returns focus to its button; a recipe moved from its page shows its category on the card, is found by the category filter and leaves Miscellaneous; the category list and the recipe category both survive a reload; the review form starts at Miscellaneous and saves a new recipe into the chosen category, which survives a reload.');
} finally { await browser.close(); }
