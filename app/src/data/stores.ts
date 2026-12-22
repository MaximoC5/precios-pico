import type { StoreKey } from '../types';

export interface StoreMeta {
  key: StoreKey;
  name: string;
  shortName: string;
  cssClass: string;
  branchShort: string;
  defaultBranch: string;
  address: string;
  mapsQuery: string;
  iconSrc: string;
  fullSrc?: string;
}

export const STORES: Record<StoreKey, StoreMeta> = {
  la: {
    key: 'la',
    name: 'La Anónima',
    shortName: 'La Anónima (C. 7)',
    cssClass: 'la',
    branchShort: 'Calle 7 N° 1064 · Centro',
    defaultBranch: 'Sucursal Centro · Calle 7 N° 1064',
    address: 'Calle 7 N° 1064, General Pico, La Pampa',
    mapsQuery: 'La Anonima Calle 7 1064 General Pico La Pampa',
    iconSrc: './logos/la_anonima_icon.svg',
    fullSrc: './logos/la_anonima_full.svg',
  },
  la_stella: {
    key: 'la_stella',
    name: 'La Anónima',
    shortName: 'La Anónima (C. 9)',
    cssClass: 'la',
    branchShort: 'Calle 9 N° 51 · Stella Maris',
    defaultBranch: 'Sucursal Stella Maris · Calle 9 N° 51',
    address: 'Calle 9 N° 51, General Pico, La Pampa',
    mapsQuery: 'La Anonima Calle 9 51 General Pico La Pampa',
    iconSrc: './logos/la_anonima_icon.svg',
    fullSrc: './logos/la_anonima_full.svg',
  },
  coope: {
    key: 'coope',
    name: 'Cooperativa Obrera',
    shortName: 'La Coope',
    cssClass: 'coope',
    branchShort: 'Calle 1 Oeste N° 698',
    defaultBranch: 'Sucursal General Pico',
    address: 'Calle 1 Oeste N° 698, General Pico, La Pampa',
    mapsQuery: 'Cooperativa Obrera Calle 1 Oeste 698 General Pico La Pampa',
    iconSrc: './logos/lacoope_icon.png',
  },
  changomas: {
    key: 'changomas',
    name: 'ChangoMâs',
    shortName: 'ChangoMâs',
    cssClass: 'changomas',
    branchShort: 'Calle 319 N° 352',
    defaultBranch: 'Sucursal General Pico',
    address: 'Calle 319 N° 352, General Pico, La Pampa',
    mapsQuery: 'Changomas Calle 319 352 General Pico La Pampa',
    iconSrc: './logos/changomas_0.svg',
    fullSrc: './logos/changomas_0.svg',
  },
  diarco: {
    key: 'diarco',
    name: 'Diarco',
    shortName: 'Diarco (May.)',
    cssClass: 'diarco',
    branchShort: 'Ruta Prov. N° 1 y Camino Aeropuerto',
    defaultBranch: 'Sucursal General Pico (Mayorista)',
    address: 'Ruta Prov. N° 1 y Camino Aeropuerto, General Pico, La Pampa',
    mapsQuery: 'Diarco Ruta Provincial 1 General Pico La Pampa',
    iconSrc: './logos/diarco_icon.png',
    fullSrc: './logos/diarco_full.png',
  },
  mb: {
    key: 'mb',
    name: 'Super Muy Barato',
    shortName: 'Muy Barato',
    cssClass: 'mb',
    branchShort: 'Av. Circunvalación J. D. Perón 1286',
    defaultBranch: 'Sucursal General Pico (Mayorista)',
    address: 'Av. Circunvalación Juan Domingo Perón 1286, General Pico, La Pampa',
    mapsQuery: 'Super Muy Barato Juan Domingo Peron 1286 General Pico La Pampa',
    iconSrc: './logos/muybarato_full.png',
    fullSrc: './logos/muybarato_full.png',
  },
  farmacity: {
    key: 'farmacity',
    name: 'Farmacity',
    shortName: 'Farmacity',
    cssClass: 'farmacity',
    branchShort: 'Av. San Martín N° 659',
    defaultBranch: 'Sucursal La Pampa III',
    address: 'Av. San Martín N° 659, General Pico, La Pampa',
    mapsQuery: 'Farmacity Av San Martin 659 General Pico La Pampa',
    iconSrc: './logos/farmacity_full.svg',
    fullSrc: './logos/farmacity_full.svg',
  },
};

export interface CategoryDef {
  key: string;
  label: string;
}

export const CATEGORIES: CategoryDef[] = [
  { key: 'all', label: 'Todos' },
  { key: 'atun', label: 'Atún' },
  { key: 'arroz', label: 'Arroz' },
  { key: 'aceite', label: 'Aceite' },
  { key: 'fideos', label: 'Fideos' },
  { key: 'pure', label: 'Puré' },
  { key: 'yerba', label: 'Yerba' },
  { key: 'lacteos', label: 'Lácteos' },
  { key: 'bebidas', label: 'Bebidas' },
  { key: 'galletitas', label: 'Galletitas' },
  { key: 'limpieza', label: 'Limpieza' },
  { key: 'perfumeria', label: 'Perfumería' },
  { key: 'almacen', label: 'Almacén' },
];

export const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c.key, c.label])
);

export const REMOTE_BASE_URL =
  'https://maximoc5.github.io/precios-pico/data';
