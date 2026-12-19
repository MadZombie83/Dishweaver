import type { StoredRecipe } from "./local-store";

/** Snapshot and mutation share a database transaction. One revision per recipe. */
export type SyncChange = {
  id: string;
  revision: string;
  at: number;
  deleted: boolean;
  title?: string;
  recipe?: StoredRecipe;
};
export type SyncReceipt = Pick<SyncChange, "id" | "revision">;
export interface SyncJournal {
  list(): Promise<SyncChange[]>;
  read(ids: string[]): Promise<SyncChange[]>;
  track(ids: string[]): Promise<void>;
  acknowledge(receipts: SyncReceipt[]): Promise<void>;
}
