import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractCaption, findStructuredRecipe, structuredSteps, draftFromPostParts, slideRecipeTitle, draftsFromSlides, recipeTime } from '../src/lib/extract.ts';
import { facebookPostCaption } from '../src/lib/facebook.ts';
import { parseVideoUrl } from '../src/lib/platforms.ts';
import { recipeSchema, sampleCaption } from '../src/lib/recipe.ts';
import { publicTikTokCaption, publicTikTokSlides } from '../src/lib/tiktok.ts';
import { readFileSync } from 'node:fs';

const examples = JSON.parse(readFileSync(new URL('./fixtures/tiktok-examples.json',import.meta.url),'utf8'));
const slideshowOcr = JSON.parse(readFileSync(new URL('./fixtures/tiktok-slideshow-ocr.json',import.meta.url),'utf8'));
const photoOcr = JSON.parse(readFileSync(new URL('./fixtures/tiktok-photo-ocr.json',import.meta.url),'utf8'));

test('preserves explicit amounts, instructions, servings and time', () => {
  const value = extractCaption('Garlic pasta\nServes 2\nTotal time: 15 minutes\nIngredients\n200 g pasta\nSalt, to taste\nInstructions\n1. Boil the pasta.\n2. Drain and season.');
  assert.equal(value.title, 'Garlic pasta');
  assert.deepEqual(value.ingredients, ['200 g pasta', 'Salt, to taste']);
  assert.deepEqual(value.steps, ['Boil the pasta.', 'Drain and season.']);
  assert.equal(value.servings, '2'); assert.equal(value.time, '15 minutes');
});
test('missing information remains blank and cannot be saved as a complete recipe', () => {
  const value = extractCaption('Write EAT to get the recipe! #dinner');
  assert.deepEqual(value.ingredients, []); assert.deepEqual(value.steps, []);
  assert.equal(value.servings, ''); assert.equal(value.time, '');
  assert.equal(value.warnings.length, 2);
  assert.equal(recipeSchema.safeParse(value).success, false);
});
test('inline section labels, numbering, CRLF and notes are handled', () => {
  const value = extractCaption('Pancakes\r\nIngredients: 2 eggs\r\n100 g flour\r\nMethod: 1. Mix everything.\r\n2. Fry.\r\nNotes: follow me');
  assert.deepEqual(value.ingredients, ['2 eggs', '100 g flour']);
  assert.deepEqual(value.steps, ['Mix everything.', 'Fry.']);
});
test('nested structured Recipe metadata and HowToSection steps are supported', () => {
  const data = {'@graph':[{'@type':'VideoObject'},{'@type':['Recipe'],recipeIngredient:['1 egg']}]};
  assert.deepEqual(findStructuredRecipe(data)?.recipeIngredient,['1 egg']);
  assert.deepEqual(structuredSteps([{ '@type':'HowToSection',itemListElement:[{text:'Whisk the egg.'},{text:'Cook.'}]}]),['Whisk the egg.','Cook.']);
  assert.equal(findStructuredRecipe(null), null);
  assert.deepEqual(structuredSteps({ unexpected: true }), []);
});
test('supported links preserve video identity and remove tracking', () => {
  assert.equal(parseVideoUrl('https://www.instagram.com/reel/AbC123/?igsh=abc').url,'https://www.instagram.com/reel/AbC123/');
  assert.equal(parseVideoUrl('https://www.tiktok.com/@cook/video/123456?utm_source=x').platform,'TikTok');
  assert.equal(parseVideoUrl('https://www.facebook.com/watch/?v=123&ref=share').url,'https://www.facebook.com/watch/?v=123');
  assert.equal(parseVideoUrl('https://www.facebook.com/share/r/ABC/').platform,'Facebook');
  assert.equal(parseVideoUrl('https://fb.watch/ABC/').platform,'Facebook');
  assert.equal(parseVideoUrl('https://www.facebook.com/reel/1391181503208596').platform,'Facebook');
  assert.equal(parseVideoUrl('https://www.tiktok.com/t/ZPL8dQwVg/').platform,'TikTok');
  assert.equal(parseVideoUrl('https://www.tiktok.com/t/ZTyxLe2d4/').platform,'TikTok');
  assert.equal(parseVideoUrl('https://www.tiktok.com/@cozy_coup/photo/7688501992087473439?image_index=4&_t=tracking').url,'https://www.tiktok.com/@cozy_coup/photo/7688501992087473439');
});
test('a Facebook reel crawler page yields its caption, page credit and ingredients', () => {
  // As fetched from the real share link https://www.facebook.com/share/r/1KbsDZKRiP/ on December 2, 2026.
  const caption = 'Creamy Crab and Cucumber Salad\nIngredients\n- 1 lb (450 g) cooked crab meat or imitation crab, shredded\n- 2 medium cucumbers, thinly sliced\n- \u00bc cup red onion, finely chopped\n- \u00bd cup mayonnaise\n- \u00bc cup sour cream';
  const pageTitle = `94K views \u00b7 1.3K reactions | ${caption} | Southern Seafood Kitchen`;
  const truncated = `${caption.slice(0, 80)}...`;
  const value = facebookPostCaption([truncated, pageTitle, `${caption} | Southern Seafood Kitchen`]);
  assert.equal(value.caption, caption);
  assert.equal(value.creator, 'Southern Seafood Kitchen');
  assert.equal(facebookPostCaption(['Just a caption']).caption, 'Just a caption');
  assert.equal(facebookPostCaption([]).caption, '');
  const draft = extractCaption(value.caption, { sourceUrl: 'https://www.facebook.com/share/r/1KbsDZKRiP/', platform: 'Facebook', creator: value.creator });
  assert.equal(draft.title, 'Creamy Crab and Cucumber Salad');
  assert.deepEqual(draft.ingredients, ['1 lb (450 g) cooked crab meat or imitation crab, shredded', '2 medium cucumbers, thinly sliced', '\u00bc cup red onion, finely chopped', '\u00bd cup mayonnaise', '\u00bc cup sour cream']);
  assert.deepEqual(draft.steps, []);
  assert.match(draft.warnings.join(' '), /No cooking steps/);
});

test('unsafe hosts, credentials, ports, profiles and schemes are rejected', () => {
  for (const link of ['http://www.facebook.com/reel/123/','https://facebook.com.evil.test/reel/123/','https://127.0.0.1/reel/123/','https://www.facebook.com:8080/reel/123/','https://user:password@www.facebook.com/reel/123/','https://www.instagram.com/cook/','file:///etc/passwd','https://www.youtube.com/shorts/abc']) assert.throws(()=>parseVideoUrl(link),link);
});
test('the bundled example validates and extraction strips null bytes and bounds input', () => {
  assert.equal(recipeSchema.safeParse(extractCaption(sampleCaption)).success, true);
  const value = extractCaption('Test\u0000\n' + 'a'.repeat(25000));
  assert.equal(value.sourceText.includes('\u0000'), false);
  assert.equal(value.sourceText.length, 24000);
  assert.ok(value.title.length <= 180);
});
test('schema rejects oversized fields, empty lines and missing cooking steps', () => {
  const value = extractCaption(sampleCaption);
  for (const invalid of [{...value,title:'x'.repeat(181)},{...value,ingredients:[' ']},{...value,ingredients:Array(81).fill('1 egg')},{...value,steps:[]},{...value,steps:['x'.repeat(2501)]}]) assert.equal(recipeSchema.safeParse(invalid).success,false);
});

test('TikTok page data reads only the requested public item and preserves creator credit', () => {
  const item = {id:'7690383268289481997',desc:'Ingredients: 1 egg\nInstructions: Cook the egg.',author:{uniqueId:'ashleymarkletreats'}};
  const data = item => ({__DEFAULT_SCOPE__:{'webapp.video-detail':{itemInfo:{itemStruct:item}}}});
  const source = 'https://www.tiktok.com/@ashleymarkletreats/video/7690383268289481997';
  assert.deepEqual(publicTikTokCaption(data(item),source),{text:item.desc,creator:'ashleymarkletreats'});
  for (const invalid of [{...item,id:'7688501992087473439'},{...item,privateItem:true},{...item,isProhibited:true},{...item,forFriend:true},{...item,takeDown:true},{...item,desc:{}},{...item,id:'bad'}]) assert.equal(publicTikTokCaption(data(invalid),source),null);
  assert.equal(publicTikTokCaption({},source),null);
  assert.equal(publicTikTokCaption(null,source),null);
});

test('TikTok photo post data lists only its own public slide images on media hosts', () => {
  const source = 'https://www.tiktok.com/@macro_cravings/photo/7678427812369304862';
  const item = {id:'7678427812369304862',desc:'Dinner ideas',author:{uniqueId:'macro_cravings'},imagePost:{images:[
    {imageURL:{urlList:['https://p19-common-sign.tiktokcdn-us.com/tos-useast8-i-photomode-tx2/slide-1~tplv-photomode-image.jpeg?x=1']}},
    {imageURL:{urlList:['https://evil.test/slide.jpg','https://p16-common-sign.tiktokcdn-us.com/tos-useast8-i-photomode-tx2/slide-2~tplv-photomode-image.jpeg?x=2']}},
    {imageURL:{urlList:['http://p16-common-sign.tiktokcdn-us.com/insecure.jpg']}},
  ]}};
  const data = value => ({__DEFAULT_SCOPE__:{'webapp.reflow.video.detail':{itemInfo:{itemStruct:value}}}});
  assert.deepEqual(publicTikTokSlides(data(item),source),[
    'https://p19-common-sign.tiktokcdn-us.com/tos-useast8-i-photomode-tx2/slide-1~tplv-photomode-image.jpeg?x=1',
    'https://p16-common-sign.tiktokcdn-us.com/tos-useast8-i-photomode-tx2/slide-2~tplv-photomode-image.jpeg?x=2',
  ]);
  assert.deepEqual(publicTikTokSlides(data({...item,id:'7688501992087473439'}),source),[]);
  assert.deepEqual(publicTikTokSlides(data({...item,privateItem:true}),source),[]);
  assert.deepEqual(publicTikTokSlides(data({...item,takeDown:true}),source),[]);
  assert.deepEqual(publicTikTokSlides(data({...item,imagePost:{images:[]}}),source),[]);
  assert.deepEqual(publicTikTokSlides(data(item),'https://www.tiktok.com/@macro_cravings/video/7678427812369304862'),[]);
  assert.equal(publicTikTokSlides(data({...item,imagePost:{images:Array.from({length:25},(_,index)=>({imageURL:{urlList:[`https://p16-common-sign.tiktokcdn-us.com/a-${index}.jpeg`]}}))}}),source).length,20);
  assert.deepEqual(publicTikTokSlides({},source),[]);
  assert.deepEqual(publicTikTokSlides(null,source),[]);
});

test('a Procedure heading splits printed recipe cards like an Instructions heading', () => {
  const value = extractCaption('MUSHROOM SWISS PATTY MELT\nServings: 4\nIngredients\n1 lb ground beef\n4 slices Swiss cheese\nSalt to taste\nProcedure\n1. Season ground beef and shape into patties.\n2. Cook the patties until browned.\n3. Serve hot.');
  assert.equal(value.title,'MUSHROOM SWISS PATTY MELT');
  assert.deepEqual(value.ingredients,['1 lb ground beef','4 slices Swiss cheese','Salt to taste']);
  assert.deepEqual(value.steps,['Season ground beef and shape into patties.','Cook the patties until browned.','Serve hot.']);
  const untitled = extractCaption('Ingredients\n1 egg\nProcedure\nPeel the egg.');
  assert.equal(untitled.title,'Untitled recipe');
  assert.deepEqual(untitled.ingredients,['1 egg']);
  assert.deepEqual(untitled.steps,['Peel the egg.']);
  const [card] = draftsFromSlides('',[{index:1,text:'MUSHROOM SWISS PATTY MELT\nProcedure\n1. Peel the mushrooms.'}],{sourceUrl:'https://www.tiktok.com/@macro_cravings/photo/7678427812369304862',platform:'TikTok'});
  assert.equal(card.title,'MUSHROOM SWISS PATTY MELT');
  assert.deepEqual(card.steps,['Peel the mushrooms.']);
});

test('a photo slideshow with title-only slides gives one draft per recipe card', () => {
  const metadata = {sourceUrl:'https://www.tiktok.com/@macro_cravings/photo/7678427812369304862',platform:'TikTok',creator:'macro_cravings'};
  const slides = [
    {index:1,text:"Dinner ideas HE'LL want on REPEAT"},
    {index:2,text:'MUSHROOM SWISS PATTY MELT'},
    {index:3,text:'MUSHROOM SWISS PATTY MELT\nIngredients\n1 lb ground beef\n4 slices Swiss cheese\nSalt to taste\nInstructions\nSeason ground beef and shape into patties.\nCook the patties until browned.\nServe hot.'},
    {index:4,text:'Cheesy Beef & Rotini Bake'},
    {index:5,text:'Cheesy Beef & Rotini Bake\nIngredients\n1 lb ground beef\n12 oz rotini pasta\nSalt & black pepper to taste\nInstructions\nCook rotini until al dente.\nTop with mozzarella and bake for 15-20 minutes.'},
    {index:6,text:'Bacon Fried Potatoes & Onions'},
    {index:7,text:'Bacon Fried Potatoes & Onions\nIngredients\n6 slices bacon, chopped\n2 tbsp olive oil\nSalt to taste\nInstructions\nCook bacon until crispy.\nAdd potatoes and cook until golden.'},
  ];
  const drafts = draftsFromSlides('Looking for a recipe ideas to cook at home?',slides,metadata,true);
  assert.deepEqual(drafts.map(draft=>draft.title),['MUSHROOM SWISS PATTY MELT','Cheesy Beef & Rotini Bake','Bacon Fried Potatoes & Onions']);
  for (const draft of drafts) {
    assert.ok(draft.ingredients.length >= 3); assert.ok(draft.steps.length >= 2);
    assert.equal(recipeSchema.safeParse(draft).success,true); assert.equal(draft.creator,'macro_cravings');
  }
});

test('single-paragraph TikTok captions split cooking sentences without guessing ingredients or amounts', () => {
  const caption = 'These cinnamon sugar tortilla chips are a treat. Ingredients: 3 burrito size flour tortillas cooking oil cinnamon sugar cream cheese frosting Instructions: Slice each side of tortillas to create a square shape, then slice into strips and half the strips. Place strips in air fryer basket and toss with oil, then toss with cinnamon sugar. Air fry at 375\u00b0 for 6-8 minutes, tossing and adding a little more cinnamon sugar halfway. Allow to cool slightly, then microwave 2-3 tbs of frosting for 5-10 seconds and serve with cinnamon sugar tortilla strips for dipping. Enjoy! #tortilla #dessert';
  const value = extractCaption(caption);
  assert.deepEqual(value.ingredients,['3 burrito size flour tortillas cooking oil cinnamon sugar cream cheese frosting']);
  assert.equal(value.steps.length,4);
  assert.match(value.steps[2],/375\u00b0 for 6-8 minutes/);
  assert.match(value.steps[3],/2-3 tbs/);
  assert.equal(value.steps.join(' ').includes('#dessert'),false);
  assert.equal(value.steps.join(' ').includes('Enjoy!'),false);
  assert.equal(value.time,'Air fry: 6-8 minutes; Microwave: 5-10 seconds'); assert.equal(value.servings,'');
  assert.match(value.warnings.join(' '),/groups ingredients/);
  assert.equal(value.sourceText,caption);
});

test('a caption that closes with its method keeps the last ingredient whole and finds the step', () => {
  // The real public caption on tiktok.com/@pinchofyum/video/7376701613404146987, as fetched.
  const caption = 'JUST TWO HUGE CHOCOLATE COOKIES! They\u2019re extra fudgy, extra gooey, extra huge, and just\u2026 so extra. Two Huge Chocolate Cookies - 3 tablespoons partially melted butter - 5 1/2 tablespoons packed brown sugar - 1 egg yolk - 1/4 teaspoon vanilla - 2 1/2 tablespoons cocoa powder (15 grams) - 4 tablespoons flour (37 grams) - 1/4 teaspoon baking soda - 1/8 teaspoon salt - 1/4 cup choc chips Roll in sugar, bake at 350 for 10 minutes and rest for another 10 minutes. \u2764\ufe0f For full written recipe, google \u201cpinch of yum two huge chocolate cookies\u201d #chocolate #chocolatecookies #latenighttreat #treat ';
  const value = extractCaption(caption);
  assert.deepEqual(value.ingredients, ['3 tablespoons partially melted butter', '5 1/2 tablespoons packed brown sugar', '1 egg yolk', '1/4 teaspoon vanilla', '2 1/2 tablespoons cocoa powder (15 grams)', '4 tablespoons flour (37 grams)', '1/4 teaspoon baking soda', '1/8 teaspoon salt', '1/4 cup choc chips']);
  assert.deepEqual(value.steps, ['Roll in sugar, bake at 350 for 10 minutes and rest for another 10 minutes.']);
  assert.equal(value.time, 'Bake: 10 minutes');
  assert.deepEqual(value.warnings, []);
  assert.equal(value.sourceText, caption.trim());
});

test('an amount and a preparation stay whole when the next words are not an instruction', () => {
  const value = extractCaption('Soup\nIngredients\n1 cup warm water\n2 tbsp chopped nuts\n1 tsp salt and pepper\nInstructions\nSimmer for 10 minutes.');
  assert.deepEqual(value.ingredients, ['1 cup warm water', '2 tbsp chopped nuts', '1 tsp salt and pepper']);
  assert.deepEqual(value.steps, ['Simmer for 10 minutes.']);
});

for (const example of examples) test(`provided TikTok example: ${example.kind} ${example.url}`, () => {
  const value = extractCaption(example.caption,{sourceUrl:example.canonical,platform:'TikTok'});
  assert.equal(parseVideoUrl(example.url).platform,'TikTok');
  assert.equal(value.ingredients.length,example.ingredients);
  assert.equal(value.steps.length,example.steps);
  assert.equal(value.sourceText,example.caption);
  if (example.title) assert.equal(value.title,example.title);
  if (example.groupedIngredients) assert.match(value.warnings.join(' '),/groups ingredients/);
  if (example.kind==='caption' && example.title) {
    assert.equal(value.ingredients[2],'1-pound ground beef');
    assert.equal(value.ingredients[5],'1 (10.5 ounce) can French onion soup');
    assert.match(value.ingredients[11],/^1\u00bd cups/);
    assert.match(value.steps[11],/^Once your noodles/);
    assert.equal(value.time,'Steps: 10 minutes; a minute; 15 minutes'); assert.equal(value.servings,'');
  }
});

test('decimal quantities, ranges and ingredient hyphens are never removed as list numbering', () => {
  const value = extractCaption('Bread - 1.5 cups flour - 2 - 3 tbsp olive oil - 1-pound dough Start by mixing the dough. Let it rest for 1.5 hours. Bake for 20-25 minutes.');
  assert.deepEqual(value.ingredients,['1.5 cups flour','2 - 3 tbsp olive oil','1-pound dough']);
  assert.equal(value.steps.length,3);
  assert.match(value.steps[1],/1.5 hours/);
});

test('method text without a heading transitions out of ingredients and keeps narrative instructions', () => {
  const value = extractCaption('Eggs\nIngredients\n1 egg\n1 tbsp butter\nStart by melting the butter. Once melted, add the egg. Top with pepper.');
  assert.deepEqual(value.ingredients,['1 egg','1 tbsp butter']);
  assert.deepEqual(value.steps,['Start by melting the butter.','Once melted, add the egg.','Top with pepper.']);
});

test('pierogi import combines the title slide with the caption and both heat-setting times', () => {
  const example = examples.find(value => value.kind === 'player-caption');
  const value = draftFromPostParts(example.caption, 'Crockpot Pierogi Casserole', {sourceUrl:example.canonical,platform:'TikTok',creator:'cnatiff2011'});
  assert.equal(value.title, 'Crockpot Pierogi Casserole');
  assert.equal(value.ingredients.length,11); assert.equal(value.steps.length,8);
  assert.equal(value.time,'LOW: 4\u20135 hours or HIGH: 2\u20133 hours');
  assert.match(value.steps[6],/LOW for 4\u20135 hours or HIGH for 2\u20133 hours/);
  assert.match(value.sourceText,/Crockpot Pierogi Casserole/); assert.match(value.sourceText,/2 packages/);
  assert.equal(value.sourceUrl, example.canonical); assert.equal(value.creator,'cnatiff2011');
  assert.equal(recipeSchema.safeParse(value).success,true);
});

test('heat-setting times preserve setting order, ranges, decimals and duration-before-setting wording', () => {
  for (const [instruction,expected] of [
    ['Cook on HIGH for 2-3 hrs or LOW for 4-5 hrs.', 'HIGH: 2-3 hrs or LOW: 4-5 hrs'],
    ['Cook for 4 - 5 hours on low or 2 - 3 hours on high.', 'LOW: 4 - 5 hours or HIGH: 2 - 3 hours'],
    ['Cook on low for 4.5 hours or high for 2.5 hours.', 'LOW: 4.5 hours or HIGH: 2.5 hours'],
  ]) assert.equal(extractCaption(`Stew\nIngredients\n1 cup beans\nInstructions\n${instruction}`).time,expected);
});

test('explicit total time takes priority; component durations are not added or mislabeled as totals', () => {
  const text = 'Bread\nIngredients\n1 cup flour\nInstructions\nRest for 1 hour. Bake for 20-25 minutes.';
  assert.equal(extractCaption(text).time,'Steps: 1 hour; 20-25 minutes');
  assert.equal(extractCaption('Total time: 1 hour 30 minutes\n'+text).time,'1 hour 30 minutes');
  assert.equal(extractCaption('Cook time: 20-25 minutes\n'+text).time,'Cook: 20-25 minutes');
  assert.equal(extractCaption('Total time: 1.5 hours\n'+text).time,'1.5 hours');
});

test('flipping the food and cooking it again adds both stretches, including phone OCR l for 1', () => {
  const card = 'Honey Oat Pancakes\nIngredients\n1 1/2 cups flour\n2 eggs\nInstructions\nPour 1/4 cup batter for each pancake. Cook for 2 minutes, until bubbles form. Flip and cook for 1 minute more, until golden brown. Serve warm with extra honey.';
  assert.equal(extractCaption(card).time, 'Cook: 3 minutes');
  // Steps from the phone camera's OCR of the printed card: ML Kit read "1 minute" as "l minute".
  assert.equal(recipeTime('', ['Pour l/4 cup batter for each pancake.', 'Cook for 2 minutes,', 'until bubbles form.', 'Flip and cook for l minute more, until golden brown.', 'Serve warm with extra honey.']), 'Cook: 3 minutes');
  assert.equal(recipeTime('', ['Cook for 3 minutes.', 'Flip and cook for 2 minutes.']), 'Cook: 5 minutes');
  assert.equal(recipeTime('', ['Cook for 2-3 minutes.', 'Flip and cook for 1-2 minutes more.']), 'Cook: 3-5 minutes');
  assert.equal(recipeTime('', ['Roast for 1 hour.', 'Turn and roast for 30 minutes more.']), 'Roast: 1 hour 30 minutes');
  assert.equal(recipeTime('', ['Cook the pancakes for 2 minutes.', 'Flip and cook the other side for 1 minute.']), 'Cook: 3 minutes');
  assert.equal(recipeTime('', ['Cook for 2 minutes.', 'Cook it for 1 minute more.']), 'Cook: 3 minutes');
  // A named new food or batch does not continue the cook, even with "more".
  assert.equal(recipeTime('', ['Cook the bacon for 5 minutes.', 'Turn off the heat and cook the eggs for 2 minutes more.']), 'Cook: 5 minutes; Cook: 2 minutes');
  assert.equal(recipeTime('', ['Cook for 2 minutes.', 'Cook the next batch for 3 minutes more.']), 'Cook: 2 minutes; Cook: 3 minutes');
  // Different cooking verbs, and durations outside a cook, are left alone as before.
  assert.equal(recipeTime('', ['Cook for 2 minutes.', 'Bake for 1 minute more.']), 'Cook: 2 minutes; Bake: 1 minute');
  assert.equal(recipeTime('', ['Cook for 2 minutes.', 'Flip and cook for 1 minute more.', 'Rest for 5 minutes.']), 'Steps: 2 minutes; 1 minute; 5 minutes');
  // The OCR text from the photographed card gives the same result end to end.
  const ocr = 'HONEY OAT PANCAKES\nServes 4 | Prep 10 minutes | Cook 15 minutes\nINGREDIENTS\n1 1/2 cups all-purpose flour\n2 eggs\nINSTRUCTIONS\n1. Whisk the flour and eggs in a\nlarge bowl.\n2. Pour l/4 cup batter for each pancake. Cook for 2 minutes,\nuntil bubbles form.\n3. Flip and cook for l minute more, until golden brown.\n4. Serve warm with extra honey.';
  assert.equal(extractCaption(ocr).time, 'Cook: 3 minutes');
});

test('slide title selection rejects interface text and ingredient lines and joins split title lines', () => {
  assert.equal(slideRecipeTitle('T\ncnatiff2011\nCrockpot\nPierogi Casserole\nIngredients\n2 packages pierogies'),'Crockpot Pierogi Casserole');
  assert.equal(slideRecipeTitle('Ingredients\n2 cups shredded chicken\nMix chicken with broth.'),'');
  assert.equal(slideRecipeTitle('Like this chicken post\nShare\n23.5K\n@chef\nCook pasta for 2 minutes'),'');
});

test('caption ingredient and instruction lists stay intact when the slide contains only a title', () => {
  const caption = 'Ingredients\n1 egg\nInstructions\nCook for 2 minutes.';
  const value = draftFromPostParts(caption,'Breakfast egg casserole\nIngredients\n2 potatoes');
  assert.equal(value.title,'Breakfast egg casserole');
  assert.deepEqual(value.ingredients,['1 egg']); assert.deepEqual(value.steps,['Cook for 2 minutes.']);
  assert.equal(value.time,'Cook: 2 minutes');
  assert.equal(draftFromPostParts(caption,'').title,'Untitled recipe');
});

test('slideshow import skips a title-only cover and produces independent recipe drafts in slide order', () => {
  const metadata = {sourceUrl:'https://www.tiktok.com/@cozy_coup/photo/7688501992087473439',platform:'TikTok',creator:'cozy_coup'};
  const slides = [
    {index:1,text:'Cozy Fall Casseroles'},
    {index:3,text:'Tater Tot Casserole\nIngredients\n1 lb ground beef\nInstructions\nBrown the beef. Bake for 35-40 minutes.'},
    {index:2,text:'Doritos Chicken Casserole\nIngredients\n3 cups cooked chicken\n1 cup sour cream\nInstructions\nMix the filling. Bake for 20-25 minutes.'},
  ];
  const drafts = draftsFromSlides('Some yummy casserole dishes for fall. #fall',slides,metadata);
  assert.deepEqual(drafts.map(draft=>draft.title),['Doritos Chicken Casserole','Tater Tot Casserole']);
  assert.deepEqual(drafts[0].ingredients,['3 cups cooked chicken','1 cup sour cream']);
  assert.deepEqual(drafts[1].ingredients,['1 lb ground beef']);
  assert.equal(drafts[0].time,'Bake: 20-25 minutes'); assert.equal(drafts[1].time,'Bake: 35-40 minutes');
  assert.match(drafts[0].sourceText,/Slide 2/); assert.match(drafts[1].sourceText,/Slide 3/);
  for (const draft of drafts) { assert.equal(recipeSchema.safeParse(draft).success,true); assert.equal(draft.creator,'cozy_coup'); assert.equal(draft.sourceUrl,metadata.sourceUrl); }
});
test('slideshow failure leaves incomplete recipes editable and marks partial scans without inventing fields', () => {
  const drafts = draftsFromSlides('Fall dishes',[{index:1,text:'Fall casseroles'},{index:2,text:'Chicken casserole\nIngredients\n3 cups chicken'},{index:4,text:'Potato casserole\nInstructions\nBake for 20 minutes.'}],{},false);
  assert.equal(drafts.length,2); assert.deepEqual(drafts[0].steps,[]); assert.deepEqual(drafts[1].ingredients,[]);
  for (const draft of drafts) { assert.match(draft.warnings.join(' '),/not the complete slideshow/); assert.equal(recipeSchema.safeParse(draft).success,false); }
  assert.equal(draftsFromSlides('A teaser',[{index:1,text:'Fall favorites'}])[0].ingredients.length,0);
});
test('single photo captions still combine with their title and retain explicit cooking times', () => {
  const example = examples.find(value=>value.kind==='player-caption');
  const drafts = draftsFromSlides(example.caption,[{index:1,text:'Crockpot Pierogi Casserole'}]);
  assert.equal(drafts.length,1); assert.equal(drafts[0].title,'Crockpot Pierogi Casserole'); assert.equal(drafts[0].ingredients.length,11);
  assert.equal(drafts[0].time,'LOW: 4\u20135 hours or HIGH: 2\u20133 hours');
});
test('captured phone OCR of the reported photo post produces exactly three recipe drafts', () => {
  // Actual ML Kit slide output from the connected phone; this is not an accuracy certification.
  const metadata={sourceUrl:'https://www.tiktok.com/@macro_cravings/photo/7678427812369304862',platform:'TikTok',creator:'macro_cravings'};
  assert.equal(photoOcr.slidesComplete,true);
  const cover = extractCaption(photoOcr.slides[3].text);
  assert.deepEqual(cover.ingredients, []); assert.deepEqual(cover.steps, []);
  const drafts=draftsFromSlides(photoOcr.text,photoOcr.slides,metadata,true);
  assert.deepEqual(drafts.map(draft=>draft.title),['MUSHROOM SWISS PATTY MELT','Cheesy Beef & Rotini Bake','Bacon Fried Potatoes & Onions']);
  assert.deepEqual(drafts.map(draft=>draft.sourceText.match(/^Slide (\d+)/m)?.[1]),['3','5','7']);
  for(const draft of drafts) {
    assert.ok(draft.ingredients.length>0); assert.ok(draft.steps.length>0);
    assert.equal(recipeSchema.safeParse(draft).success,true);
    assert.equal(draft.creator,'macro_cravings'); assert.equal(draft.sourceUrl,metadata.sourceUrl);
  }
  // A cover line that starts with a cooking phrase also needs real recipe evidence.
  assert.deepEqual(extractCaption('Cheesy Beef & Rotini\nBake until golden.').steps, ['Bake until golden.']);
  const mixed=draftsFromSlides(photoOcr.text,[photoOcr.slides[2],{index:4,text:'Cheesy Beef & Rotini\nBake until golden.'},photoOcr.slides[4]],metadata,true);
  assert.deepEqual(mixed.map(draft=>draft.title),['MUSHROOM SWISS PATTY MELT','Cheesy Beef & Rotini Bake']);
});

test('captured Android public-player OCR produces five separate drafts, not a cover recipe', () => {
  // Actual emulator output, including recognition errors; this is not an accuracy certification.
  const metadata={sourceUrl:'https://www.tiktok.com/@cozy_coup/photo/7688501992087473439',platform:'TikTok',creator:'cozy_coup'};
  assert.equal(slideshowOcr.slidesComplete,true);assert.equal(slideshowOcr.totalSlides,6);
  const drafts=draftsFromSlides(slideshowOcr.text,slideshowOcr.slides,metadata,true);
  assert.equal(drafts.length,5);
  for(let index=0;index<drafts.length;index++) {
    const draft=drafts[index];
    assert.equal(recipeSchema.safeParse(draft).success,true);assert.equal(draft.sourceUrl,metadata.sourceUrl);
    assert.match(draft.sourceText,new RegExp(`Slide ${index+2}\\n`));assert.ok(draft.time);
    assert.match(draft.warnings.join(' '),/Titles and amounts can be missing or misread/);
  }
  assert.match(drafts[0].ingredients.join(' '),/Doritos/);assert.equal(drafts[0].ingredients.some(value=>/meatballs/i.test(value)),false);
  assert.match(drafts[4].ingredients.join(' '),/meatballs/);assert.equal(drafts[4].time,'Bake: 25-30 minutes');
});

test('heading-less video caption frames become steps and outro lines are left out', () => {
  for (const line of ['cut the dough into six pieces', 'then begin pinching the edges of the pancake', 'roll out dough into an oval shaped pancake', 'make a series of small cuts on the pancake', 'brush egg on the top of each bread dough then bake for about 18-20 minutes at 350F']) {
    const value = extractCaption(line);
    assert.deepEqual(value.ingredients, []);
    assert.deepEqual(value.steps, [line]);
  }
  for (const name of ['Baked Bread with Nutella', 'Cool Ranch Dip']) {
    const title = extractCaption(name);
    assert.equal(title.title, name);
    assert.deepEqual(title.steps, []);
  }
  assert.deepEqual(extractCaption('This recipe is wonderful. I recommend it to everyone').steps, []);
  assert.deepEqual(extractCaption('Hope you enjoy it Thank you for watching').steps, []);
});

test('ingredient lines with preparation words stay whole and are not split into steps', () => {
  const beef = extractCaption('Beef stew\nIngredients\n1 lb beef, cut into cubes\n2 tbsp oil\nInstructions\nCook the beef.');
  assert.deepEqual(beef.ingredients, ['1 lb beef, cut into cubes', '2 tbsp oil']);
  assert.deepEqual(beef.steps, ['Cook the beef.']);
  const beans = extractCaption('Green bean salad\nIngredients\nCut green beans, drained\n1 cup milk\nInstructions\nMix well.');
  assert.deepEqual(beans.ingredients, ['Cut green beans, drained', '1 cup milk']);
  assert.deepEqual(beans.steps, ['Mix well.']);
});
