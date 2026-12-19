import { fccDraft } from './fcc.ts';
import { loadCategories, mergeCategories, saveCategories } from './categories.ts';
import {
  applyPull, applyPushResults, queueRecipe, pullRequest, pendingCount, summarize,
  type FccSyncState, type FccPending, type PullResponse, type PushResult, type SyncSummary,
} from './fcc-sync.ts';
import type { StoredRecipe } from './local-store.ts';
import type { Recipe } from './recipe.ts';
import type { SyncJournal } from './sync-journal.ts';

export interface SyncStorage {
  load(): FccSyncState;
  save(state: FccSyncState): void;
  list(): Promise<StoredRecipe[]>;
  write(recipe: Recipe & { id: string }): Promise<unknown>;
  remove(id: string): Promise<unknown>;
  journal?: SyncJournal;
  request<T>(url: string, token: string, path: string, body: unknown): Promise<T>;
}

/** A single worker; server receipts acknowledge only the database revision actually sent. */
export function createSyncWorker(io: SyncStorage) {
  let inFlight: Promise<SyncSummary> | null = null;
  let again = false;

  async function pass(): Promise<SyncSummary> {
    const pairing = io.load().pairing;
    if (!pairing) throw new Error('Pair with Family Command Center first.');
    const current = () => {
      const state = io.load();
      if (state.pairing?.token !== pairing.token || state.pairing.url !== pairing.url) throw new Error('The connection changed. Sync stopped.');
      return state;
    };
    const update = (change: (state: FccSyncState) => FccSyncState) => io.save(change(current()));
    const request = <T>(path: string, body: unknown) => io.request<T>(pairing.url, pairing.token, path, body);

    async function stageJournal(): Promise<void> {
      if (!io.journal) return;
      const receipts = Object.entries(current().settled ?? {}).map(([id, revision]) => ({ id, revision }));
      await io.journal.acknowledge(receipts);
      const changes = await io.journal.list();
      update(state => {
        const pending = { ...state.pending };
        const settled = { ...state.settled };
        let conflicts = [...state.conflicts];
        for (const receipt of receipts) if (settled[receipt.id] === receipt.revision) delete settled[receipt.id];
        for (const change of changes) {
          if (settled[change.id] === change.revision || pending[change.id]?.journalRevision === change.revision) continue;
          const previous = pending[change.id];
          const known = state.known[change.id];
          if (previous?.journalRevision) conflicts = conflicts.filter(conflict => conflict.externalId !== change.id);
          const at = Math.max(change.at, (previous?.updatedAt ?? 0) + 1, (known?.phoneUpdatedAt ?? 0) + 1);
          pending[change.id] = {
            externalId: change.id, journalRevision: change.revision, title: change.title,
            updatedAt: at, deletedAt: change.deleted ? at : null,
            adoptRecipeId: known?.recipeId ?? previous?.adoptRecipeId,
            knownVersion: known?.version ?? previous?.knownVersion,
            // Preserve a conflict decision while migrating an older outbox.
            force: previous && !previous.journalRevision ? previous.force : undefined,
          };
        }
        return { ...state, pending, settled, conflicts };
      });
    }

    // Legacy in-memory fixtures retain the older restoration path. Production
    // uses transactional guarded writes, which cannot overwrite a local journal.
    async function preservePending(id: string): Promise<void> {
      if (io.journal) { await stageJournal(); return; }
      for (let i = 0; i < 20; i++) {
        const pending = current().pending[id];
        if (!pending) return;
        if (pending.deletedAt) await io.remove(id);
        else if (pending.localRecipe) await io.write(pending.localRecipe);
        else return;
        if (JSON.stringify(current().pending[id]) === JSON.stringify(pending)) return;
      }
      throw new Error('Recipes are still being edited. Sync again when finished.');
    }

    let pushed = 0, pulled = 0;
    const posted = new Map<string, string | undefined>();
    try {
      const library = await io.list();
      if (io.journal) {
        const state = current();
        const ids = new Set([
          ...Object.values(state.pending).filter(item => !item.journalRevision).map(item => item.externalId),
          ...library.filter(recipe => !state.known[recipe.id] && !state.pending[recipe.id]).map(recipe => recipe.id),
        ]);
        const all = [...ids];
        for (let i = 0; i < all.length; i += 100) await io.journal.track(all.slice(i, i + 100));
        await stageJournal();
      } else {
        update(state => {
          for (const recipe of library) if (!state.known[recipe.id] && !state.pending[recipe.id]) state = queueRecipe(state, recipe, fccDraft(recipe).draft);
          return state;
        });
      }
      const snapshot = current();
      const items = Object.values(snapshot.pending).filter(item => !snapshot.conflicts.some(conflict => conflict.externalId === item.externalId));
      for (let i = 0; i < items.length; i += 10) {
        const selected = items.slice(i, i + 10);
        const changes = io.journal ? await io.journal.read(selected.map(item => item.externalId)) : [];
        const byId = new Map(changes.map(change => [change.id, change]));
        const batch: FccPending[] = [];
        for (const item of selected) {
          if (!item.journalRevision) { batch.push(item); continue; }
          const change = byId.get(item.externalId);
          if (!change || change.revision !== item.journalRevision) { again = true; continue; }
          if (!change.deleted && !change.recipe) throw new Error('A saved sync snapshot is missing. Your cookbook has not been removed.');
          batch.push({ ...item, draft: change.recipe ? fccDraft(change.recipe).draft : undefined });
        }
        if (!batch.length) continue;
        const recipes = batch.map(({ localRecipe: _local, journalRevision: _revision, title: _title, ...item }) => item);
        const response = await request<{ results: PushResult[] }>('/api/reelcipe/push', { recipes });
        update(state => applyPushResults(state, response.results, Date.now(), batch));
        for (const item of batch) posted.set(item.externalId, item.journalRevision);
        pushed += response.results.filter(result => ['created', 'updated', 'adopted', 'deleted', 'kept'].includes(result.status)).length;
        await stageJournal();
      }
      for (let page = 0; page < 1000; page++) {
        const requested = pullRequest(current());
        const response = await request<PullResponse>('/api/reelcipe/pull', requested);
        const fragments: PullResponse[] = [
          ...(response.deleted ?? []).map(deleted => ({ ...response, recipes: [], deleted: [deleted] })),
          ...response.recipes.map(recipe => ({ ...response, recipes: [recipe], deleted: [] })),
        ];
        for (const fragment of fragments) {
          const local = await io.list();
          const applied = applyPull(current(), fragment, local);
          for (const recipe of applied.saves) {
            if (current().pending[recipe.id]) continue;
            const written = await io.write(recipe);
            await preservePending(recipe.id);
            if (written !== false) pulled++;
          }
          for (const id of applied.removes) {
            if (current().pending[id]) continue;
            if (local.some(recipe => recipe.id === id)) await io.remove(id);
            await preservePending(id);
          }
          update(state => {
            const result = applyPull(state, fragment, local, { newId: () => applied.saves[0]?.id ?? crypto.randomUUID() }).state;
            return { ...state, known: result.known, conflicts: result.conflicts };
          });
        }
        update(state => ({ ...state, cursor: state.cursor === requested.since ? response.cursor : state.cursor, plan: response.meals ?? state.plan }));
        // The household's category names join this phone's list, so both offer
        // the same shelves and a recipe does not change category on the way over.
        if (response.categories?.length) saveCategories(mergeCategories([...loadCategories(), ...response.categories]));
        if (!response.hasMore) break;
        if (response.cursor === requested.since) throw new Error('The server returned a repeated sync page. Update FCC and try again.');
        if (page === 999) throw new Error('More recipes remain. Sync again to continue.');
      }
      await stageJournal();
      const latest = current();
      if (io.journal && Object.values(latest.pending).some(item => item.journalRevision && item.journalRevision !== posted.get(item.externalId) && !latest.conflicts.some(c => c.externalId === item.externalId))) again = true;
      update(state => ({ ...state, lastSyncAt: Date.now(), lastError: '', lastSummary: `${pushed} sent · ${pulled} received · ${pendingCount(state)} waiting` }));
      return summarize(current(), pushed, pulled);
    } catch (error) {
      const latest = io.load();
      if (latest.pairing?.token === pairing.token && latest.pairing.url === pairing.url) update(state => ({ ...state, lastError: error instanceof Error ? error.message : 'The sync did not finish.' }));
      throw error;
    }
  }

  function sync(): Promise<SyncSummary> {
    if (inFlight) { again = true; return inFlight; }
    inFlight = (async () => {
      let result: SyncSummary;
      do { again = false; result = await pass(); } while (again);
      return result;
    })().finally(() => { inFlight = null; });
    return inFlight;
  }
  return { sync };
}
