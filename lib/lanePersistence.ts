// Persist lanes across page refresh.
//
// Lane assets are held in memory as File objects with blob: URLs, which do not
// survive a reload. We store:
//   - a small JSON snapshot of lane structure + asset metadata in localStorage
//   - the actual file bytes (Blobs) in IndexedDB, keyed by asset id
// and rebuild Files + object URLs on load.
//
// Limitations (documented, intentional):
//   - Folder-based HTML / EDM assets (folderName set) reference multiple linked
//     files that cannot be rebuilt from a single File, so they are NOT persisted;
//     their lane is restored empty.
//   - type "url" assets are restored directly from the stored URL.

import type { LaneData, FileAsset } from "@/components/ComparisonTool";

const META_KEY = "paps-lane-state-v1";
const DB_NAME = "paps-lanes";
const DB_VERSION = 1;
const STORE = "files";

type PersistedAsset = {
  id: string;
  type: FileAsset["type"];
  ext: string;
  displayName?: string;
  // for type === "url"
  url?: string;
  // for file-backed assets stored in IndexedDB
  fileName?: string;
  fileType?: string;
};

type PersistedLane = {
  id: string;
  label: string;
  initialViewport?: { w: number; h: number } | null;
  asset: PersistedAsset | null;
};

type PersistedState = {
  lanes: PersistedLane[];
  viewMode?: string;
};

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

// An asset is restorable from its own File bytes only when it has a File and is
// not a multi-file folder asset.
function isFileRestorable(asset: FileAsset): boolean {
  return asset.file != null && !asset.folderName;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(db: IDBDatabase, key: string, blob: Blob): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function idbGet(db: IDBDatabase, key: string): Promise<Blob | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as Blob | undefined);
    req.onerror = () => reject(req.error);
  });
}

function idbAllKeys(db: IDBDatabase): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAllKeys();
    req.onsuccess = () => resolve((req.result as IDBValidKey[]).map(String));
    req.onerror = () => reject(req.error);
  });
}

function idbDelete(db: IDBDatabase, keys: string[]): Promise<void> {
  if (keys.length === 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    keys.forEach((k) => store.delete(k));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Persist the current lanes. Safe to call often; errors are swallowed. */
export async function saveLanes(lanes: LaneData[], viewMode: string): Promise<void> {
  if (!isBrowser()) return;
  try {
    const db = await openDB();
    const keepKeys = new Set<string>();

    const persistedLanes: PersistedLane[] = [];
    for (const lane of lanes) {
      let asset: PersistedAsset | null = null;
      if (lane.asset) {
        const a = lane.asset;
        if (a.type === "url") {
          asset = { id: a.id, type: "url", ext: a.ext, displayName: a.displayName, url: a.url };
        } else if (isFileRestorable(a) && a.file) {
          await idbPut(db, a.id, a.file);
          keepKeys.add(a.id);
          asset = {
            id: a.id,
            type: a.type,
            ext: a.ext,
            displayName: a.displayName,
            fileName: a.file.name,
            fileType: a.file.type,
          };
        }
        // folder-based / unrestorable assets fall through as null
      }
      persistedLanes.push({
        id: lane.id,
        label: lane.label,
        initialViewport: lane.initialViewport ?? null,
        asset,
      });
    }

    // Prune any stored blobs no longer referenced.
    const existing = await idbAllKeys(db);
    const stale = existing.filter((k) => !keepKeys.has(k));
    await idbDelete(db, stale);

    const state: PersistedState = { lanes: persistedLanes, viewMode };
    localStorage.setItem(META_KEY, JSON.stringify(state));
    db.close();
  } catch {
    /* persistence is best-effort */
  }
}

export type RestoredState = { lanes: LaneData[]; viewMode?: string } | null;

/** Rebuild lanes saved by a previous session, or null if none/failed. */
export async function loadLanes(): Promise<RestoredState> {
  if (!isBrowser()) return null;
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return null;
    const state = JSON.parse(raw) as PersistedState;
    if (!state?.lanes?.length) return null;

    const db = await openDB();
    const lanes: LaneData[] = [];
    for (const pl of state.lanes) {
      let asset: FileAsset | null = null;
      if (pl.asset) {
        const pa = pl.asset;
        if (pa.type === "url" && pa.url) {
          asset = { id: pa.id, file: null, url: pa.url, type: "url", ext: pa.ext, displayName: pa.displayName };
        } else if (pa.fileName) {
          const blob = await idbGet(db, pa.id);
          if (blob) {
            const file = new File([blob], pa.fileName, { type: pa.fileType || blob.type });
            asset = {
              id: pa.id,
              file,
              url: URL.createObjectURL(file),
              type: pa.type,
              ext: pa.ext,
              displayName: pa.displayName,
            };
          }
        }
      }
      lanes.push({ id: pl.id, label: pl.label, initialViewport: pl.initialViewport ?? null, asset });
    }
    db.close();
    return { lanes, viewMode: state.viewMode };
  } catch {
    return null;
  }
}

/** Wipe all persisted lane state (used by the full-reset actions). */
export async function clearPersistedLanes(): Promise<void> {
  if (!isBrowser()) return;
  try {
    localStorage.removeItem(META_KEY);
    const db = await openDB();
    const keys = await idbAllKeys(db);
    await idbDelete(db, keys);
    db.close();
  } catch {
    /* ignore */
  }
}
