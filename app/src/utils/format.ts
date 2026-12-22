import type { EffectiveOffer, Product, StoreKey } from '../types';

export function formatArs(value: number): string {
  return '$' + Math.round(value).toLocaleString('es-AR');
}

export function normText(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function getEffectiveOffers(
  product: Product,
  usePlus: boolean,
  unitOnly: boolean
): EffectiveOffer[] {
  const list: EffectiveOffer[] = [];
  for (const o of product.offers) {
    if (unitOnly && o.unitQty > 1) continue;
    const usingPlus =
      usePlus && typeof o.plusPrice === 'number' && o.plusPrice > 0 && o.plusPrice < o.price;
    const effectivePrice = usingPlus ? (o.plusPrice as number) : o.price;
    const strikePrice = usingPlus
      ? o.price
      : o.oldPrice && o.oldPrice > effectivePrice
      ? o.oldPrice
      : null;
    list.push({
      ...o,
      usingPlus,
      effectivePrice,
      strikePrice,
    });
  }
  list.sort((a, b) => a.effectivePrice - b.effectivePrice);
  return list;
}

export function searchProducts(
  catalog: Product[],
  query: string,
  category: string,
  usePlus: boolean,
  unitOnly: boolean,
  limit = 80
): { items: Product[]; totalMatched: number } {
  const qNorm = normText(query);
  const tokens = qNorm ? qNorm.split(' ').filter(Boolean) : [];
  const isEanQuery = /^\d{7,14}$/.test(query.trim());

  const scored: { p: Product; score: number; bestPrice: number }[] = [];

  for (let i = 0; i < catalog.length; i++) {
    const p = catalog[i];
    if (category !== 'all' && p.cat !== category) continue;

    if (isEanQuery) {
      if (!p.ean.includes(query.trim())) continue;
    } else if (tokens.length > 0) {
      let allMatch = true;
      for (let t = 0; t < tokens.length; t++) {
        if (!p.searchStr.includes(tokens[t])) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
    }

    const eff = getEffectiveOffers(p, usePlus, unitOnly);
    if (eff.length === 0) continue;

    const bestPrice = eff[0].effectivePrice;
    let score = 0;
    if (tokens.length > 0) {
      // Favor exact word starts and multi-store availability
      const firstTok = tokens[0];
      if (p.searchStr.startsWith(firstTok)) score += 30;
      else if (p.searchStr.includes(' ' + firstTok)) score += 15;
      score += Math.min(eff.length, 6) * 4;
      if (p.img) score += 3;
    } else {
      // Default browse view: catalog is pre-ranked by multi-store & images
      score = -i;
    }

    scored.push({ p, score, bestPrice });
  }

  if (tokens.length > 0) {
    // When searching, sort by relevance tier then cheapest price
    scored.sort((a, b) => {
      const tierA = a.score >= 30 ? 1 : 0;
      const tierB = b.score >= 30 ? 1 : 0;
      if (tierA !== tierB) return tierB - tierA;
      return a.bestPrice - b.bestPrice;
    });
  }

  return {
    items: scored.slice(0, limit).map((x) => x.p),
    totalMatched: scored.length,
  };
}

export interface SingleStoreOption {
  store: StoreKey;
  total: number;
  coveredCount: number;
  totalChosenCount: number;
}

export interface CartTotals {
  splitTotal: number;
  worstTotal: number;
  savings: number;
  storeBreakdown: { store: StoreKey; subtotal: number; count: number }[];
  bestSingleStore: SingleStoreOption | null;
}

export function computeCartTotals(
  chosenItems: { product: Product; qty: number }[],
  usePlus: boolean,
  unitOnly: boolean
): CartTotals {
  let splitTotal = 0;
  let worstTotal = 0;
  const byStore = new Map<StoreKey, { subtotal: number; count: number }>();

  // Track single-store comparison across all chosen items
  const singleTotals = new Map<StoreKey, { total: number; covered: number }>();
  const allStores: StoreKey[] = [
    'la',
    'la_stella',
    'coope',
    'changomas',
    'diarco',
    'mb',
    'farmacity',
  ];
  for (const st of allStores) {
    singleTotals.set(st, { total: 0, covered: 0 });
  }

  for (const { product, qty } of chosenItems) {
    const eff = getEffectiveOffers(product, usePlus, unitOnly);
    if (eff.length === 0) continue;

    const best = eff[0];
    const worst = eff[eff.length - 1];
    splitTotal += best.effectivePrice * qty;
    worstTotal += worst.effectivePrice * qty;

    const prev = byStore.get(best.store) || { subtotal: 0, count: 0 };
    prev.subtotal += best.effectivePrice * qty;
    prev.count += qty;
    byStore.set(best.store, prev);

    // Best price per store for single-store total comparison
    const perStoreBest = new Map<StoreKey, number>();
    for (const o of eff) {
      const cur = perStoreBest.get(o.store);
      if (cur === undefined || o.effectivePrice < cur) {
        perStoreBest.set(o.store, o.effectivePrice);
      }
    }
    for (const [st, price] of perStoreBest.entries()) {
      const acc = singleTotals.get(st)!;
      acc.total += price * qty;
      acc.covered += 1;
    }
  }

  const storeBreakdown = Array.from(byStore.entries())
    .map(([store, v]) => ({ store, subtotal: v.subtotal, count: v.count }))
    .sort((a, b) => b.subtotal - a.subtotal);

  // Pick single store covering the maximum items (tie-break: lowest total)
  let bestSingleStore: SingleStoreOption | null = null;
  if (chosenItems.length >= 2) {
    const candidates = Array.from(singleTotals.entries())
      .filter(([, v]) => v.covered >= Math.ceil(chosenItems.length * 0.7))
      .sort((a, b) => {
        if (b[1].covered !== a[1].covered) return b[1].covered - a[1].covered;
        return a[1].total - b[1].total;
      });
    if (candidates.length > 0) {
      const [store, v] = candidates[0];
      bestSingleStore = {
        store,
        total: v.total,
        coveredCount: v.covered,
        totalChosenCount: chosenItems.length,
      };
    }
  }

  return {
    splitTotal,
    worstTotal,
    savings: Math.max(0, worstTotal - splitTotal),
    storeBreakdown,
    bestSingleStore,
  };
}
