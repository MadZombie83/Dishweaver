import assert from "node:assert/strict";
import test from "node:test";
import { readableRecipes } from "../src/lib/library.ts";

const clean = row => {
  if (!row || typeof row.title !== "string") throw new Error("Unreadable recipe");
  return row;
};

test("a malformed saved recipe is listed for deletion instead of emptying the library", () => {
  const result = readableRecipes([{ id: "a", title: "Toast" }, { id: "b", title: 7 }, { id: "c", title: "Egg" }], clean);
  assert.deepEqual(result.recipes.map(recipe => recipe.title), ["Toast", "Egg"]);
  assert.deepEqual(result.unreadable, [{ key: "b", title: "Untitled recipe" }]);
  assert.equal(result.skipped, 1);
});

test("a library with no bad rows reports nothing skipped", () => {
  const result = readableRecipes([{ id: "a", title: "Toast" }, { id: "b", title: "Egg" }], clean);
  assert.equal(result.recipes.length, 2);
  assert.deepEqual(result.unreadable, []);
  assert.equal(result.skipped, 0);
});

test("an unreadable row keeps a surviving title and rows without a key are still counted", () => {
  const result = readableRecipes([null, "recipe", {}, { id: "d", title: "  Beans  ", servings: 5 }], row => {
    if (typeof row?.servings === "number") throw new Error("Unreadable recipe");
    return clean(row);
  });
  assert.deepEqual(result.recipes, []);
  assert.deepEqual(result.unreadable, [{ key: "d", title: "Beans" }]);
  assert.equal(result.skipped, 4);
});

test("a numeric stored key is kept for deletion", () => {
  const result = readableRecipes([{ id: 7, title: 1 }], clean);
  assert.deepEqual(result.unreadable, [{ key: 7, title: "Untitled recipe" }]);
});
