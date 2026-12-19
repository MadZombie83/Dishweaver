export const sortOptions = [
  { value: "recent", label: "Recently updated" },
  { value: "added", label: "Recently added" },
  { value: "title", label: "A–Z" },
  { value: "favourite", label: "Favourites first" },
] as const;

export type RecipeSort = (typeof sortOptions)[number]["value"];

type Sortable = { title: string; createdAt: number; updatedAt: number; favourite?: boolean };

export function sortRecipes<T extends Sortable>(items: readonly T[], sort: RecipeSort): T[] {
  const copy = [...items];
  if (sort === "title") return copy.sort((a, b) => a.title.localeCompare(b.title.trim(), undefined, { sensitivity: "base" }) || a.title.localeCompare(b.title));
  if (sort === "added") return copy.sort((a, b) => b.createdAt - a.createdAt);
  if (sort === "favourite") return copy.sort((a, b) => Number(b.favourite === true) - Number(a.favourite === true) || b.updatedAt - a.updatedAt);
  return copy.sort((a, b) => b.updatedAt - a.updatedAt);
}
