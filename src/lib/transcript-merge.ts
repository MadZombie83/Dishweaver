import type { Draft } from "./recipe";
import { recipeWarnings } from "./recipe-warnings.ts";
import { partialAudioDraft, transcriptLimitWarning } from "./speech-completeness.ts";
import { mergeIngredientEvidence, mergeStepEvidence } from "./merge-evidence.ts";

/**
 * Spoken amounts are kept exactly as the phone heard them. They are never converted,
 * rounded or normalised into a number, because mis-hearing is the main risk here.
 */
const numberWords = String.raw`(?:three quarters|two and a half|one and a half|a half|a quarter|one half|one quarter|\d+(?:[.,/]\d+)?(?:\s+\d+\/\d+)?|\d*[\u00bc\u00bd\u00be]|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|quarter)`;
const units = String.raw`(?:cups?|tablespoons?|tbsps?|teaspoons?|tsps?|kilograms?|grams?|millilit(?:er|re)s?|lit(?:er|re)s?|ounces?|pounds?|lbs?|cloves?|cans?|jars?|packets?|slices?|pieces?|pinch(?:es)?|dash(?:es)?|sticks?|sprigs?|handfuls?|scoops?|eggs?|onions?|tomatoes?|potatoes?|carrots?|lemons?|limes?|bananas?)`;
const spokenAmount = new RegExp(String.raw`\b(${numberWords})(?:\s+and\s+(?:a\s+)?(?:half|quarter))?\s+(${units})(?:\.)?(?:\s+(?:of|to)\s+)?`, "gi");
const methodVerb = /\b(cook|stir|mix|combine|whisk|bake|roast|fry|saut[e\u00e9]|chop|dice|slice|toss|pour|blend|season|serve|drain|warm|heat|boil|add|place|preheat|cover|simmer|marinate|fold|spread|melt|garnish|transfer|reserve|spray|grill|reduce|sprinkle|top|chill|refrigerate|knead|rest|brown|deglaze)\b/i;
const stopWord = /^(?:and|then|or|to|for|in|into|on|at|with|the|a|an|of|until|about|roughly|good|big|little|small|large)$/i;
// Units that are themselves the food, so the amount alone already names it.
const countedFood = /\b(?:eggs?|onions?|tomatoes?|potatoes?|carrots?|lemons?|limes?|bananas?)$/i;

function sentences(text: string): string[] {
  // Recognition output has no reliable abbreviation rules, and locale segmenters can treat a
  // lowercase word after a full stop as a continuation. Unit periods are removed first so
  // "2 tbsp. Of sugar" stays one clause, then splits are deterministic.
  const protectedText = text.replace(/\b(tbsp|tbsps|tsp|tsps|oz|lb|lbs|ml|kg|g)\./gi, "$1");
  return protectedText.split(/(?<=[.!?])\s+|\n+/).map(value => value.trim()).filter(Boolean);
}

/** Reads only what was actually said: amount + unit phrases and spoken method sentences. */
export function parseSpokenRecipe(transcript: string): { ingredients: string[]; steps: string[]; unnamed: number; limited: boolean } {
  const ingredients: string[] = [];
  const steps: string[] = [];
  let unnamed = 0;
  let limited = false;
  for (const sentence of sentences(transcript)) {
    const found: string[] = [];
    spokenAmount.lastIndex = 0;
    for (const match of sentence.matchAll(new RegExp(spokenAmount.source, "gi"))) {
      const start = match.index ?? 0;
      const rest = sentence.slice(start + match[0].length);
      const words = rest.split(/\s+/).filter(Boolean);
      const name: string[] = [];
      for (const word of words.slice(0, 4)) {
        const clean = word.replace(/^[^A-Za-z0-9\u00bc\u00bd\u00be]+|[^A-Za-z0-9\u00bc\u00bd\u00be]+$/g, "");
        if (!clean || stopWord.test(clean)) break;
        name.push(clean);
        if (/[,.;!?]/.test(word)) break;
      }
      // A bare amount ("a cup.", "1/3 cup.") names no food, so it is a misheard
      // fragment rather than an ingredient. The same goes for two amounts said back
      // to back, which would otherwise become "a cup 1/3 cup".
      if (!name.length || /^[\d\u00bc\u00bd\u00be]/.test(name[0])) {
        const alone = match[0].trim().replace(/\.$/, "");
        if (!name.length && countedFood.test(alone)) {
          if (!found.includes(alone)) found.push(alone);
        } else unnamed++;
        continue;
      }
      const line = `${match[0].trim()} ${name.join(" ")}`.replace(/\s+/g, " ").replace(/\sOf\s/gi, " of ").trim();
      if (line && !found.includes(line)) found.push(line);
    }
    if (found.length) {
      // A sentence carrying amounts is treated as ingredient evidence only, never as a step.
      for (const line of found) if (!ingredients.includes(line)) {
        if (ingredients.length < 80 && line.length <= 600) ingredients.push(line);
        else limited = true;
      }
      continue;
    }
    const clean = sentence.replace(/\s+/g, " ").trim();
    if (clean && methodVerb.test(clean) && clean.split(" ").length >= 3) {
      if (steps.length < 60 && clean.length <= 2500) steps.push(clean);
      else limited = true;
    }
  }
  return { ingredients, steps, unnamed, limited };
}

function appendTranscript(sourceText: string, transcript: string): { text: string; shortened: boolean } {
  const block = `\n\nSpoken audio (on-device transcript)\n${transcript}`;
  if (sourceText.length + block.length <= 24000) return { text: `${sourceText}${block}`, shortened: false };
  const room = 24000 - sourceText.length - 46;
  if (room < 200) return { text: sourceText, shortened: true };
  return { text: `${sourceText}\n\nSpoken audio (on-device transcript)\n${transcript.slice(0, room)}...`, shortened: true };
}

/**
 * Merges a finalized on-device transcript into the working draft.
 * A complete caption is never replaced by speech, and conflicting amounts are shown, not averaged.
 */
export function mergeSpeechTranscript(draft: Draft, transcript: string, engine = "", supplementIncomplete = false): Draft {
  const engineName = engine === "advanced" || engine === "basic" ? engine : "";
  const cleaned = transcript.replace(/[<>]/g, " ").replace(/\s+/g, " ").trim();
  const spoken = cleaned.slice(0, 16000);
  if (cleaned.length > spoken.length) draft = partialAudioDraft(draft, transcriptLimitWarning);
  const warnings = [...(draft.warnings || [])];
  if (!spoken) return { ...draft, warnings: recipeWarnings([...warnings, "The post's audio had no recognizable speech, so nothing was added."], draft.ingredients, draft.steps) };
  const parsed = parseSpokenRecipe(spoken);
  if (parsed.limited) draft = partialAudioDraft(draft, "The audio contained more or longer ingredient lines or steps than one recipe can hold. Only part was kept.");
  const complete = draft.ingredients.length > 0 && draft.steps.length > 0;
  const source = appendTranscript(draft.sourceText || "", spoken);
  const method = `${draft.method || "caption"}; on-device speech transcript${engineName ? ` (${engineName} engine)` : ""}`;
  if (source.shortened) {
    const warning = "The audio transcript was shortened to fit the source text limit.";
    warnings.push(warning);
    draft = partialAudioDraft(draft, warning);
  }
  for (const warning of draft.extractionWarnings || []) if (!warnings.includes(warning)) warnings.push(warning);
  // Two phones with different speech models hear the same audio differently, so name the one used.
  if (engineName === "basic") warnings.push("This phone transcribed with its basic speech engine, which mishears amounts more often than the advanced model. Two phones can read the same post differently; check the video before cooking.");

  if (complete && !supplementIncomplete) {
    return {
      ...draft,
      sourceText: source.text,
      method,
      warnings: recipeWarnings([...warnings, "This post's caption already had ingredients and steps, so the audio was kept as a reference transcript only. Speech can mishear amounts, so compare before cooking."], draft.ingredients, draft.steps),
    };
  }

  const ingredientMerge = mergeIngredientEvidence(draft.ingredients, parsed.ingredients, "audio");
  // A complete printed recipe's method stays authoritative while missing
  // ingredients can still be supplemented for an originally incomplete caption.
  const stepMerge = complete ? { lines: [...draft.steps], added: 0, warnings: [], limited: false }
    : mergeStepEvidence(draft.steps, parsed.steps, "audio");
  const ingredients = ingredientMerge.lines, steps = stepMerge.lines;
  const conflicts = [...ingredientMerge.warnings, ...stepMerge.warnings];
  for (const warning of conflicts) draft = partialAudioDraft(draft, warning);
  const mergeLimited = ingredientMerge.limited || stepMerge.limited;
  if (mergeLimited) {
    const warning = "Some recognized ingredients or steps did not fit in this recipe. This audio extraction is partial.";
    draft = partialAudioDraft(draft, warning); warnings.push(warning);
  }

  if (ingredientMerge.added || stepMerge.added) {
    const actualIngredients = ingredientMerge.added;
    const actualSteps = stepMerge.added;
    warnings.push(`Added from the post's audio: ${actualIngredients} ingredient${actualIngredients === 1 ? "" : "s"} and ${actualSteps} step${actualSteps === 1 ? "" : "s"}. Speech recognition can mishear amounts, units and temperatures; check each against the video.`);
  } else if (!conflicts.length && !parsed.ingredients.length && !parsed.steps.length) {
    warnings.push("The post's audio was transcribed but contained no ingredient amounts or cooking steps (music or talking only). Nothing was added.");
  } else if (!conflicts.length) {
    warnings.push("The audio repeated details the draft already had, so nothing new was added.");
  }
  warnings.push(...conflicts);
  if (parsed.unnamed > 0) warnings.push(`The phone's speech engine heard ${parsed.unnamed} amount${parsed.unnamed === 1 ? "" : "s"} without naming the ingredient (for example "a cup"), so ${parsed.unnamed === 1 ? "it was" : "they were"} left out. Add ${parsed.unnamed === 1 ? "it" : "them"} from the video if the recipe needs ${parsed.unnamed === 1 ? "it" : "them"}.`);
  return {
    ...draft,
    ingredients: ingredients.map(line => line.slice(0, 600)),
    steps: steps.map(line => line.slice(0, 2500)),
    sourceText: source.text,
    method,
    warnings: recipeWarnings(warnings, ingredients, steps),
  };
}
