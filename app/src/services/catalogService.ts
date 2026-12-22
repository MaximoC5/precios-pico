import { Network } from '@capacitor/network';
import { gunzipSync, strFromU8 } from 'fflate';
import { CATEGORY_LABELS, REMOTE_BASE_URL } from '../data/stores';
import type {
  CatalogManifest,
  EnrichmentRecord,
  Offer,
  Product,
  RawCatalogPayload,
} from '../types';
import { normText } from '../utils/format';
import {
  loadAllEnrichments,
  loadStoredCatalog,
  saveStoredCatalog,
} from './storage';

export interface HydratedCatalog {
  manifest: CatalogManifest;
  products: Product[];
  byEan: Map<string, Product>;
  enrichments: Map<string, EnrichmentRecord>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function applyEnrichmentToProduct(
  product: Product,
  enr: EnrichmentRecord | undefined
): Product {
  if (!enr) return product;
  let changed = false;
  let img = product.img;
  if (enr.img && !img) {
    img = enr.img;
    changed = true;
  }

  let offers = product.offers;
  const freshOffer = Date.now() - enr.checkedAt < DAY_MS;

  if (freshOffer && enr.cmPrice && enr.cmPrice > 0) {
    const idx = offers.findIndex((o) => o.store === 'changomas' && o.unitQty === 1);
    if (idx !== -1 && enr.cmPrice < offers[idx].price) {
      offers = offers.slice();
      offers[idx] = {
        ...offers[idx],
        oldPrice: enr.cmOldPrice || offers[idx].price,
        price: enr.cmPrice,
        promoTag: enr.cmPromoTag || offers[idx].promoTag || 'Oferta',
      };
      changed = true;
    }
  }

  if (freshOffer && enr.laPlusPrice && enr.laPlusPrice > 0) {
    let copied = false;
    for (let i = 0; i < offers.length; i++) {
      const o = offers[i];
      if ((o.store === 'la' || o.store === 'la_stella') && o.unitQty === 1) {
        if (enr.laPlusPrice < o.price && (!o.plusPrice || enr.laPlusPrice < o.plusPrice)) {
          if (!copied) {
            offers = offers.slice();
            copied = true;
          }
          offers[i] = {
            ...o,
            plusPrice: enr.laPlusPrice,
            promoTag: enr.laPlusTag || o.promoTag || 'PLUS',
          };
          changed = true;
        }
      }
    }
  }

  if (!changed) return product;
  return { ...product, img, offers };
}

function hydrateFromGz(
  gzBytes: Uint8Array,
  manifest: CatalogManifest,
  enrichments: Map<string, EnrichmentRecord>
): HydratedCatalog {
  const jsonStr = strFromU8(gunzipSync(gzBytes));
  const payload = JSON.parse(jsonStr) as RawCatalogPayload;

  const products: Product[] = new Array(payload.items.length);
  const byEan = new Map<string, Product>();

  for (let i = 0; i < payload.items.length; i++) {
    const [ean, name, brand, cat, img, ref, rawOffers] = payload.items[i];
    const offers: Offer[] = rawOffers.map(
      ([store, price, oldPrice, plusPrice, unitQty, bultoTotal, promoTag]) => ({
        store,
        price,
        oldPrice: oldPrice || undefined,
        plusPrice: plusPrice || undefined,
        unitQty: unitQty || 1,
        bultoTotal: bultoTotal || undefined,
        promoTag: promoTag || undefined,
      })
    );

    const catLabel = CATEGORY_LABELS[cat] || '';
    const baseProd: Product = {
      ean,
      name,
      brand,
      cat,
      img,
      ref,
      offers,
      searchStr: normText(`${name} ${brand} ${catLabel} ${ean}`),
    };

    const hydrated = applyEnrichmentToProduct(baseProd, enrichments.get(ean));
    products[i] = hydrated;
    byEan.set(ean, hydrated);
  }

  return {
    manifest: {
      ...manifest,
      date: payload.date || manifest.date,
      displayDate: payload.displayDate || manifest.displayDate,
      sourceDates: payload.sourceDates || manifest.sourceDates,
    },
    products,
    byEan,
    enrichments,
  };
}

async function loadBundledSnapshot(): Promise<{
  manifest: CatalogManifest;
  gzBytes: Uint8Array;
}> {
  const [mResp, gResp] = await Promise.all([
    fetch('./data/manifest.json'),
    fetch('./data/catalog.json.gz'),
  ]);
  if (!mResp.ok || !gResp.ok) {
    throw new Error('No se encontró el catálogo offline inicial.');
  }
  const manifest = (await mResp.json()) as CatalogManifest;
  const gzBytes = new Uint8Array(await gResp.arrayBuffer());
  return { manifest, gzBytes };
}

export async function loadInitialCatalog(): Promise<HydratedCatalog> {
  const enrichments = await loadAllEnrichments();
  const [stored, bundled] = await Promise.all([
    loadStoredCatalog(),
    loadBundledSnapshot().catch(() => null),
  ]);

  if (stored && bundled) {
    // Use whichever snapshot has the newer generatedAt / date
    const storedTime = Date.parse(stored.manifest.generatedAt || stored.manifest.date || '0') || 0;
    const bundledTime = Date.parse(bundled.manifest.generatedAt || bundled.manifest.date || '0') || 0;
    if (storedTime >= bundledTime) {
      try {
        return hydrateFromGz(stored.gzBytes, stored.manifest, enrichments);
      } catch {
        // Fallback to bundled if stored blob is corrupt
      }
    }
    await saveStoredCatalog(bundled.manifest, bundled.gzBytes).catch(() => {});
    return hydrateFromGz(bundled.gzBytes, bundled.manifest, enrichments);
  }

  if (stored) {
    return hydrateFromGz(stored.gzBytes, stored.manifest, enrichments);
  }

  if (bundled) {
    await saveStoredCatalog(bundled.manifest, bundled.gzBytes).catch(() => {});
    return hydrateFromGz(bundled.gzBytes, bundled.manifest, enrichments);
  }

  throw new Error('No se pudo cargar ningún catálogo local.');
}

export type SyncResult =
  | { status: 'updated'; catalog: HydratedCatalog }
  | { status: 'up-to-date' }
  | { status: 'skipped-offline' }
  | { status: 'skipped-wifi-only' }
  | { status: 'error'; message: string };

export async function syncRemoteCatalog(
  currentHash: string,
  options: { force?: boolean; wifiOnly?: boolean } = {}
): Promise<SyncResult> {
  try {
    const net = await Network.getStatus();
    if (!net.connected) {
      return { status: 'skipped-offline' };
    }
    if (!options.force && options.wifiOnly && net.connectionType !== 'wifi') {
      return { status: 'skipped-wifi-only' };
    }
  } catch {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { status: 'skipped-offline' };
    }
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    const mResp = await fetch(`${REMOTE_BASE_URL}/manifest.json?t=${Date.now()}`, {
      cache: 'no-store',
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!mResp.ok) {
      return { status: 'error', message: `HTTP ${mResp.status}` };
    }
    const remoteManifest = (await mResp.json()) as CatalogManifest;
    if (!options.force && remoteManifest.hash === currentHash) {
      return { status: 'up-to-date' };
    }

    const gCtrl = new AbortController();
    const gTimer = setTimeout(() => gCtrl.abort(), 35000);
    const gResp = await fetch(
      `${REMOTE_BASE_URL}/${remoteManifest.catalogFile}?h=${remoteManifest.hash}`,
      { cache: 'no-store', signal: gCtrl.signal }
    );
    clearTimeout(gTimer);
    if (!gResp.ok) {
      return { status: 'error', message: `Error bajando catálogo (${gResp.status})` };
    }

    const gzBytes = new Uint8Array(await gResp.arrayBuffer());
    const enrichments = await loadAllEnrichments();
    // Validate decompression before replacing local snapshot atomically
    const hydrated = hydrateFromGz(gzBytes, remoteManifest, enrichments);
    await saveStoredCatalog(remoteManifest, gzBytes);
    return { status: 'updated', catalog: hydrated };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Sin conexión con el servidor de precios',
    };
  }
}

export function isCatalogStale(dateIso: string): boolean {
  const ts = Date.parse(dateIso);
  if (!ts) return false;
  return Date.now() - ts > 72 * 60 * 60 * 1000;
}
