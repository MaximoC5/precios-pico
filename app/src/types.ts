export type StoreKey =
  | 'la'
  | 'la_stella'
  | 'coope'
  | 'changomas'
  | 'diarco'
  | 'mb'
  | 'farmacity';

export interface Offer {
  store: StoreKey;
  price: number;
  oldPrice?: number;
  plusPrice?: number;
  unitQty: number;
  bultoTotal?: number;
  promoTag?: string;
}

export interface EffectiveOffer extends Offer {
  usingPlus: boolean;
  effectivePrice: number;
  strikePrice: number | null;
}

export interface Product {
  ean: string;
  name: string;
  brand: string;
  cat: string;
  img: string;
  ref: string;
  offers: Offer[];
  /** Pre-normalized lowercase string without accents for instant search */
  searchStr: string;
}

export interface CatalogManifest {
  version: number;
  hash: string;
  date: string;
  displayDate: string;
  generatedAt: string;
  sourceDates: Record<string, string>;
  productCount: number;
  plusCount: number;
  imageCount: number;
  storeCounts?: Record<string, number>;
  catalogFile: string;
  catalogSizeBytes: number;
}

export type RawOfferTuple = [
  StoreKey,
  number, // price
  number, // oldPrice
  number, // plusPrice
  number, // unitQty
  number, // bultoTotal
  string  // promoTag
];

export type RawProductTuple = [
  string,          // ean
  string,          // name
  string,          // brand
  string,          // cat
  string,          // img
  string,          // ref ($/kg or $/L)
  RawOfferTuple[]  // offers
];

export interface RawCatalogPayload {
  v: number;
  date: string;
  displayDate: string;
  generatedAt: string;
  sourceDates: Record<string, string>;
  items: RawProductTuple[];
}

export interface EnrichmentRecord {
  ean: string;
  img?: string;
  cmPrice?: number;
  cmOldPrice?: number;
  cmPromoTag?: string;
  laPlusPrice?: number;
  laPlusTag?: string;
  checkedAt: number;
}

export interface CartFolder {
  id: string;
  query: string;
  chosenEan: string | null;
  qty: number;
  open: boolean;
}

export interface UserPreferences {
  defaultUsePlus: boolean;
  defaultUnitOnly: boolean;
  largeText: boolean;
  wifiOnlySync: boolean;
}
