import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Network } from '@capacitor/network';
import type { EnrichmentRecord, Product } from '../types';
import { saveEnrichment } from './storage';

const DAY_MS = 24 * 60 * 60 * 1000;
const inFlight = new Set<string>();

function resizeVtexUrl(url: string): string {
  if (!url || !url.includes('vteximg.com.br/arquivos/ids/')) return url;
  return url.replace(/(\/arquivos\/ids\/\d+)\//, '$1-220-220/');
}

function parseArsText(txt: string): number {
  const s = (txt || '').replace(/[^0-9.,]/g, '').trim();
  if (!s) return 0;
  if (s.includes(',') && s.includes('.')) {
    return Math.round(parseFloat(s.replace(/\./g, '').replace(',', '.')) || 0);
  }
  if (s.includes(',')) {
    return Math.round(parseFloat(s.replace(',', '.')) || 0);
  }
  return Math.round(parseFloat(s.replace(/\./g, '')) || 0);
}

async function queryMasOnlineVtex(ean: string): Promise<{
  img?: string;
  price?: number;
  oldPrice?: number;
  promoTag?: string;
} | null> {
  if (!Capacitor.isNativePlatform()) {
    // Avoid CORS console errors in pure web preview; runs natively via OkHttp on Android APK
    return null;
  }
  try {
    const res = await CapacitorHttp.get({
      url: `https://www.masonline.com.ar/api/catalog_system/pub/products/search?fq=alternateIds_Ean:${encodeURIComponent(
        ean
      )}`,
      connectTimeout: 2600,
      readTimeout: 2800,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) PreciosPico/1.0',
      },
    });
    if (res.status < 200 || res.status >= 300) return null;
    const arr = Array.isArray(res.data)
      ? res.data
      : typeof res.data === 'string'
      ? JSON.parse(res.data)
      : [];
    if (!arr || arr.length === 0) return null;
    const item = arr[0]?.items?.[0];
    if (!item) return null;
    const rawImg = item.images?.[0]?.imageUrl || '';
    const img = resizeVtexUrl(rawImg);
    const co = item.sellers?.[0]?.commertialOffer;
    const price = Math.round(Number(co?.Price || 0));
    const listPrice = Math.round(Number(co?.ListPrice || 0));
    return {
      img: img || undefined,
      price: price > 0 ? price : undefined,
      oldPrice: listPrice > price ? listPrice : undefined,
      promoTag: listPrice > price ? 'Oferta' : undefined,
    };
  } catch {
    return null;
  }
}

async function queryLaAnonimaPlus(product: Product): Promise<{
  img?: string;
  plusPrice?: number;
  plusTag?: string;
} | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const hasLa = product.offers.some((o) => o.store === 'la' || o.store === 'la_stella');
  if (!hasLa) return null;
  // Build a focused short query (first 3 significant words)
  const q = product.name
    .replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .join(' ');
  if (q.length < 3) return null;

  try {
    const res = await CapacitorHttp.get({
      url: `https://www.laanonima.com.ar/buscar/${encodeURIComponent(q)}/`,
      connectTimeout: 2600,
      readTimeout: 3200,
      headers: {
        Cookie: 'Codigo-Postal=6360',
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) PreciosPico/1.0',
      },
    });
    if (res.status !== 200 || typeof res.data !== 'string') return null;
    const html = res.data;
    // Fast regex scan for a matching producto-item containing div.precio.plus
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const cards = Array.from(doc.querySelectorAll('div.producto-item'));
    const targetTokens = product.searchStr.split(' ').filter((w) => w.length > 2);

    for (const card of cards) {
      const a = card.querySelector('a[data-nombre]');
      const cardName = (a?.getAttribute('data-nombre') || '').toLowerCase();
      if (!cardName) continue;
      const normCard = cardName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      let hits = 0;
      for (const t of targetTokens) {
        if (normCard.includes(t)) hits++;
      }
      if (hits / Math.max(targetTokens.length, 1) < 0.65) continue;

      const plusEl = card.querySelector('div.precio.plus');
      const plusPrice = plusEl ? parseArsText(plusEl.textContent || '') : 0;
      const imgEl = card.querySelector('img');
      let img = imgEl?.getAttribute('data-src') || imgEl?.getAttribute('src') || '';
      if (img.startsWith('//')) img = 'https:' + img;
      if (img.includes('placeholder') || img.includes('sin-imagen')) img = '';

      const promoEl = card.querySelector('.promocion-plus');
      let plusTag = 'PLUS';
      if (promoEl) {
        const cls = promoEl.className.toLowerCase();
        const mp = cls.match(/promocion(\d{1,2})-?off/);
        const mx = cls.match(/promocion(\d)x(\d)/);
        if (mp) plusTag = `${mp[1]}% PLUS`;
        else if (mx) plusTag = `${mx[1]}x${mx[2]} PLUS`;
      }

      if (plusPrice > 0 || img) {
        return {
          img: img || undefined,
          plusPrice: plusPrice > 0 ? plusPrice : undefined,
          plusTag,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Layer 2 on-demand enrichment: quietly enriches up to 6 visible products
 * (or a single scanned product) when online, caching results locally.
 */
export async function enrichProductsOnDemand(
  products: Product[],
  enrichments: Map<string, EnrichmentRecord>,
  onEnriched: (rec: EnrichmentRecord) => void,
  maxItems = 6
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    const net = await Network.getStatus();
    if (!net.connected) return;
  } catch {
    return;
  }

  const now = Date.now();
  const queue: Product[] = [];

  for (const p of products) {
    if (queue.length >= maxItems) break;
    if (!/^\d{8,14}$/.test(p.ean)) continue;
    if (inFlight.has(p.ean)) continue;
    const prev = enrichments.get(p.ean);
    const needsCheck = !prev || now - prev.checkedAt > DAY_MS;
    const needsImg = !p.img && (!prev || !prev.img);
    if (needsCheck || needsImg) {
      queue.push(p);
    }
  }

  if (queue.length === 0) return;

  // Run with bounded concurrency = 2 so the phone stays snappy
  let cursor = 0;
  const worker = async () => {
    while (cursor < queue.length) {
      const p = queue[cursor++];
      inFlight.add(p.ean);
      try {
        const prev = enrichments.get(p.ean);
        const vtex = await queryMasOnlineVtex(p.ean);

        let laRes: { img?: string; plusPrice?: number; plusTag?: string } | null = null;
        const alreadyHasPlus = p.offers.some((o) => o.plusPrice && o.plusPrice > 0);
        if (!alreadyHasPlus) {
          laRes = await queryLaAnonimaPlus(p);
        }

        const rec: EnrichmentRecord = {
          ean: p.ean,
          img: vtex?.img || laRes?.img || prev?.img || p.img || undefined,
          cmPrice: vtex?.price || prev?.cmPrice,
          cmOldPrice: vtex?.oldPrice || prev?.cmOldPrice,
          cmPromoTag: vtex?.promoTag || prev?.cmPromoTag,
          laPlusPrice: laRes?.plusPrice || prev?.laPlusPrice,
          laPlusTag: laRes?.plusTag || prev?.laPlusTag,
          checkedAt: Date.now(),
        };

        enrichments.set(p.ean, rec);
        await saveEnrichment(rec);

        if (vtex?.img || vtex?.price || laRes?.plusPrice || laRes?.img) {
          onEnriched(rec);
        }
      } finally {
        inFlight.delete(p.ean);
      }
    }
  };

  await Promise.all([worker(), worker()]);
}
