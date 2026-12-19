export type ShoppingItem = { id: string; text: string; recipe: string; done: boolean };

const storageKey = "reelcipe-shopping-list";
const limit = 400;

function normalise(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").replace(/[.;,]+$/, "").trim();
}

/** Adds a recipe's ingredients once; the same line from another recipe is not repeated. */
export function addToShopping(current: ShoppingItem[], recipe: string, lines: string[]): ShoppingItem[] {
  const seen = new Set(current.map(item => normalise(item.text)));
  const additions: ShoppingItem[] = [];
  for (const line of lines) {
    const text = line.trim().slice(0, 600);
    const key = normalise(text);
    if (!key || seen.has(key) || current.length + additions.length >= limit) continue;
    seen.add(key);
    additions.push({ id: crypto.randomUUID(), text, recipe: recipe.slice(0, 180), done: false });
  }
  return [...current, ...additions];
}

export function shoppingText(items: ShoppingItem[]): string {
  const open = items.filter(item => !item.done);
  if (!open.length) return "";
  const grouped = new Map<string, string[]>();
  for (const item of open) grouped.set(item.recipe, [...(grouped.get(item.recipe) || []), item.text]);
  const sections = [...grouped].map(([recipe, lines]) => [recipe || "Other", ...lines.map(line => `- ${line}`)].join("\n"));
  return ["Shopping list", "", ...sections].join("\n").slice(0, 20000);
}

export function loadShopping(): ShoppingItem[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (!Array.isArray(value)) return [];
    return value.filter(item => item && typeof item === "object" && typeof (item as ShoppingItem).id === "string" && typeof (item as ShoppingItem).text === "string")
      .slice(0, limit)
      .map(item => ({ id: item.id.slice(0, 60), text: item.text.slice(0, 600), recipe: typeof item.recipe === "string" ? item.recipe.slice(0, 180) : "", done: item.done === true }));
  } catch { return []; }
}

export function saveShopping(items: ShoppingItem[]) {
  try { localStorage.setItem(storageKey, JSON.stringify(items)); }
  catch { /* Storage full: the list simply isn't kept, and recipes are untouched. */ }
}
