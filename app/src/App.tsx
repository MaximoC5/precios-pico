import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';
import { CartView } from './components/CartView';
import {
  ImageLightbox,
  MapsSheet,
  ScanResultSheet,
  ScannerModal,
  SettingsSheet,
  VoiceSheet,
} from './components/Overlays';
import { ProductCard } from './components/ProductCard';
import { LaMiniSquareSvg, PlusBadgeSvg } from './components/StoreLogo';
import { CATEGORIES, CATEGORY_LABELS } from './data/stores';
import {
  applyEnrichmentToProduct,
  isCatalogStale,
  loadInitialCatalog,
  syncRemoteCatalog,
  type HydratedCatalog,
} from './services/catalogService';
import {
  openInGoogleMaps,
  startLiveBarcodeScan,
  startVoiceDictation,
  stopLiveBarcodeScan,
  toggleNativeTorch,
} from './services/native';
import { enrichProductsOnDemand } from './services/onDemandEnrich';
import {
  clearAllEnrichments,
  DEFAULT_PREFS,
  loadCartFolders,
  loadPreferences,
  saveCartFolders,
  savePreferences,
} from './services/storage';
import type {
  CartFolder,
  EnrichmentRecord,
  Product,
  StoreKey,
  UserPreferences,
} from './types';
import { searchProducts } from './utils/format';
import { parseVoiceList } from './utils/voiceParser';

export const App: React.FC = () => {
  const [catalog, setCatalog] = useState<HydratedCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFS);
  const [usePlus, setUsePlus] = useState(DEFAULT_PREFS.defaultUsePlus);
  const [unitOnly, setUnitOnly] = useState(DEFAULT_PREFS.defaultUnitOnly);

  const [activeTab, setActiveTab] = useState<'search' | 'cart'>('search');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [expandedEans, setExpandedEans] = useState<Set<string>>(() => new Set());

  const [folders, setFolders] = useState<CartFolder[]>([]);
  const [isOnline, setIsOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);

  // Overlays state
  const [mapsStore, setMapsStore] = useState<StoreKey | null>(null);
  const [lightboxProd, setLightboxProd] = useState<Product | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [scannedProd, setScannedProd] = useState<Product | null>(null);
  const [notFoundEan, setNotFoundEan] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Toast
  const [toastMsg, setToastMsg] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimer = useRef<number | null>(null);
  const scrollRef = useRef<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastVisible(true);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastVisible(false), 2400);
  }, []);

  // Debounce live search slightly for ultra-smooth typing on 35k items
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(query);
      setVisibleLimit(60);
    }, 90);
    return () => window.clearTimeout(t);
  }, [query]);

  // Network listener
  useEffect(() => {
    let active = true;
    Network.getStatus()
      .then((s) => {
        if (active) setIsOnline(s.connected);
      })
      .catch(() => {});
    const handle = Network.addListener('networkStatusChange', (s) => {
      setIsOnline(s.connected);
    });
    return () => {
      active = false;
      handle.then((h) => h.remove()).catch(() => {});
    };
  }, []);

  // Initial boot: preferences + cart + offline catalog + silent background sync
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [loadedPrefs, loadedCart, initialCat] = await Promise.all([
          loadPreferences(),
          loadCartFolders(),
          loadInitialCatalog(),
        ]);
        if (cancelled) return;
        setPrefs(loadedPrefs);
        setUsePlus(loadedPrefs.defaultUsePlus);
        setUnitOnly(loadedPrefs.defaultUnitOnly);
        setFolders(loadedCart);
        setCatalog(initialCat);
        setLoading(false);

        // Silent background check for daily prices update
        syncRemoteCatalog(initialCat.manifest.hash, {
          force: false,
          wifiOnly: loadedPrefs.wifiOnlySync,
        }).then((res) => {
          if (cancelled) return;
          if (res.status === 'updated') {
            setCatalog(res.catalog);
            showToast(`Precios actualizados al ${res.catalog.manifest.displayDate}`);
          }
        });
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'Error cargando catálogo'
          );
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // Persist cart folders whenever they change
  const cartLoadedRef = useRef(false);
  useEffect(() => {
    if (!cartLoadedRef.current) {
      if (!loading) cartLoadedRef.current = true;
      return;
    }
    saveCartFolders(folders);
  }, [folders, loading]);

  // Release camera if user switches away from the app while scanning
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const sub = CapApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) {
        stopLiveBarcodeScan();
        setCameraActive(false);
        setTorchOn(false);
      }
    });
    return () => {
      sub.then((h) => h.remove()).catch(() => {});
    };
  }, []);

  // Android hardware Back button handling
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const sub = CapApp.addListener('backButton', () => {
      if (lightboxProd) {
        setLightboxProd(null);
      } else if (mapsStore) {
        setMapsStore(null);
      } else if (settingsOpen) {
        setSettingsOpen(false);
      } else if (voiceOpen) {
        setVoiceOpen(false);
      } else if (scannedProd || notFoundEan) {
        setScannedProd(null);
        setNotFoundEan(null);
        if (scannerOpen && Capacitor.isNativePlatform()) {
          startCameraNow();
        }
      } else if (scannerOpen) {
        stopLiveBarcodeScan();
        setCameraActive(false);
        setTorchOn(false);
        setScannerOpen(false);
      } else if (activeTab === 'cart') {
        setActiveTab('search');
      } else if (query) {
        setQuery('');
      } else {
        CapApp.minimizeApp();
      }
    });
    return () => {
      sub.then((h) => h.remove()).catch(() => {});
    };
  }, [
    lightboxProd,
    mapsStore,
    settingsOpen,
    voiceOpen,
    scannedProd,
    notFoundEan,
    scannerOpen,
    activeTab,
    query,
  ]);

  // Search results memo
  const searchResult = useMemo(() => {
    if (!catalog) return { items: [], totalMatched: 0 };
    return searchProducts(
      catalog.products,
      debouncedQuery,
      category,
      usePlus,
      unitOnly,
      visibleLimit
    );
  }, [catalog, debouncedQuery, category, usePlus, unitOnly, visibleLimit]);

  // Apply on-demand enrichment updates into catalog state smoothly
  const handleEnrichmentUpdate = useCallback((rec: EnrichmentRecord) => {
    setCatalog((prev) => {
      if (!prev) return prev;
      const existing = prev.byEan.get(rec.ean);
      if (!existing) return prev;
      const updated = applyEnrichmentToProduct(existing, rec);
      if (updated === existing) return prev;
      const nextByEan = new Map(prev.byEan);
      nextByEan.set(rec.ean, updated);
      const nextProducts = prev.products.map((p) =>
        p.ean === rec.ean ? updated : p
      );
      return {
        ...prev,
        products: nextProducts,
        byEan: nextByEan,
      };
    });
  }, []);

  // Layer 2 on-demand enrichment when user searches (top 6 visible items, online only)
  useEffect(() => {
    if (!catalog || !isOnline || !debouncedQuery.trim()) return;
    const topVisible = searchResult.items.slice(0, 6);
    if (topVisible.length === 0) return;
    const timer = window.setTimeout(() => {
      enrichProductsOnDemand(
        topVisible,
        catalog.enrichments,
        handleEnrichmentUpdate,
        6
      );
    }, 350);
    return () => window.clearTimeout(timer);
  }, [catalog, isOnline, debouncedQuery, searchResult.items, handleEnrichmentUpdate]);

  const cartChosenSet = useMemo(() => {
    const s = new Set<string>();
    for (const f of folders) {
      if (f.chosenEan) s.add(f.chosenEan);
    }
    return s;
  }, [folders]);

  const chosenCount = useMemo(
    () => folders.filter((f) => Boolean(f.chosenEan)).length,
    [folders]
  );

  // Handlers
  const handleToggleExpand = useCallback((ean: string) => {
    setExpandedEans((prev) => {
      const next = new Set(prev);
      if (next.has(ean)) next.delete(ean);
      else next.add(ean);
      return next;
    });
  }, []);

  const handleQuickAdd = useCallback(
    (product: Product) => {
      setFolders((prev) => {
        const idx = prev.findIndex((f) => f.chosenEan === product.ean);
        if (idx !== -1) {
          const next = prev.slice();
          next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
          return next;
        }
        return [
          ...prev,
          {
            id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            query: CATEGORY_LABELS[product.cat] || product.name.split(' ')[0],
            chosenEan: product.ean,
            qty: 1,
            open: false,
          },
        ];
      });
      showToast(
        product.brand
          ? `Agregado al carrito (${product.brand})`
          : 'Agregado al carrito'
      );
    },
    [showToast]
  );

  const handleParsedVoiceText = useCallback(
    (rawText: string) => {
      const items = parseVoiceList(rawText);
      if (items.length === 0) {
        showToast('No entendí productos en la lista');
        return;
      }
      setFolders((prev) => [
        ...items.map((it, idx) => ({
          id: `f-${Date.now()}-${idx}`,
          query: it.query,
          chosenEan: null,
          qty: it.qty,
          open: idx === 0,
        })),
        ...prev,
      ]);
      setVoiceOpen(false);
      setActiveTab('cart');
      showToast(
        items.length === 1
          ? `Carpeta "${items[0].query}" agregada`
          : `${items.length} carpetas agregadas al carrito`
      );
    },
    [showToast]
  );

  const handleStartVoice = useCallback(async () => {
    const res = await startVoiceDictation(setVoiceListening);
    if (res.text) {
      handleParsedVoiceText(res.text);
    } else if (res.error) {
      showToast(res.error);
    }
  }, [handleParsedVoiceText, showToast]);

  const lookupBarcode = useCallback(
    (rawEan: string) => {
      if (!catalog) return;
      const digits = rawEan.replace(/\D+/g, '');
      const candidates = [digits];
      if (digits.length === 12) candidates.push('0' + digits);
      if (digits.length === 13 && digits.startsWith('0')) {
        candidates.push(digits.slice(1));
      }

      let found: Product | undefined;
      for (const c of candidates) {
        found = catalog.byEan.get(c);
        if (found) break;
      }

      if (found) {
        setNotFoundEan(null);
        setScannedProd(found);
        try {
          navigator.vibrate?.(45);
        } catch {
          // Ignore vibrate error
        }
        // Trigger immediate Layer 2 on-demand enrichment for this scanned barcode!
        enrichProductsOnDemand(
          [found],
          catalog.enrichments,
          (rec) => {
            handleEnrichmentUpdate(rec);
            setScannedProd((cur) =>
              cur && cur.ean === rec.ean
                ? applyEnrichmentToProduct(cur, rec)
                : cur
            );
          },
          1
        );
      } else {
        setScannedProd(null);
        setNotFoundEan(digits || rawEan);
      }
    },
    [catalog, handleEnrichmentUpdate]
  );

  const startCameraNow = useCallback(async () => {
    setTorchOn(false);
    const started = await startLiveBarcodeScan(
      (code) => {
        setCameraActive(false);
        setTorchOn(false);
        lookupBarcode(code);
      },
      (errMsg) => {
        setCameraActive(false);
        setTorchOn(false);
        showToast(errMsg);
      }
    );
    setCameraActive(started);
  }, [lookupBarcode, showToast]);

  const handleOpenScanner = useCallback(() => {
    setScannerOpen(true);
    if (Capacitor.isNativePlatform()) {
      startCameraNow();
    }
  }, [startCameraNow]);

  const handleCloseScanner = useCallback(async () => {
    await stopLiveBarcodeScan();
    setCameraActive(false);
    setTorchOn(false);
    setScannerOpen(false);
  }, []);

  const handleToggleTorch = useCallback(async () => {
    const next = !torchOn;
    const ok = await toggleNativeTorch(next);
    setTorchOn(ok);
    if (next && !ok) {
      showToast('Linterna no disponible');
    }
  }, [torchOn, showToast]);

  const handleUpdatePrefs = useCallback(
    (patch: Partial<UserPreferences>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        savePreferences(next);
        if (patch.defaultUsePlus !== undefined) setUsePlus(patch.defaultUsePlus);
        if (patch.defaultUnitOnly !== undefined)
          setUnitOnly(patch.defaultUnitOnly);
        return next;
      });
    },
    []
  );

  const handleSyncNow = useCallback(async () => {
    if (!catalog || syncing) return;
    setSyncing(true);
    const res = await syncRemoteCatalog(catalog.manifest.hash, { force: true });
    setSyncing(false);
    if (res.status === 'updated') {
      setCatalog(res.catalog);
      showToast(
        `Actualizado: ${res.catalog.manifest.productCount.toLocaleString('es-AR')} productos`
      );
    } else if (res.status === 'up-to-date') {
      showToast('Ya tenés los precios más recientes');
    } else if (res.status === 'skipped-offline') {
      showToast('Sin conexión a internet');
    } else if (res.status === 'error') {
      showToast(`No se pudo actualizar (${res.message})`);
    }
  }, [catalog, syncing, showToast]);

  const handleClearCache = useCallback(async () => {
    await clearAllEnrichments();
    const fresh = await loadInitialCatalog();
    setCatalog(fresh);
    showToast('Caché de fotos y consultas borrada');
  }, [showToast]);

  const stale = catalog ? isCatalogStale(catalog.manifest.date) : false;

  return (
    <div className={`app-shell ${prefs.largeText ? 'large-text' : ''}`}>
      {/* Persistent Minimal Header */}
      <header className="app-header">
        <div className="header-top">
          <div className="brand-block">
            <div className="brand-mark" aria-hidden="true">
              <img src="./app-icon.svg" alt="" />
            </div>
            <div>
              <div className="brand-title">Precios Pico</div>
              <div className="brand-sub">
                <span
                  className={`offline-dot ${stale || !isOnline ? 'stale' : ''}`}
                  title={
                    isOnline
                      ? 'Catálogo guardado para usar sin señal'
                      : 'Modo sin señal (offline)'
                  }
                />
                <span>
                  General Pico · CP 6360 ·{' '}
                  {catalog ? catalog.manifest.displayDate : '...'}
                  {!isOnline ? ' · Offline' : ''}
                </span>
              </div>
            </div>
          </div>

          <div className="header-right">
            <button
              type="button"
              className="cart-header-chip"
              onClick={() => setActiveTab('cart')}
              title="Ir al carrito"
            >
              <span>
                Carrito: {chosenCount}/{folders.length}
              </span>
            </button>
            <button
              type="button"
              className="settings-gear-btn"
              onClick={() => setSettingsOpen(true)}
              aria-label="Preferencias y actualización"
              title="Preferencias"
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>
        </div>

        {/* Search Controls (Search Tab) */}
        {activeTab === 'search' && (
          <div>
            <div className="search-wrap">
              <span className="search-icon" aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                ref={searchInputRef}
                className="search-input"
                type="text"
                placeholder="Buscar... ej. atún, arroz, aceite"
                autoComplete="off"
                aria-label="Buscar producto"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (e.target.value.trim() && category !== 'all') {
                    setCategory('all');
                  }
                }}
              />
              <div className="search-actions">
                {query && (
                  <button
                    type="button"
                    className="icon-btn-sm"
                    aria-label="Limpiar búsqueda"
                    onClick={() => {
                      setQuery('');
                      searchInputRef.current?.focus();
                    }}
                  >
                    <svg
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                    >
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn-sm mic-btn"
                  aria-label="Dictar lista por voz"
                  title="Dictar por voz"
                  onClick={() => setVoiceOpen(true)}
                >
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" y1="19" x2="12" y2="23" />
                    <line x1="8" y1="23" x2="16" y2="23" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="toggles-row">
              <button
                type="button"
                className={`toggle-pill plus-pill ${usePlus ? 'active' : ''}`}
                aria-pressed={usePlus}
                onClick={() => {
                  const next = !usePlus;
                  setUsePlus(next);
                  showToast(
                    next
                      ? 'Precios con La Anónima PLUS activados'
                      : 'Mostrando precios sin PLUS'
                  );
                }}
              >
                <span className="toggle-switch" />
                <LaMiniSquareSvg />
                <span className="plus-logo-mini">
                  <PlusBadgeSvg />
                </span>
              </button>

              <button
                type="button"
                className={`toggle-pill unit-pill ${unitOnly ? 'active' : ''}`}
                aria-pressed={unitOnly}
                onClick={() => {
                  const next = !unitOnly;
                  setUnitOnly(next);
                  showToast(
                    next
                      ? 'Ocultando bultos mayoristas'
                      : 'Mostrando bultos y unidades'
                  );
                }}
              >
                <span className="toggle-switch" />
                <span>Solo por unidad</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Scroll View */}
      <main className="app-scroll" ref={scrollRef}>
        {loading ? (
          <div className="empty-state">
            <h3>Cargando precios de General Pico...</h3>
            <p>Preparando catálogo offline local.</p>
          </div>
        ) : loadError || !catalog ? (
          <div className="empty-state">
            <h3>No se pudo abrir el catálogo</h3>
            <p>{loadError || 'Intentá recargar la aplicación.'}</p>
          </div>
        ) : activeTab === 'search' ? (
          <section>
            <div className="chips-row">
              {CATEGORIES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`cat-chip ${category === c.key ? 'active' : ''}`}
                  onClick={() => {
                    setCategory(c.key);
                    setVisibleLimit(60);
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="list-meta">
              <span>
                <strong>
                  {searchResult.totalMatched.toLocaleString('es-AR')}
                </strong>{' '}
                productos
              </span>
              <span>Tocá un precio para comparar</span>
            </div>

            {searchResult.items.length === 0 ? (
              <div className="empty-state">
                <h3>Sin resultados</h3>
                <p>
                  Probá otra palabra (ej. &ldquo;atún&rdquo;, &ldquo;yerba&rdquo;,
                  &ldquo;aceite&rdquo;) o desactivá algún filtro.
                </p>
              </div>
            ) : (
              <>
                <div className="cards-stack">
                  {searchResult.items.map((p) => (
                    <ProductCard
                      key={p.ean}
                      product={p}
                      usePlus={usePlus}
                      unitOnly={unitOnly}
                      expanded={expandedEans.has(p.ean)}
                      inCart={cartChosenSet.has(p.ean)}
                      onToggleExpand={handleToggleExpand}
                      onQuickAdd={handleQuickAdd}
                      onOpenMaps={setMapsStore}
                      onPreviewImg={setLightboxProd}
                    />
                  ))}
                </div>

                {searchResult.totalMatched > searchResult.items.length && (
                  <button
                    type="button"
                    className="load-more-btn"
                    onClick={() => setVisibleLimit((n) => n + 60)}
                  >
                    Mostrar más resultados ({searchResult.items.length} de{' '}
                    {searchResult.totalMatched.toLocaleString('es-AR')})
                  </button>
                )}
              </>
            )}
          </section>
        ) : (
          <CartView
            folders={folders}
            catalog={catalog.products}
            byEan={catalog.byEan}
            usePlus={usePlus}
            unitOnly={unitOnly}
            onOpenVoice={() => setVoiceOpen(true)}
            onToggleFolder={(fid) =>
              setFolders((prev) =>
                prev.map((f) => (f.id === fid ? { ...f, open: !f.open } : f))
              )
            }
            onChooseProduct={(fid, ean) => {
              setFolders((prev) =>
                prev.map((f) =>
                  f.id === fid ? { ...f, chosenEan: ean, open: false } : f
                )
              );
              showToast('Producto elegido');
            }}
            onRemoveFolder={(fid) =>
              setFolders((prev) => prev.filter((f) => f.id !== fid))
            }
            onChangeQty={(fid, delta) =>
              setFolders((prev) =>
                prev.map((f) =>
                  f.id === fid
                    ? { ...f, qty: Math.max(1, f.qty + delta) }
                    : f
                )
              )
            }
            onOpenMaps={setMapsStore}
            onPreviewImg={setLightboxProd}
          />
        )}
      </main>

      {/* Bottom Navigation Bar */}
      <nav className="bottom-nav" aria-label="Navegación principal">
        <button
          type="button"
          className={`nav-item ${activeTab === 'search' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('search');
            scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <span className="nav-icon-wrap">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </span>
          <span>Buscar</span>
        </button>

        <div className="nav-fab-slot">
          <button
            type="button"
            className="scan-fab"
            aria-label="Escanear código de barras"
            onClick={handleOpenScanner}
          >
            <svg
              width="27"
              height="27"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 7V5a2 2 0 0 1 2-2h2" />
              <path d="M17 3h2a2 2 0 0 1 2 2v2" />
              <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
              <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
              <line x1="7" y1="8" x2="7" y2="16" />
              <line x1="10.5" y1="8" x2="10.5" y2="16" />
              <line x1="14" y1="8" x2="14" y2="16" />
              <line x1="17" y1="8" x2="17" y2="16" />
            </svg>
          </button>
          <span className="fab-label">Escanear</span>
        </div>

        <button
          type="button"
          className={`nav-item ${activeTab === 'cart' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('cart');
            scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <span className="nav-icon-wrap">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="9" cy="21" r="1" />
              <circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
            {folders.length > 0 && (
              <span className="nav-badge">{folders.length}</span>
            )}
          </span>
          <span>Carrito</span>
        </button>
      </nav>

      {/* Modals & Sheets */}
      <ScannerModal
        open={scannerOpen}
        cameraActive={cameraActive}
        torchOn={torchOn}
        onClose={handleCloseScanner}
        onToggleTorch={handleToggleTorch}
        onLaunchNativeCamera={startCameraNow}
        onSubmitEan={(ean) => {
          stopLiveBarcodeScan();
          setCameraActive(false);
          lookupBarcode(ean);
        }}
      />

      <ScanResultSheet
        product={scannedProd}
        notFoundEan={notFoundEan}
        usePlus={usePlus}
        unitOnly={unitOnly}
        onClose={() => {
          setScannedProd(null);
          setNotFoundEan(null);
          if (scannerOpen && Capacitor.isNativePlatform()) {
            startCameraNow();
          }
        }}
        onAddCart={(p) => {
          handleQuickAdd(p);
          setScannedProd(null);
          handleCloseScanner();
        }}
        onViewSimilar={(p) => {
          setScannedProd(null);
          handleCloseScanner();
          setQuery('');
          setCategory(p.cat !== 'otros' ? p.cat : 'all');
          if (p.cat === 'otros') {
            setQuery(p.name.split(' ').slice(0, 2).join(' '));
          }
          setActiveTab('search');
          showToast(
            `Mostrando similares de ${CATEGORY_LABELS[p.cat] || p.brand || p.name}`
          );
        }}
        onOpenMaps={setMapsStore}
        onPreviewImg={setLightboxProd}
        onSearchByName={() => {
          setNotFoundEan(null);
          handleCloseScanner();
          setActiveTab('search');
          setTimeout(() => searchInputRef.current?.focus(), 150);
        }}
      />

      <VoiceSheet
        open={voiceOpen}
        listening={voiceListening}
        onClose={() => setVoiceOpen(false)}
        onStartVoice={handleStartVoice}
        onSubmitText={handleParsedVoiceText}
      />

      <MapsSheet
        storeKey={mapsStore}
        onClose={() => setMapsStore(null)}
        onConfirm={openInGoogleMaps}
      />

      <SettingsSheet
        open={settingsOpen}
        prefs={prefs}
        manifest={catalog?.manifest || null}
        syncing={syncing}
        isOnline={isOnline}
        onClose={() => setSettingsOpen(false)}
        onUpdatePrefs={handleUpdatePrefs}
        onSyncNow={handleSyncNow}
        onClearCache={handleClearCache}
      />

      <ImageLightbox
        product={lightboxProd}
        onClose={() => setLightboxProd(null)}
      />

      <div className={`toast ${toastVisible ? 'show' : ''}`} role="status">
        {toastMsg}
      </div>
    </div>
  );
};
