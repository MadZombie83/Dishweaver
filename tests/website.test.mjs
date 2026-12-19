import test from 'node:test';
import assert from 'node:assert/strict';
import { isoDuration, plainText, structuredRecipeDraft, yieldText } from '../src/lib/website.ts';
import { parseRecipeUrl, isSitePlatform, sameRecipeUrl } from '../src/lib/platforms.ts';

const source = { url: 'https://www.allrecipes.com/recipe/123/best-chili/', platform: 'allrecipes.com' };

test('any public recipe site is accepted and labelled with its host', () => {
  const site = parseRecipeUrl('https://www.allrecipes.com/recipe/123/best-chili/');
  assert.equal(site.site, true);
  assert.equal(site.platform, 'allrecipes.com');
  assert.equal(parseRecipeUrl('https://smittenkitchen.com/2020/01/a-soup/').platform, 'smittenkitchen.com');
  assert.equal(isSitePlatform(site.platform), true);
  assert.equal(isSitePlatform('TikTok'), false);
  assert.equal(isSitePlatform('Text'), false);
});

test('social links keep the stricter video rules', () => {
  const social = parseRecipeUrl('https://www.tiktok.com/@cook/video/123456?utm_source=x');
  assert.equal(social.site, false);
  assert.equal(social.platform, 'TikTok');
  assert.equal(social.url, 'https://www.tiktok.com/@cook/video/123456');
  assert.throws(() => parseRecipeUrl('https://www.instagram.com/explore/'), /profile or page/);
});

test('the same page is recognised through www, a trailing slash and campaign tags', () => {
  assert.equal(sameRecipeUrl('https://www.allrecipes.com/recipe/1/', 'https://allrecipes.com/recipe/1'), true);
  assert.equal(sameRecipeUrl('https://www.allrecipes.com/recipe/1/?utm_source=news&fbclid=x', 'https://www.allrecipes.com/recipe/1/'), true);
  assert.equal(sameRecipeUrl('https://www.allrecipes.com/recipe/1/', 'https://www.allrecipes.com/recipe/2/'), false);
  assert.equal(sameRecipeUrl('https://allrecipes.com/recipe/1/', 'https://example.com/recipe/1/'), false);
  assert.equal(sameRecipeUrl('https://example.com/recipe?v=2', 'https://example.com/recipe?v=3'), false);
  assert.equal(sameRecipeUrl('', 'https://example.com/recipe'), false);
});

test('non-public and malformed addresses are refused', () => {
  assert.throws(() => parseRecipeUrl('http://allrecipes.com/recipe/1/'), /secure https/i);
  assert.throws(() => parseRecipeUrl('https://localhost/recipe'), /public recipe page/);
  assert.throws(() => parseRecipeUrl('https://127.0.0.1/recipe'), /public recipe page/);
  assert.throws(() => parseRecipeUrl('https://192.168.1.20/recipe'), /public recipe page/);
  assert.throws(() => parseRecipeUrl('https://printer.local/recipe'), /public recipe page/);
  assert.throws(() => parseRecipeUrl('https://user:pass@example.com/recipe'), /secure https/i);
  assert.throws(() => parseRecipeUrl('not a link'), /valid https link/);
  assert.throws(() => parseRecipeUrl(`https://example.com/${'a'.repeat(2000)}`), /2,000 characters/);
});

test('ISO 8601 durations become cooking times', () => {
  assert.equal(isoDuration('PT1H30M'), '1 hr 30 min');
  assert.equal(isoDuration('PT45M'), '45 min');
  assert.equal(isoDuration('PT2H'), '2 hr');
  assert.equal(isoDuration('P1DT2H'), '1 day 2 hr');
  assert.equal(isoDuration('PT20S'), '1 min');
  assert.equal(isoDuration('45 minutes'), '45 minutes');
  assert.equal(isoDuration(''), '');
  assert.equal(isoDuration(undefined), '');
  assert.equal(isoDuration('about an hour'), '');
});

test('servings are read from a string, number or list', () => {
  assert.equal(yieldText('4 servings'), '4 servings');
  assert.equal(yieldText(['8', '8 servings']), '8');
  assert.equal(yieldText(6), '6');
  assert.equal(yieldText(undefined), '');
});

test('a yield label the site wrote is not repeated in the form', () => {
  assert.equal(yieldText('Servings: 3 to 4'), '3 to 4');
  assert.equal(yieldText('Serves 4'), '4');
  assert.equal(yieldText('makes 12 cookies'), '12 cookies');
  assert.equal(yieldText('Yields: 2 loaves'), '2 loaves');
  assert.equal(yieldText('servings'), '');
  assert.equal(yieldText('6–8'), '6–8');
});

test('page markup is flattened to clean lines without tags', () => {
  assert.equal(plainText('<ol><li>Brown the beef.</li><li>Simmer &amp; serve.</li></ol>'), 'Brown the beef.\nSimmer & serve.');
  assert.equal(plainText('1&nbsp;cup   flour'), '1 cup flour');
  assert.equal(plainText('<p>1 lb<strong> beef</strong></p>'), '1 lb beef');
});

test('a schema.org Recipe becomes a complete draft', () => {
  const draft = structuredRecipeDraft({
    "@type": "Recipe",
    name: "Best Ever Chili",
    recipeYield: ["6 servings"],
    totalTime: "PT1H20M",
    author: { "@type": "Person", name: "Test Kitchen" },
    image: ["https://images.example.com/chili.jpg"],
    recipeIngredient: ["1 lb ground beef", "2 cans kidney beans"],
    recipeInstructions: [
      { "@type": "HowToStep", text: "Brown the beef." },
      { "@type": "HowToStep", text: "<p>Add beans and simmer.</p>" },
    ],
  }, source);
  assert.ok(draft);
  assert.equal(draft.title, 'Best Ever Chili');
  assert.deepEqual(draft.ingredients, ['1 lb ground beef', '2 cans kidney beans']);
  assert.deepEqual(draft.steps, ['Brown the beef.', 'Add beans and simmer.']);
  assert.equal(draft.servings, '6 servings');
  assert.equal(draft.time, '1 hr 20 min');
  assert.equal(draft.creator, 'Test Kitchen');
  assert.equal(draft.image, 'https://images.example.com/chili.jpg');
  assert.equal(draft.platform, 'allrecipes.com');
  assert.match(draft.warnings.join(' '), /structured recipe data/);
});

test('an image object or a list of image objects still yields one photo', () => {
  const one = structuredRecipeDraft({ "@type": "Recipe", name: "Chili", recipeIngredient: ["1 lb beef"], recipeInstructions: "Cook it.", image: { "@type": "ImageObject", url: "/photos/chili.jpg" } }, source);
  assert.equal(one.image, 'https://www.allrecipes.com/photos/chili.jpg');
  const many = structuredRecipeDraft({ "@type": "Recipe", name: "Chili", recipeIngredient: ["1 lb beef"], recipeInstructions: "Cook it.", image: [{ "@type": "ImageObject", url: "https://cdn.example.com/chili.jpg" }, "https://cdn.example.com/other.jpg"] }, source);
  assert.equal(many.image, 'https://cdn.example.com/chili.jpg');
  const none = structuredRecipeDraft({ "@type": "Recipe", name: "Chili", recipeIngredient: ["1 lb beef"], recipeInstructions: "Cook it.", image: ["javascript:alert(1)"] }, source);
  assert.equal(none.image, '');
});

test('sectioned instructions, a single HTML list and a string are all read', () => {
  const sectioned = structuredRecipeDraft({
    "@type": "Recipe", name: "Layered",
    recipeIngredient: ["1 egg"],
    recipeInstructions: [
      { "@type": "HowToSection", name: "Base", itemListElement: [{ "@type": "HowToStep", text: "Whisk the egg." }] },
      { "@type": "HowToStep", text: "Bake it." },
    ],
  }, source);
  assert.deepEqual(sectioned.steps, ['Whisk the egg.', 'Bake it.']);
  const listed = structuredRecipeDraft({ "@type": "Recipe", name: "Listed", recipeIngredient: "1 egg", recipeInstructions: "<ol><li>Whisk.</li><li>Bake.</li></ol>" }, source);
  assert.deepEqual(listed.steps, ['Whisk.', 'Bake.']);
  const stringy = structuredRecipeDraft({ "@type": "Recipe", name: "Strung", recipeIngredient: ["1 egg"], recipeInstructions: "Whisk.\nBake." }, source);
  assert.deepEqual(stringy.steps, ['Whisk.', 'Bake.']);
});

test('a node with neither ingredients nor steps is not a recipe', () => {
  assert.equal(structuredRecipeDraft({ "@type": "Recipe", name: "Empty" }, source), null);
  assert.equal(structuredRecipeDraft({ "@type": "Article", name: "Not a recipe" }, source), null);
  assert.equal(structuredRecipeDraft(null, source), null);
});

test('a heading names the dish when the structured data has no name', () => {
  const draft = structuredRecipeDraft({ "@type": "Recipe", recipeIngredient: ["1 lb beef"], recipeInstructions: "Cook it." }, source, 'Weeknight Chili');
  assert.equal(draft.title, 'Weeknight Chili');
});

test('a partial node keeps what it has and warns about the rest', () => {
  const draft = structuredRecipeDraft({ "@type": "Recipe", name: "Chili", recipeIngredient: ["1 lb beef"] }, source);
  assert.deepEqual(draft.ingredients, ['1 lb beef']);
  assert.deepEqual(draft.steps, []);
  assert.match(draft.warnings.join(' '), /No cooking steps were found/);
  assert.equal(draft.time, '');
});
