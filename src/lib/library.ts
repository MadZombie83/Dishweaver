export type UnreadableRecipe = { key: string | number; title: string };

/** Keep the rows that still read cleanly and report the ones that don't, so one bad record can't hide the cookbook. */
export function readableRecipes<T>(rows: readonly unknown[], clean: (row: unknown) => T): { recipes: T[]; unreadable: UnreadableRecipe[]; skipped: number } {
  const recipes: T[] = [];
  const unreadable: UnreadableRecipe[] = [];
  let skipped = 0;
  for (const row of rows) {
    try { recipes.push(clean(row)); continue; } catch { skipped += 1; }
    const record = row && typeof row === "object" ? row as { id?: unknown; title?: unknown } : null;
    const key = record?.id;
    // Without a stored key there is nothing to delete, so the row is counted but cannot be listed.
    if (typeof key === "string" || typeof key === "number") unreadable.push({ key, title: titleOf(record?.title) });
  }
  return { recipes, unreadable, skipped };
}

function titleOf(title: unknown): string {
  return typeof title === "string" && title.trim() ? title.trim().slice(0, 120) : "Untitled recipe";
}
