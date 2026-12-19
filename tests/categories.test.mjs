import assert from "node:assert/strict";
import test from "node:test";
import { ALL_CATEGORIES, MISCELLANEOUS, canonicalCategory, categoryOf, cleanCategory, mergeCategories } from "../src/lib/categories.ts";

test("a shared name joins the category the household Cookbook uses", () => {
  assert.equal(canonicalCategory("Desserts", ["Dessert"]), "Dessert");
  assert.equal(canonicalCategory("desserts"), "Dessert");
  assert.equal(canonicalCategory("Sides"), "Side dish");
  assert.equal(canonicalCategory("Side dishes"), "Side dish");
  assert.equal(canonicalCategory("Drinks"), "Drink");
  assert.equal(canonicalCategory("Beverage"), "Drink");
  assert.equal(canonicalCategory("Snacks"), "Snack");
  assert.equal(canonicalCategory("misc"), MISCELLANEOUS);
  assert.equal(canonicalCategory("Other"), MISCELLANEOUS);
  assert.equal(canonicalCategory("Baking"), "Baking", "a new name is kept");
  assert.equal(canonicalCategory("baking", ["Baking"]), "Baking", "the household spelling wins");
  assert.equal(canonicalCategory("Desserts", ["Desserts"]), "Desserts", "a household shelf keeps its own spelling");
  assert.equal(canonicalCategory("  "), MISCELLANEOUS);
});

test("a recipe with no category is Miscellaneous", () => {
  assert.equal(categoryOf({}), MISCELLANEOUS);
  assert.equal(categoryOf({ category: "   " }), MISCELLANEOUS);
  assert.equal(categoryOf({ category: "Dinner" }), "Dinner");
});

test("category names are cleaned and kept short", () => {
  assert.equal(cleanCategory("  Slow   cooker "), "Slow cooker");
  assert.equal(cleanCategory("x".repeat(120)).length, 60);
  assert.equal(cleanCategory(42), "");
});

test("the list starts with Miscellaneous and has no duplicates", () => {
  const list = mergeCategories(["Dinner", "dinner", "", MISCELLANEOUS, "Dessert"]);
  assert.deepEqual(list, [MISCELLANEOUS, "Dinner", "Dessert"]);
  assert.notEqual(ALL_CATEGORIES, MISCELLANEOUS);
});
