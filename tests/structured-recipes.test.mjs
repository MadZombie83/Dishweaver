import test from 'node:test';
import assert from 'node:assert/strict';
import { findStructuredRecipe, findStructuredRecipes } from '../src/lib/extract.ts';

const recipe = name => ({ '@type': 'Recipe', name, recipeIngredient: ['1 cup flour'] });

test('finds every recipe on a roundup in the order the page lists them', () => {
  const data = { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebSite', name: 'Example' }, recipe('First'), recipe('Second'), recipe('Third')] };
  assert.deepEqual(findStructuredRecipes(data).map(value => value.name), ['First', 'Second', 'Third']);
  assert.equal(findStructuredRecipe(data)?.name, 'First');
});

test('walks recipe lists nested in an ItemList', () => {
  const data = { '@graph': [{ '@type': 'ItemList', itemListElement: [{ item: recipe('One') }, { item: recipe('Two') }] }] };
  assert.deepEqual(findStructuredRecipes(data).map(value => value.name), ['One', 'Two']);
});

test('accepts a @type array, ignores other types, and returns nothing for junk', () => {
  assert.deepEqual(findStructuredRecipes({ '@type': ['Thing', 'Recipe'], name: 'Mixed' }).map(value => value.name), ['Mixed']);
  assert.deepEqual(findStructuredRecipes({ '@graph': [{ '@type': 'Article', name: 'Not a recipe' }] }), []);
  assert.deepEqual(findStructuredRecipes(null), []);
  assert.deepEqual(findStructuredRecipes('text'), []);
  assert.equal(findStructuredRecipe(null), null);
});

test('stops looking after 200 nodes so a hostile page cannot stall the read', () => {
  const nodes = Array.from({ length: 300 }, (_, index) => ({ '@type': 'Thing', name: `node ${index}` }));
  nodes.push(recipe('Too far'));
  assert.deepEqual(findStructuredRecipes({ '@graph': nodes }), []);
});
