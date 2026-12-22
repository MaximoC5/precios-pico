import { Preferences } from '@capacitor/preferences';
import type {
  CartFolder,
  CatalogManifest,
  EnrichmentRecord,
  UserPreferences,
} from '../types';

const DB_NAME = 'precios-pico-db';
const DB_VERSION = 1;
const STORE_CATALOG = 'catalog';
const STORE_ENRICHMENTS = 'enrichments';

const PREF_CART_KEY = 'pp_cart_folders_v1';
const PREF_SETTINGS_KEY = 'pp_user_prefs_v1';

export const DEFAULT_PREFS: UserPreferences = {
  defaultUsePlus: true,
  defaultUnitOnly: false,
  largeText: false,
  wifiOnlySync: false,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CATALOG)) {
        db.createObjectStore(STORE_CATALOG, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ENRICHMENTS)) {
        db.createObjectStore(STORE_ENRICHMENTS, { keyPath: 'ean' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export interface StoredCatalogBlob {
  id: 'current';
  manifest: CatalogManifest;
  gzBytes: Uint8Array;
}

export async function loadStoredCatalog(): Promise<StoredCatalogBlob | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CATALOG, 'readonly');
      const req = tx.objectStore(STORE_CATALOG).get('current');
      req.onsuccess = () => resolve((req.result as StoredCatalogBlob) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveStoredCatalog(
  manifest: CatalogManifest,
  gzBytes: Uint8Array
): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CATALOG, 'readwrite');
    tx.objectStore(STORE_CATALOG).put({
      id: 'current',
      manifest,
      gzBytes,
    } satisfies StoredCatalogBlob);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllEnrichments(): Promise<Map<string, EnrichmentRecord>> {
  const map = new Map<string, EnrichmentRecord>();
  try {
    const db = await openDb();
    const rows = await new Promise<EnrichmentRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_ENRICHMENTS, 'readonly');
      const req = tx.objectStore(STORE_ENRICHMENTS).getAll();
      req.onsuccess = () => resolve((req.result as EnrichmentRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    for (const r of rows) {
      map.set(r.ean, r);
    }
  } catch {
    // Ignore storage read error
  }
  return map;
}

export async function saveEnrichment(rec: EnrichmentRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ENRICHMENTS, 'readwrite');
      tx.objectStore(STORE_ENRICHMENTS).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Best-effort cache write
  }
}

export async function clearAllEnrichments(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ENRICHMENTS, 'readwrite');
      tx.objectStore(STORE_ENRICHMENTS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function loadPreferences(): Promise<UserPreferences> {
  try {
    const { value } = await Preferences.get({ key: PREF_SETTINGS_KEY });
    if (value) {
      return { ...DEFAULT_PREFS, ...JSON.parse(value) };
    }
  } catch {
    // Fallback to localStorage
    try {
      const raw = localStorage.getItem(PREF_SETTINGS_KEY);
      if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
    } catch {
      // Ignore
    }
  }
  return { ...DEFAULT_PREFS };
}

export async function savePreferences(prefs: UserPreferences): Promise<void> {
  const serialized = JSON.stringify(prefs);
  try {
    await Preferences.set({ key: PREF_SETTINGS_KEY, value: serialized });
  } catch {
    // Ignore
  }
  try {
    localStorage.setItem(PREF_SETTINGS_KEY, serialized);
  } catch {
    // Ignore
  }
}

export async function loadCartFolders(): Promise<CartFolder[]> {
  try {
    const { value } = await Preferences.get({ key: PREF_CART_KEY });
    if (value) {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    try {
      const raw = localStorage.getItem(PREF_CART_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore
    }
  }
  return [];
}

export async function saveCartFolders(folders: CartFolder[]): Promise<void> {
  const serialized = JSON.stringify(folders);
  try {
    await Preferences.set({ key: PREF_CART_KEY, value: serialized });
  } catch {
    // Ignore
  }
  try {
    localStorage.setItem(PREF_CART_KEY, serialized);
  } catch {
    // Ignore
  }
}
