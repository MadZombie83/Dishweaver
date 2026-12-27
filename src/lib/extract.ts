import type { Draft, SlideText } from "./recipe";
import { missingIngredientsWarning, missingStepsWarning, groupedIngredientsWarning, ingredientAmountsWarning, isGroupedIngredient } from "./recipe-warnings.ts";

const quantity = /^(?:\d+(?:[.,/]\d+)?(?:\s+\d+\/\d+)?[\u00bc\u00bd\u00be\u2153\u2154\u215b]?|[\u00bc\u00bd\u00be\u2153\u2154\u215b])(?:\s*[-\u2013]\s*\d+(?:[.,/]\d+)?)?\s*-?\s*(?:\([^)]{1,80}\)\s*)?(?:g\b|kg\b|ml\b|l\b|oz\b|cups?\b|tbsp\b|tsp\b|pounds?\b|lb\b|tablespoons?\b|teaspoons?\b|cloves?\b|[a-z])/i;
// Verbs that start a step even inside an explicit Ingredients list.
const verbs = "cook|boil|heat|add|stir|mix|combine|whisk|bake|roast|fry|saute|saut\u00e9|chop|dice|slice|toss|pour|blend|season|serve|drain|warm|place|preheat|let|cover|simmer|marinate|fold|spread|melt|garnish|transfer|reserve|spray|dot|allow|air fry";
// Preparation verbs that also read as step starts in a heading-less frame.
const preparationVerbs = "shape|divide|scoop|drop|press|sprinkle|drizzle|arrange|microwave|grill|steam|knead";
// Caption verbs that are trusted only outside an explicit Ingredients list, so lines such as
// "Cut green beans, drained" and "1 lb beef, cut into cubes" stay in an Ingredients list.
const captionVerbs = "cut|put|make|roll|brush|start|begin|braid|twist|grate|peel|mash|beat|whip|thaw|fill|grease|score|prick|decorate|dust|trim";
const actionLead = String.raw`(?:(?:first|then|next|now|after that|afterwards|finally)[,\s]+)*`;
const action = new RegExp(String.raw`^${actionLead}(?:${verbs}|${preparationVerbs}|${captionVerbs})\b`, "i");
const stepFromIngredients = new RegExp(String.raw`^(?:first[, ]+)?(?:${verbs})\b|^(?:start|begin) by\b`, "i");
// Verbs that can open a sentence inside an ingredient line ("chips Roll in sugar").
// Keep the caption-only verbs out, so "1 lb beef, cut into cubes" stays whole.
const methodVerb = new RegExp(String.raw`^(?:${verbs}|roll|rest|chill|cool|refrigerate|freeze|shape|divide|scoop|drop|press|brush|sprinkle|drizzle|arrange|microwave|grill|steam|knead|start|begin)\b`, "i");
// Closing calls to action that share a line with the last instruction ("For the full recipe...").
const promo = /^(?:for (?:the )?full|full (?:written )?recipe|recipe (?:is )?(?:on|in|below|at)|link in (?:bio|the)|check (?:out|my)|follow (?:me|for)|subscribe|save (?:this|it)|comment|tag (?:me|a)|share|google|search|please (?:watch|subscribe|like|share|comment|follow|check)|watch (?:my|our|the) (?:other )?videos?|hope you (?:enjoy|like)|thanks? (?:you )?for watching|i recommend (?:it|this)|this (?:recipe|video|dish) is (?:wonderful|great|amazing|delicious|so good)|don'?t forget to|like and subscribe|see you (?:next|in the))\b/i;
const stepWords = "instructions|directions|method|steps|preparation|procedure";
const ingredientsHeading = /^(ingredients|you(?:'|\u2019)ll need|what you need)\s*:?$/i;
const stepsHeading = new RegExp(String.raw`^(?:${stepWords})\s*:?$`, "i");
const inlineSection = new RegExp(String.raw`\s*\b(ingredients|${stepWords})\s*:\s*`, "gi");
const inlineNumberedSteps = new RegExp(String.raw`\s+\b(${stepWords})[ \t]+(?=\d{1,2}[.)]\s)`, "gi");
const slideHeading = new RegExp(String.raw`^(?:ingredients|${stepWords})\b`, "i");

function cookingSentences(text: string): string[] {
  const instruction = text.replace(/(?:^|\s)#[\p{L}\p{N}_]+/gu, "").replace(/(?:^|\s)\d{1,2}[.)]\s+(?=[A-Z])/g, "\n").trim();
  return instruction.split("\n").flatMap(line => typeof Intl.Segmenter === "function" ? Array.from(new Intl.Segmenter("en", { granularity: "sentence" }).segment(line), value => value.segment.trim()) : [line.trim()])
    .map(value => value.replace(/^[^\p{L}\p{N}]+/u, "").trim())
    .filter(value => /\p{L}/u.test(value) && !/^enjoy[!.\s]/i.test(value) && !promo.test(value));
}

/**
 * Where an instruction begins inside a line that starts as an ingredient ("1/4 cup choc chips
 * Roll in sugar, bake at 350"). A method verb after the ingredient has to read on like an
 * instruction, so "1 cup warm water" and "2 tbsp chopped nuts" stay whole.
 */
function instructionStart(line: string): number {
  for (const match of line.matchAll(/\S+/g)) {
    if (!match.index || !methodVerb.test(match[0])) continue;
    const rest = line.slice(match.index + match[0].length).trimStart();
    if (/^(?:in|at|for|by|on|until|with|the|a|an|into|over|to|gently|\d)/i.test(rest)) return match.index;
  }
  return -1;
}

const durationAmount = String.raw`(?:\d+(?:\.\d+)?(?:\s+\d+\/\d+)?|\d*\s*[\u00bc\u00bd\u00be]|a|an|one|two|three|four|five|six|seven|eight|nine|ten)`;
const durationUnit = String.raw`(?:hours?|hrs?\.?|minutes?|mins?\.?|seconds?|secs?\.?)`;
const durationSubUnit = String.raw`(?:minutes?|mins?\.?|seconds?|secs?\.?)`;
const duration = String.raw`${durationAmount}(?:\s*[-\u2013\u2014]\s*\d+(?:\.\d+)?)?\s+${durationUnit}(?:\s*(?:and\s+)?\d+\s+${durationSubUnit})?`;
const durationPattern = new RegExp(String.raw`^(${durationAmount})(?:\s*[-\u2013\u2014]\s*(\d+(?:\.\d+)?))?\s+(${durationUnit})(?:\s*(?:and\s+)?(\d+)\s+(${durationSubUnit}))?$`, "i");
const durationWords: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const durationFractions: Record<string, number> = { "\u00bc": 0.25, "\u00bd": 0.5, "\u00be": 0.75 };

function amountValue(value: string): number | null {
  const text = value.trim().toLowerCase();
  const word = durationWords[text];
  if (typeof word === "number") return word;
  const mixed = text.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fraction = text.match(/^(\d*)\s*([\u00bc\u00bd\u00be])$/);
  const part = fraction ? durationFractions[fraction[2]] : undefined;
  if (fraction && part !== undefined) return Number(fraction[1] || 0) + part;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

function unitSeconds(unit: string): number {
  const first = unit.toLowerCase()[0];
  return first === "h" ? 3600 : first === "m" ? 60 : 1;
}

/** Seconds for one written duration ("2-3 minutes", "1 hour 30 minutes", "a minute"). */
function durationSeconds(value: string): { low: number; high: number } | null {
  const match = value.match(durationPattern);
  if (!match) return null;
  const low = amountValue(match[1]);
  const high = match[2] ? Number(match[2]) : low;
  if (low === null || high === null || !Number.isFinite(high)) return null;
  const unit = unitSeconds(match[3]);
  const extra = match[4] ? Number(match[4]) * unitSeconds(match[5]) : 0;
  return { low: low * unit + extra, high: high * unit + extra };
}

function formatSum(low: number, high: number): string {
  const a = Math.round(low), b = Math.round(high);
  const amount = (value: number) => String(Math.round(value * 100) / 100);
  if (b < 60) return a === b ? `${a} second${a === 1 ? "" : "s"}` : `${a}-${b} seconds`;
  if (b < 3600 || a % 60 !== 0 || b % 60 !== 0) {
    if (a % 60 === 0 && b % 60 === 0) {
      const from = a / 60, to = b / 60;
      return from === to ? `${to} minute${to === 1 ? "" : "s"}` : `${from}-${to} minutes`;
    }
    const from = amount(a / 60), to = amount(b / 60);
    return from === to ? `${to} minute${Number(to) === 1 ? "" : "s"}` : `${from}-${to} minutes`;
  }
  const withHours = (seconds: number) => {
    const hours = Math.floor(seconds / 3600), minutes = (seconds % 3600) / 60;
    const hourText = `${hours} hour${hours === 1 ? "" : "s"}`;
    return minutes ? `${hourText} ${minutes} minute${minutes === 1 ? "" : "s"}` : hourText;
  };
  if (a === b) return withHours(a);
  return a % 3600 === 0 && b % 3600 === 0 ? `${a / 3600}-${b / 3600} hours` : `${a / 60}-${b / 60} minutes`;
}

export function recipeTime(text: string, steps: string[]): string {
  const tidy = (value: string) => value.trim().replace(/\.$/, "");
  // Phone OCR sometimes reads a printed "1" as "l", "I" or "L" before a time unit ("l minute", "l hour").
  const fixOcrOnes = (value: string) => value.replace(/(^|[^\p{L}\p{N}])[lIL]\s+(?=(?:hours?|hrs?\.?|minutes?|mins?\.?|seconds?|secs?\.?)\b)/gu, (_, lead: string) => `${lead}1 `);
  const header = fixOcrOnes(text);
  const explicit = header.match(new RegExp(String.raw`\b(?:total time|ready in|takes)\s*:?\s*(${duration})`, "i"));
  if (explicit) return tidy(explicit[1]);
  const cookLabel = header.match(new RegExp(String.raw`\bcook(?:ing)? time\s*:?\s*(${duration})`, "i"));
  if (cookLabel) return `Cook: ${tidy(cookLabel[1])}`;
  const lines = steps.map(fixOcrOnes);
  const instructions = lines.join("\n");
  const settings = Array.from(instructions.matchAll(new RegExp(String.raw`\b(LOW|HIGH)\s+(?:for\s+)?(${duration})|(${duration})\s+(?:on\s+)?(LOW|HIGH)\b`, "gi")), match => `${(match[1] || match[4]).toUpperCase()}: ${tidy(match[2] || match[3])}`);
  if (settings.length) {
    const options = [...new Set(settings)].join(" or ");
    return options.length <= 80 ? options : "See heat-setting times in steps";
  }
  const cooking = new RegExp(String.raw`\b(air fry|pressure cook|slow cook|cook|bake|roast|fry|simmer|steam|boil|grill|microwave)\b([^\n.!?]{0,140}?)\bfor\s+(?:about\s+)?(${duration})`, "gi");
  const turning = /\b(?:flip|invert|turn)\b(?!\s+(?:off|on|down|up|out|the\s+(?:heat|oven)\b))/i;
  const longer = /\b(?:more|longer)\b/i;
  const continuationObject = /^(?:|it|them|each|each one|each side|both|all|the other side|other side|it again|them again)$/i;
  const newBatch = /\b(?:(?:next|second|another|new|fresh)\s+(?:batch|half|lot)|remaining|the rest)\b/i;
  const named: string[] = [];
  const groups: Array<{ label: string; text: string; low: number; high: number; count: number }> = [];
  let previousVerb = "";
  let previousObject = "";
  for (const line of lines) {
    let previousEnd = 0;
    for (const match of line.matchAll(cooking)) {
      const verb = match[1];
      const object = match[2].trim().toLowerCase().replace(/\s+/g, " ");
      const value = tidy(match[3]);
      const start = match.index ?? 0;
      const end = start + match[0].length;
      const sentenceStart = Math.max(previousEnd, line.lastIndexOf(".", start - 1) + 1, line.lastIndexOf("!", start - 1) + 1, line.lastIndexOf("?", start - 1) + 1);
      const before = line.slice(sentenceStart, start);
      const after = line.slice(end).split(/[.!?]/)[0].slice(0, 24);
      const label = `${verb[0].toUpperCase()}${verb.slice(1).toLowerCase()}`;
      named.push(`${label}: ${value}`);
      const seconds = durationSeconds(value);
      const last = groups[groups.length - 1];
      const sameObject = !object || continuationObject.test(object) || object === previousObject;
      // Flipping or turning the food for another cooking stretch (or cooking the same food "more") adds to the same cook.
      const continues = previousVerb.toLowerCase() === verb.toLowerCase() && seconds !== null
        && !newBatch.test(`${before} ${object}`)
        && (turning.test(before) || (sameObject && longer.test(after)));
      if (continues && last && last.label === label && Number.isFinite(last.low)) {
        last.low += seconds.low;
        last.high += seconds.high;
        last.count += 1;
      } else {
        groups.push({ label, text: value, low: seconds ? seconds.low : NaN, high: seconds ? seconds.high : NaN, count: 1 });
      }
      previousVerb = verb;
      previousObject = object;
      previousEnd = end;
    }
  }
  const durations = Array.from(instructions.matchAll(new RegExp(String.raw`\b${duration}\b`, "gi")), match => tidy(match[0]));
  const namedText = [...new Set(named)].join("; ");
  const display = [...new Set(groups.map(group => `${group.label}: ${group.count > 1 ? formatSum(group.low, group.high) : group.text}`))].join("; ");
  // Step times are not a total: preparation, waiting and simultaneous tasks must not be summed.
  const times = durations.every(value => namedText.includes(value)) ? display : durations.length ? `Steps: ${[...new Set(durations)].join("; ")}` : "";
  return times.length <= 80 ? times : "See cooking times in steps";
}

export function slideRecipeTitle(text: string): string {
  const lines = text.replace(/\u0000/g, "").slice(0, 24000).split("\n").map(line => line.trim()).filter(Boolean);
  const heading = lines.findIndex(line => slideHeading.test(line));
  const before = heading < 0 ? lines : lines.slice(0, heading);
  const dish = /\b(casserole|pierogi|pasta|spaghetti|lasagn[ae]|soup|stew|curry|salad|sandwich|tacos?|pizza|bread|cake|cookies?|brownies?|pancakes?|waffles?|chicken|beef|pork|salmon|shrimp|rice|potatoes|tortilla|noodles|dip)\b/i;
  for (let index = 0; index < before.length; index++) {
    const line = before[index];
    if (!dish.test(line) || quantity.test(line) || action.test(line) || /[#@]|https?:|\b(?:like|comment|share|follow|ingredients|directions)\b/i.test(line) || line.length > 180 || line.split(/\s+/).length > 16) continue;
    const prefix = before[index - 1] || "";
    const title = /^(crock[ -]?pot|slow[ -]?cooker|one[ -]?pot|air fryer|instant pot)$/i.test(prefix) ? `${prefix} ${line}` : line;
    return title.slice(0, 180);
  }
  return "";
}

export function draftFromPostParts(caption: string, slideText: string, metadata: Partial<Draft> = {}): Draft {
  const fromCaption = extractCaption(caption, metadata);
  const fromSlide = extractCaption(slideText, metadata);
  const captionComplete = !!(fromCaption.ingredients.length && fromCaption.steps.length);
  const slideComplete = !!(fromSlide.ingredients.length && fromSlide.steps.length);
  const draft = captionComplete || (!slideComplete && caption.trim()) ? fromCaption : fromSlide;
  const title = slideRecipeTitle(slideText);
  if (title && (draft.title === "Untitled recipe" || draft === fromSlide)) draft.title = title;
  draft.sourceText = (caption.trim() && slideText.trim() ? `Caption\n${caption.trim()}\n\nSlide text\n${slideText.trim()}` : caption.trim() || slideText.trim()).slice(0, 24000);
  draft.method = captionComplete && slideText.trim() ? "public caption and slide text" : draft === fromCaption ? "public post caption" : "on-device image text recognition";
  draft.warnings = [...(draft.warnings || []), "Check the creator's original before cooking. Slide text recognition can misread titles and quantities; audio is not transcribed."];
  return draft;
}

export function draftsFromSlides(caption: string, slides: SlideText[], metadata: Partial<Draft> = {}, complete = true): Draft[] {
  const ordered = slides.slice(0, 20).filter(slide => Number.isInteger(slide.index) && slide.index >= 1 && slide.index <= 35 && typeof slide.text === "string")
    .sort((a, b) => a.index - b.index).map(slide => ({ ...slide, text: slide.text.slice(0, 12000) }));
  const fromCaption = extractCaption(caption, metadata);
  const captionComplete = !!(fromCaption.ingredients.length && fromCaption.steps.length);
  // A title-only cover needs real recipe evidence: ingredients, or at least two implicit
  // steps / a steps heading. One wrapped title line such as "Bake until golden." is not a card.
  const hasStepsHeading = (text: string) => text.split("\n").some(line => stepsHeading.test(line.trim()));
  const candidates = ordered.flatMap(slide => {
    const draft = extractCaption(slide.text, metadata);
    if (!draft.ingredients.length && draft.steps.length <= (hasStepsHeading(slide.text) ? 0 : 1)) return [];
    const title = slideRecipeTitle(slide.text);
    if (title) draft.title = title;
    draft.sourceText = `${caption.trim() ? `Caption\n${caption.trim()}\n\n` : ""}Slide ${slide.index}\n${slide.text}`.slice(0, 24000);
    draft.method = "on-device slideshow text recognition";
    draft.warnings = [...(draft.warnings || []), `Read from slide ${slide.index}. Titles and amounts can be missing or misread. Check the original card before saving; audio is not transcribed.`];
    return [draft];
  });
  // A title-only cover is not a recipe. Do not combine ingredient lists from different cards.
  const drafts = ordered.length <= 1 || !candidates.length
    ? [draftFromPostParts(caption, ordered[0]?.text || "", metadata)]
    : candidates;
  if (ordered.length > 1 && candidates.length && captionComplete && !candidates.some(draft => draft.title.toLowerCase() === fromCaption.title.toLowerCase())) {
    fromCaption.warnings = [...(fromCaption.warnings || []), "Recipe from the post caption. Review separately from the slide recipes."];
    drafts.push(fromCaption);
  }
  if (!complete) for (const draft of drafts) draft.warnings = [...(draft.warnings || []), "Some slides could not be read. This is not the complete slideshow; check the original post."];
  return drafts;
}

export function extractCaption(text: string, metadata: Partial<Draft> = {}): Draft {
  const clean = text.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim().slice(0, 24000);
  const normalized = clean
    .replace(/[ \t]+[-*][ \t]+/g, (marker, offset: number, input: string) => marker.includes("-") && /\d$/.test(input.slice(0, offset).trimEnd()) && /^\d/.test(input.slice(offset + marker.length).trimStart()) ? marker : "\n")
    .replace(inlineSection, "\n$1\n")
    .replace(inlineNumberedSteps, "\n$1\n")
    .replace(/(^|\n)(ingredients)[ \t]+(?=\d|[\u00bc\u00bd\u00be])/gi, "$1$2\n")
    .replace(/(?:^|\n)\d{1,2}:\d{2}:\d{2}[.,]\d{3}\s*-->[^\n]*/g, "\n")
    .replace(/^WEBVTT[^\n]*\n/i, "");
  const lines = normalized.split(/\n|[\u2022\u25cf]/).map(line => line.replace(/^\s*(?:[-*]\s+|\d+[.)]\s+)/, "").trim()).filter(Boolean);
  let section: "other" | "ingredients" | "steps" = "other";
  let firstHeading = lines.length;
  const ingredients: string[] = [];
  const steps: string[] = [];
  for (const [index, line] of lines.entries()) {
    if (ingredientsHeading.test(line)) { section = "ingredients"; firstHeading = Math.min(firstHeading, index); continue; }
    if (stepsHeading.test(line)) { section = "steps"; firstHeading = Math.min(firstHeading, index); continue; }
    if (/^(notes?|tips?|nutrition|follow|subscribe)\b/i.test(line)) { section = "other"; continue; }
    if (promo.test(line)) continue;
    if (/^(serves?|servings?|total time|prep time|cook time)\s*:?\s*\d/i.test(line) || /^#/.test(line) || /^https?:/.test(line)) continue;
    // A bare verb (like a wrapped "Bake" at the end of a title) is not an instruction.
    const startsStep = action.test(line) && /\s/.test(line)
      && (section !== "ingredients" || stepFromIngredients.test(line));
    if (section === "steps" || startsStep) {
      section = "steps";
      steps.push(...cookingSentences(line));
    }
    else if (section === "ingredients" || quantity.test(line) || /^(salt|pepper|black pepper).*(taste|needed)/i.test(line)) {
      // A flattened caption can join the last ingredient directly to the method.
      const start = instructionStart(line);
      const ingredient = (start >= 0 ? line.slice(0, start) : line).trim();
      ingredients.push(ingredient);
      if (start >= 0) { section = "steps"; steps.push(...cookingSentences(line.slice(start).trim())); }
    }
  }
  // Only lines above the first section heading can name the dish; a step can start with any verb.
  const titleLine = lines.slice(0, firstHeading).find(line => !promo.test(line) && !/^(serves?|servings?|total time|prep time|cook time|\d|#)/i.test(line) && !action.test(line) && !ingredients.includes(line));
  const servings = clean.match(/(?:serves?|servings?)\s*:?\s*(\d+(?:\s*[-\u2013]\s*\d+)?)/i)?.[1] || "";
  const time = recipeTime(clean, steps);
  const warnings: string[] = [];
  if (!ingredients.length) warnings.push(missingIngredientsWarning);
  if (!steps.length) warnings.push(missingStepsWarning);
  warnings.push(...ingredientWarnings(ingredients));
  return {
    title: (titleLine || (metadata.title && !/^TikTok\s*-\s*Make Your Day$/i.test(metadata.title) ? metadata.title : "") || "Untitled recipe").replace(/#\S+/g, "").trim().slice(0, 180),
    ingredients: ingredients.slice(0, 80).map(s => s.slice(0, 600)), steps: steps.slice(0, 60).map(s => s.slice(0, 2500)),
    servings, time, sourceUrl: metadata.sourceUrl || "", platform: metadata.platform || "Text", creator: metadata.creator || "",
    image: metadata.image || "", sourceText: clean, warnings, method: "caption",
  };
}

export function ingredientWarnings(ingredients: readonly string[]): string[] {
  return [
    ...(ingredients.some(line => !quantity.test(line) && !/taste|needed/i.test(line)) ? [ingredientAmountsWarning] : []),
    ...(ingredients.some(isGroupedIngredient) ? [groupedIngredientsWarning] : []),
  ];
}

type Node = Record<string, unknown>;
/** Every Recipe node in page data, in the order the page lists them (roundups hold several). */
export function findStructuredRecipes(value: unknown): Node[] {
  const recipes: Node[] = [];
  if (!value || typeof value !== "object") return recipes;
  const queue: unknown[] = Array.isArray(value) ? [...value] : [value];
  for (let count = 0; queue.length && count < 200; count++) {
    const item = queue.shift();
    if (!item || typeof item !== "object") continue;
    if (Array.isArray(item)) { queue.push(...item); continue; }
    const node = item as Node;
    const types = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
    if (types.includes("Recipe")) { recipes.push(node); continue; }
    if (node["@graph"]) queue.push(node["@graph"]);
    if (node.mainEntity) queue.push(node.mainEntity);
    if (node.itemListElement) queue.push(node.itemListElement);
    // ItemList entries hold their value in `item`, which is how roundups list recipes.
    if (node.item) queue.push(node.item);
  }
  return recipes;
}
export function findStructuredRecipe(value: unknown): Node | null {
  return findStructuredRecipes(value)[0] ?? null;
}

export function structuredSteps(value: unknown): string[] {
  if (typeof value === "string") return value.split(/\n+/).map(s => s.trim()).filter(Boolean);
  if (Array.isArray(value)) return value.flatMap(structuredSteps);
  if (value && typeof value === "object") {
    const item = value as Node;
    if (item.itemListElement) return structuredSteps(item.itemListElement);
    if (typeof item.text === "string") return [item.text];
  }
  return [];
}
