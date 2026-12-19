// Extend simulated Capacitor services with the production journal contract.
// Real transaction rollback is tested with IndexedDB and Android instrumentation.
export function installNativeJournalMock() {
  const changes = new Map();
  const change = (id, recipe) => changes.set(id, { id, revision: crypto.randomUUID(), at: Date.now(), deleted: !recipe, title: recipe?.title, ...(recipe ? { recipe: structuredClone(recipe) } : {}) });
  window.testJournalCall = (method, options = {}, recipes = []) => {
    if (method === 'readSyncChanges') return { handled: true, value: { changes: [...changes.values()].filter(row => !options.ids || options.ids.includes(row.id)).map(row => { const { recipe, ...metadata } = row; return options.ids ? structuredClone(row) : metadata; }) } };
    if (method === 'trackSyncChanges') { for (const id of options.ids) if (!changes.has(id)) change(id, recipes.find(row => row.id === id)); return { handled: true, value: {} }; }
    if (method === 'acknowledgeSyncChanges') { for (const row of options.receipts) if (changes.get(row.id)?.revision === row.revision) changes.delete(row.id); return { handled: true, value: {} }; }
    if (method === 'save' || method === 'remove') {
      const id = options.recipe?.id || options.id;
      if (options.guardPending && changes.has(id)) return { handled: true, value: { skipped: true, recipe: options.recipe } };
      if (options.trackSync) change(id, method === 'save' ? options.recipe : undefined);
    }
    return { handled: false };
  };
}
