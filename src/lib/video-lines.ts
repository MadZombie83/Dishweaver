import { ingredientKey } from "./duplicate.ts";

/** Lowercase, accent-free text used only to compare OCR readings, never as saved wording. */
export function plainText(text: string): string {
  return text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

export function editDistance(left: string, right: string): number {
  if (left === right) return 0;
  if (!left.length || !right.length) return left.length + right.length;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row++) {
    const current = [row];
    for (let column = 1; column <= right.length; column++) {
      current[column] = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[right.length];
}

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);
const wordKeys = (text: string) => plainText(text).split(" ").filter(Boolean);

export type TitleGroup = { variants: { title: string; count: number; last: number }[] };

/** "ed Bread with Nutella", "ked Bread with Nutella" and "Dred Bread with Nutella" are one title. */
function sameTitleWords(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  if (left.length === 1) return editDistance(left[0], right[0]) <= 1;
  for (let index = 1; index < left.length; index++) if (left[index] !== right[index]) return false;
  const first = left[0], other = right[0];
  if (first === other) return true;
  const [shorter, longer] = first.length <= other.length ? [first, other] : [other, first];
  // A title card with low contrast at the left edge loses leading letters ("ed" from "Baked").
  if (shorter.length >= 2 && longer.endsWith(shorter)) return true;
  if (shorter.length <= 5 && first.slice(-2) === other.slice(-2)) return true;
  return editDistance(first, other) <= 1;
}

export function groupVideoTitles(candidates: readonly { title: string; order: number }[]): TitleGroup[] {
  const groups: { title: string; key: string[]; count: number; last: number }[][] = [];
  for (const candidate of candidates) {
    const key = wordKeys(candidate.title);
    if (!key.length) continue;
    let group = groups.find(entries => entries.some(entry => sameTitleWords(entry.key, key)));
    if (!group) { group = []; groups.push(group); }
    const existing = group.find(entry => entry.key.join(" ") === key.join(" "));
    if (existing) { existing.count++; existing.last = candidate.order; continue; }
    group.push({ title: candidate.title.trim().slice(0, 180), key, count: 1, last: candidate.order });
  }
  return groups.map(entries => ({ variants: entries.map(({ title, count, last }) => ({ title, count, last })) }));
}

export type TitleCompletion = { title: string; distance: number; missing: number };

/**
 * Restores letters that a title card hides against a bright background. Another line in the
 * same video must carry a longer word that ends with the cut word and continues with the same
 * title words ("baked break with Nutella" restores "ked Bread with Nutella").
 */
export function completeVideoTitle(title: string, lines: readonly string[], titleLines: readonly string[] = []): TitleCompletion | null {
  const parts = words(title);
  if (!parts.length) return null;
  const first = wordKeys(parts[0]).join("");
  if (first.length < 2) return null;
  const rest = parts.slice(1).map(part => wordKeys(part).join(""));
  const restLetters = rest.reduce((sum, value) => sum + value.length, 0);
  const excluded = new Set(titleLines.map(line => plainText(line)));
  let best: (TitleCompletion & { last: number }) | null = null;
  for (const line of lines) {
    if (excluded.has(plainText(line))) continue;
    const tokens = words(line);
    const plain = tokens.map(token => wordKeys(token).join(""));
    for (let index = 0; index < tokens.length; index++) {
      const word = plain[index];
      const missing = word.length - first.length;
      if (missing < 1 || missing > 3 || !word.endsWith(first)) continue;
      if (index + parts.length > tokens.length) continue;
      let distance = 0, exact = 0, ok = true;
      for (let offset = 1; offset < parts.length; offset++) {
        const left = rest[offset - 1], right = plain[index + offset];
        const value = editDistance(left, right);
        distance += value;
        if (value === 0) exact++;
        else if (value > 1 || Math.min(left.length, right.length) < 4) { ok = false; break; }
      }
      if (!ok) continue;
      if (parts.length > 1 && editDistance(rest[rest.length - 1], plain[index + parts.length - 1]) > 0) continue;
      if (distance > Math.max(1, Math.floor(restLetters / 10))) continue;
      if (parts.length > 2 && exact < parts.length - 2) continue;
      const prefix = tokens[index].length === word.length ? tokens[index].slice(0, missing) : word.slice(0, missing);
      const completed = `${prefix}${parts[0]}`.toLowerCase();
      const normalized = completed.charAt(0).toUpperCase() + completed.slice(1);
      const value = { title: [normalized, ...parts.slice(1)].join(" "), distance, missing, last: index };
      if (!best || value.distance < best.distance || (value.distance === best.distance && value.missing < best.missing)) best = value;
    }
  }
  return best ? { title: best.title, distance: best.distance, missing: best.missing } : null;
}

/** Chooses one title from OCR variants. Two different dishes stay ambiguous. */
export function chooseVideoTitle(candidates: readonly { title: string; order: number }[], lines: readonly string[]): { title: string; ambiguous: boolean } {
  const groups = groupVideoTitles(candidates);
  if (!groups.length) return { title: "", ambiguous: false };
  if (groups.length > 1) return { title: "", ambiguous: true };
  const firstLength = (title: string) => wordKeys(words(title)[0] || "").join("").length;
  const variants = [...groups[0].variants].sort((a, b) => b.count - a.count || firstLength(b.title) - firstLength(a.title) || b.last - a.last);
  const titles = candidates.map(candidate => candidate.title);
  let best: { title: string; score: number } | null = null;
  for (const variant of variants) {
    const completion = completeVideoTitle(variant.title, lines, titles);
    if (!completion) continue;
    const score = variant.count * 10 - completion.distance * 3 - completion.missing;
    if (!best || score > best.score) best = { title: completion.title, score };
  }
  return { title: best?.title || variants[0].title, ambiguous: false };
}

const unitsList = "kg|mg|g|ml|oz|lb|lbs|pounds?|cups?|tbsp|tbsps?|tbs|tablespoons?|tsp|tsps?|teaspoons?|cloves?|cans?|jars?|packets?|pkg|sticks?|slices?|bunch(?:es)?|sprigs?|handfuls?";
const unitPattern = new RegExp(`^(?:${unitsList}|l)(?![a-z])`, "i");
const amountPattern = /^\s*(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?[¼½¾⅓⅔⅕⅛]?|[¼½¾⅓⅔⅕⅛]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a|an|half|quarter)(?:\s*[-–—]\s*\d+(?:[.,/]\d+)?)?/i;
const numberWords: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, half: 0.5, quarter: 0.25 };
const fractionGlyphs: Record<string, number> = { "¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅕": 0.2, "⅛": 0.125 };

function numberValue(raw: string): number {
  const text = raw.toLowerCase().trim();
  if (text in numberWords) return numberWords[text];
  const mixed = text.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const ratio = text.match(/^(\d+)\/(\d+)$/);
  if (ratio) return Number(ratio[1]) / Number(ratio[2]);
  const glyph = text.slice(-1);
  if (glyph in fractionGlyphs) return Number(text.slice(0, -1) || 0) + fractionGlyphs[glyph];
  return Number(text.replace(",", "."));
}

function amountInfo(line: string): { value: number | null; unit: string; hasAmount: boolean } {
  const match = line.trim().match(amountPattern);
  if (!match) return { value: null, unit: "", hasAmount: false };
  const value = numberValue(match[0].trim().split(/\s*[-–—]\s*/)[0]);
  const unit = line.trim().slice(match[0].length).trimStart().match(unitPattern)?.[0].toLowerCase() || "";
  return { value: Number.isFinite(value) ? value : null, unit, hasAmount: true };
}

const amountWords = /^(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a|an|half|quarter)\b[\s-]*)+/i;
const unitGarbles = ["cup", "tbsp", "tbs", "tsp", "kg", "mg", "ml", "oz", "lb", "lbs", "can", "jar", "clove", "stick", "slice", "pkg", "bunch", "sprig", "handful"];

/** Food words only, so OCR amount and unit errors still group with the same ingredient. */
function foodForms(line: string): string[] {
  const base = line.replace(/\([^)]*\)/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/(\d)([a-z])/gi, "$1 $2").trim();
  const key = ingredientKey(base.replace(amountWords, "")).split(" ").filter(word => word.length >= 3);
  if (!key.length) return [];
  const forms = [key.join(" ")];
  // A garbled unit beside the amount ("3/4 Cip milk") hides the food name; a real food
  // word ("hot sauce", "ice cream") is never stripped.
  const amount = base.match(amountPattern)?.[0];
  if (amount) {
    const tail = base.slice(amount.length).trimStart().split(/\s+/);
    if (tail.length > 1 && /^[a-z]{2,4}$/i.test(tail[0]) && !unitPattern.test(tail[0])
      && unitGarbles.some(unit => editDistance(tail[0].toLowerCase(), unit) <= 1)) {
      const food = ingredientKey(tail.slice(1).join(" ")).split(" ").filter(word => word.length >= 3).join(" ");
      if (food && !forms.includes(food)) forms.push(food);
    }
  }
  return forms;
}

function sameFood(left: string, right: string): boolean {
  if (!left || !right) return false;
  if (left === right) return true;
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  if (shorter.length >= 3 && longer.length - shorter.length <= 2 && longer.includes(shorter)) return true;
  return shorter[0] === longer[0] && editDistance(shorter, longer) <= 1;
}

/** Prefers a clean amount and unit, standard spacing and plain letters; repeats only break ties. */
function readingScore(line: string, count: number): number {
  const text = line.trim();
  let score = 0;
  const match = text.match(amountPattern);
  let rest = text;
  if (match) {
    score += 2;
    rest = text.slice(match[0].length);
    if (/^\s/.test(rest)) score += 1;
  }
  const trimmed = rest.trimStart();
  const unit = trimmed.match(unitPattern);
  if (unit) {
    score += 6;
    const tail = trimmed.slice(unit[0].length);
    if (/^\s+\S/.test(tail)) score += 2;
    if (/\d/.test(tail)) score -= 3;
  }
  if (/\p{L}/u.test(trimmed)) score += 1; else score -= 3;
  if (!match && !/^(?:salt|pepper|water|oil)\b/i.test(text) && /^\p{L}/u.test(text) && !unit) score -= 1;
  if (/[^\x20-\x7E]/.test(text)) score -= 2;
  if (/[A-Z]/.test(text.slice(1))) score -= 1;
  if (/[:,;]$/.test(text)) score -= 1;
  if (/\s{2,}/.test(text)) score -= 1;
  // A repeated noisy reading must never beat a clean amount and unit.
  return score + Math.min(Math.max(count - 1, 0), 3);
}

/** Restores word gaps that OCR drops ("1egg", "2cups") and trims trailing list punctuation. */
function tidyIngredient(line: string): string {
  return line.trim().replace(/\s+/g, " ")
    .replace(/^(\d+(?:[.,/]\d+)?(?:\s*[-–—]\s*\d+)?)(g|kg|mg|ml|oz|lb|lbs|tbsp|tsp)(?=[a-z])/i, "$1$2 ")
    .replace(/^(\d+(?:[.,/]\d+)?(?:\s*[-–—]\s*\d+)?)\s*([a-z]{2,})(?=\s|$)/i, "$1 $2")
    .replace(/[,;:]+$/, "");
}

/**
 * Picks the clearest reading of each on-screen ingredient across frames and contrast passes.
 * Close OCR variants are grouped and the best-supported wording is kept once, in frame order.
 */
export function consolidateIngredients(lines: readonly string[]): string[] {
  type Entry = { line: string; food: string[]; key: string; index: number };
  const entries: Entry[] = [];
  for (const raw of lines) {
    const line = tidyIngredient(raw);
    if (!line || line.length > 600 || !/\p{L}/u.test(line)) continue;
    const food = foodForms(line);
    if (!food.length) continue;
    entries.push({ line, food, key: plainText(line), index: entries.length });
  }
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.key, (counts.get(entry.key) || 0) + 1);
  type Cluster = { entries: Entry[] };
  const clusters: Cluster[] = [];
  for (const entry of entries) {
    const cluster = clusters.find(item => item.entries.some(other => entry.food.some(left => other.food.some(right => sameFood(left, right)))));
    if (cluster) cluster.entries.push(entry); else clusters.push({ entries: [entry] });
  }
  const cleanReading = (line: string) => !/[^\x20-\x7E]/.test(line) && !/[A-Z]/.test(line.slice(1)) && !/[:,;]$/.test(line) && !/\s{2,}/.test(line);
  const result: string[] = [];
  for (const cluster of clusters) {
    const ranked = [...cluster.entries].sort((a, b) =>
      readingScore(b.line, counts.get(b.key) || 1) - readingScore(a.line, counts.get(a.key) || 1) || a.index - b.index);
    const chosen = ranked[0];
    result.push(chosen.line);
    const chosenInfo = amountInfo(chosen.line);
    // Two complete readings with different amounts stay visible for review; a reading that
    // only lost its unit ("306 butter" beside "30g butter") is treated as OCR noise.
    if (chosenInfo.value !== null) {
      const conflict = ranked.slice(1).find(entry => {
        const info = amountInfo(entry.line);
        if (info.value === null || info.value === chosenInfo.value) return false;
        if (chosenInfo.unit && info.unit) return true;
        if (chosenInfo.unit || info.unit) return false;
        return cleanReading(entry.line) && cleanReading(chosen.line);
      });
      if (conflict && !result.includes(conflict.line)) result.push(conflict.line);
    }
    if (result.length >= 80) break;
  }
  return result.slice(0, 80);
}

/** Drops repeated captions and small contrast-pass variants while keeping the first clear wording. */
export function consolidateSteps(lines: readonly string[]): string[] {
  const kept: { key: string; text: string }[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    const key = plainText(line);
    if (!key) continue;
    const digits = (value: string) => value.replace(/[^0-9]+/g, " ").trim();
    const duplicate = kept.some(item => item.key === key
      || (digits(item.key) === digits(key) && Math.min(item.key.length, key.length) >= 16
        && editDistance(item.key, key) <= Math.max(1, Math.floor(Math.max(item.key.length, key.length) * 0.08))));
    if (!duplicate) kept.push({ key, text: line });
    if (kept.length >= 60) break;
  }
  return kept.map(item => item.text);
}
