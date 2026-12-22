import React, { useState } from 'react';
import { CATEGORY_LABELS, STORES } from '../data/stores';
import type {
  CatalogManifest,
  Product,
  StoreKey,
  UserPreferences,
} from '../types';
import { formatArs, getEffectiveOffers } from '../utils/format';
import { ProductThumb } from './ProductThumb';
import { PlusBadgeSvg, StoreFullLogo, StoreLogoBadge } from './StoreLogo';

/* ============================================================
   IMAGE LIGHTBOX
   ============================================================ */
export const ImageLightbox: React.FC<{
  product: Product | null;
  onClose: () => void;
}> = ({ product, onClose }) => (
  <div
    className={`img-lightbox ${product ? 'open' : ''}`}
    aria-hidden={!product}
    onClick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    {product && (
      <div className="img-lightbox-card" role="dialog" aria-modal="true">
        <div className="img-lightbox-stage">
          <img src={product.img} alt={product.name} />
        </div>
        <div className="img-lightbox-title">{product.name}</div>
        <div className="img-lightbox-sub">
          {product.brand ? `${product.brand} · ` : ''}EAN {product.ean}
        </div>
        <button
          type="button"
          className="img-lightbox-close"
          onClick={onClose}
        >
          Cerrar
        </button>
      </div>
    )}
  </div>
);

/* ============================================================
   GOOGLE MAPS CONFIRMATION SHEET
   ============================================================ */
export const MapsSheet: React.FC<{
  storeKey: StoreKey | null;
  onClose: () => void;
  onConfirm: (mapsQuery: string) => void;
}> = ({ storeKey, onClose, onConfirm }) => {
  const st = storeKey ? STORES[storeKey] : null;
  return (
    <div
      className={`overlay ${st ? 'open' : ''}`}
      id="mapsOverlay"
      aria-hidden={!st}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true">
        <div className="sheet-handle" />
        {st && (
          <>
            <div className="maps-brand-hero">
              <StoreLogoBadge storeKey={st.key} size="lg" />
              <div>
                <div className="modal-full-logo-wrap">
                  <StoreFullLogo storeKey={st.key} />
                </div>
                <div style={{ fontSize: 12.5, color: '#6B7280', fontWeight: 500 }}>
                  {st.defaultBranch}
                </div>
              </div>
            </div>
            <div className="maps-title">
              ¿Querés abrir esta sucursal en Google Maps?
            </div>
            <div className="maps-addr-box">
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#15803D"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ flexShrink: 0, marginTop: 1 }}
              >
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <span>{st.address}</span>
            </div>
            <div className="sheet-btn-row">
              <button
                className="btn btn-ghost"
                type="button"
                onClick={onClose}
              >
                Cancelar
              </button>
              <button
                className="btn btn-green"
                type="button"
                onClick={() => {
                  onConfirm(st.mapsQuery);
                  onClose();
                }}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polygon points="3 11 22 2 13 21 11 13 3 11" />
                </svg>
                <span>Ir a Google Maps</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* ============================================================
   VOICE DICTATION SHEET
   ============================================================ */
export const VoiceSheet: React.FC<{
  open: boolean;
  listening: boolean;
  onClose: () => void;
  onStartVoice: () => void;
  onSubmitText: (text: string) => void;
}> = ({ open, listening, onClose, onStartVoice, onSubmitText }) => {
  const [manualText, setManualText] = useState('');

  const handleManualAdd = () => {
    if (!manualText.trim()) return;
    onSubmitText(manualText);
    setManualText('');
  };

  return (
    <div
      className={`overlay ${open ? 'open' : ''}`}
      id="voiceOverlay"
      aria-hidden={!open}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true">
        <div className="sheet-handle" />
        <div className="voice-hero">
          <button
            type="button"
            className={`voice-orb ${listening ? 'listening' : ''}`}
            onClick={onStartVoice}
            aria-label="Tocar para dictar lista por voz"
          >
            <svg
              width="30"
              height="30"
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
          <div className="voice-title">
            {listening ? 'Escuchando...' : 'Dictá tu lista de compras'}
          </div>
          <div className="voice-sub">
            Decí varios productos seguidos (ej. &ldquo;dos latas de atún, arroz
            y aceite&rdquo;). Cada uno crea una carpeta en tu carrito.
          </div>
        </div>

        <div className="sim-chips">
          <button
            type="button"
            className="sim-btn"
            onClick={() => onSubmitText('atún, arroz y aceite de girasol')}
          >
            <span>Ejemplo rápido: &ldquo;atún, arroz y aceite&rdquo;</span>
            <span>→</span>
          </button>
        </div>

        <div className="voice-text-row">
          <input
            type="text"
            className="voice-input"
            placeholder="O escribí separado por comas..."
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleManualAdd();
            }}
          />
          <button
            type="button"
            className="btn btn-primary"
            style={{ height: 42, padding: '0 16px' }}
            onClick={handleManualAdd}
          >
            Crear
          </button>
        </div>

        <button
          type="button"
          className="btn btn-ghost"
          style={{ width: '100%', marginTop: 12 }}
          onClick={onClose}
        >
          Cerrar
        </button>
      </div>
    </div>
  );
};

/* ============================================================
   BARCODE SCANNER OVERLAY (CAMERA + TORCH + MANUAL EAN)
   ============================================================ */
export const ScannerModal: React.FC<{
  open: boolean;
  cameraActive: boolean;
  torchOn: boolean;
  onClose: () => void;
  onToggleTorch: () => void;
  onLaunchNativeCamera: () => void;
  onSubmitEan: (ean: string) => void;
}> = ({
  open,
  cameraActive,
  torchOn,
  onClose,
  onToggleTorch,
  onLaunchNativeCamera,
  onSubmitEan,
}) => {
  const [manualOpen, setManualOpen] = useState(false);
  const [eanInput, setEanInput] = useState('');

  const submitManual = () => {
    const clean = eanInput.replace(/\D+/g, '').trim();
    if (!clean) return;
    onSubmitEan(clean);
    setEanInput('');
  };

  return (
    <div
      className={`scanner-screen ${open ? 'open' : ''} ${
        torchOn ? 'torch-on' : ''
      }`}
      aria-hidden={!open}
    >
      <div className="scanner-top">
        <button
          type="button"
          className="cam-icon-btn"
          onClick={onClose}
          aria-label="Cerrar escáner"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
        <div className="scanner-title">Escaneá el código de barras</div>
        <button
          type="button"
          className={`cam-icon-btn ${torchOn ? 'active' : ''}`}
          onClick={onToggleTorch}
          aria-label="Linterna"
          title="Linterna"
        >
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M18 6c0 2-2 2-2 4v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V10c0-2-2-2-2-4V2h12v4z" />
            <line x1="6" y1="6" x2="18" y2="6" />
          </svg>
        </button>
      </div>

      <div className="scanner-center">
        <div
          className="viewfinder"
          onClick={onLaunchNativeCamera}
          role="button"
          tabIndex={0}
          aria-label="Abrir cámara para escanear"
        >
          <span className="vf-corner vf-tl" />
          <span className="vf-corner vf-tr" />
          <span className="vf-corner vf-bl" />
          <span className="vf-corner vf-br" />
          <div className="fake-barcode" aria-hidden="true">
            <span style={{ width: 4 }} />
            <span style={{ width: 2 }} />
            <span style={{ width: 6 }} />
            <span style={{ width: 2 }} />
            <span style={{ width: 3 }} />
            <span style={{ width: 5 }} />
            <span style={{ width: 2 }} />
            <span style={{ width: 4 }} />
            <span style={{ width: 7 }} />
            <span style={{ width: 2 }} />
            <span style={{ width: 3 }} />
            <span style={{ width: 5 }} />
          </div>
          <div className="laser-line" />
        </div>
        <div className="scanner-hint">
          {cameraActive
            ? 'Apuntá al código de barras — lectura automática sin señal'
            : 'Tocá para activar la cámara o ingresá el código abajo'}
        </div>
        {!cameraActive && (
          <button
            type="button"
            className="btn btn-green"
            style={{ width: '100%', maxWidth: 264 }}
            onClick={onLaunchNativeCamera}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            <span>Activar cámara escáner</span>
          </button>
        )}
      </div>

      <div className="scanner-bottom">
        <button
          type="button"
          className="manual-ean-btn"
          onClick={() => setManualOpen((v) => !v)}
        >
          <span>#</span>
          <span>Ingresar código manualmente</span>
        </button>
        <div className={`manual-ean-box ${manualOpen ? 'show' : ''}`}>
          <input
            type="text"
            inputMode="numeric"
            className="manual-ean-input"
            placeholder="Ej. 7790748266464"
            value={eanInput}
            onChange={(e) => setEanInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitManual();
            }}
          />
          <button
            type="button"
            className="btn btn-green"
            style={{ height: 40, padding: '0 16px' }}
            onClick={submitManual}
          >
            Buscar
          </button>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   SCANNED PRODUCT RESULT SHEET
   ============================================================ */
export const ScanResultSheet: React.FC<{
  product: Product | null;
  notFoundEan: string | null;
  usePlus: boolean;
  unitOnly: boolean;
  onClose: () => void;
  onAddCart: (product: Product) => void;
  onViewSimilar: (product: Product) => void;
  onOpenMaps: (storeKey: StoreKey) => void;
  onPreviewImg: (product: Product) => void;
  onSearchByName: () => void;
}> = ({
  product,
  notFoundEan,
  usePlus,
  unitOnly,
  onClose,
  onAddCart,
  onViewSimilar,
  onOpenMaps,
  onPreviewImg,
  onSearchByName,
}) => {
  const open = Boolean(product || notFoundEan);
  const filteredOffers = product
    ? getEffectiveOffers(product, usePlus, unitOnly)
    : [];
  const onlyBultoAvailable = Boolean(
    product && unitOnly && filteredOffers.length === 0
  );
  const offers = onlyBultoAvailable && product
    ? getEffectiveOffers(product, usePlus, false)
    : filteredOffers;
  const best = offers[0];
  const catLabel = product ? CATEGORY_LABELS[product.cat] || 'similares' : '';

  return (
    <div
      className={`overlay ${open ? 'open' : ''}`}
      id="scanResultOverlay"
      aria-hidden={!open}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true">
        <div className="sheet-handle" />
        {product && best ? (
          <>
            <div className="scan-header-row">
              <ProductThumb
                product={product}
                size="lg"
                onPreview={onPreviewImg}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="product-name" style={{ fontSize: 16 }}>
                  {product.name}
                </div>
                <div className="product-sub">
                  {product.brand && <span>{product.brand} · </span>}
                  <span>EAN {product.ean}</span>
                </div>
              </div>
            </div>

            <div className="scan-best-card">
              <div>
                <div className="scan-best-label">
                  {onlyBultoAvailable
                    ? 'Disponible solo por bulto mayorista'
                    : 'Más barato en General Pico'}
                </div>
                <div className="scan-best-price">
                  {formatArs(best.effectivePrice)}
                </div>
                <div style={{ fontSize: 12, color: '#166534', fontWeight: 600 }}>
                  {STORES[best.store].shortName} · {STORES[best.store].branchShort}
                </div>
              </div>
              <StoreLogoBadge
                storeKey={best.store}
                size="lg"
                onOpenMaps={onOpenMaps}
              />
            </div>

            <div className="scan-stores-list">
              {offers.map((o, idx) => {
                const st = STORES[o.store];
                const diff = o.effectivePrice - best.effectivePrice;
                return (
                  <div
                    key={`${o.store}-${o.unitQty}-${idx}`}
                    className={`store-row ${idx === 0 ? 'is-cheapest' : ''}`}
                  >
                    <StoreLogoBadge
                      storeKey={o.store}
                      size="sm"
                      onOpenMaps={onOpenMaps}
                    />
                    <div className="store-meta">
                      <div className="store-name-line">
                        <span className="store-name">{st.shortName}</span>
                        {o.usingPlus && (
                          <span className="badge badge-plus">
                            <PlusBadgeSvg />
                          </span>
                        )}
                        {o.unitQty > 1 && (
                          <span className="badge badge-bulto">x{o.unitQty}</span>
                        )}
                      </div>
                      <div className="store-addr">{st.branchShort}</div>
                    </div>
                    <div className="store-price-col">
                      <div className="store-price">
                        {formatArs(o.effectivePrice)}
                      </div>
                      <div className={`store-diff ${idx === 0 ? 'best' : ''}`}>
                        {idx === 0 ? 'Más barato' : `+${formatArs(diff)}`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="scan-actions-stack">
              <button
                type="button"
                className="btn btn-green"
                onClick={() => onAddCart(product)}
              >
                Agregar al carrito
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => onViewSimilar(product)}
              >
                Ver productos similares ({catLabel})
              </button>
            </div>
          </>
        ) : notFoundEan ? (
          <div className="empty-state" style={{ padding: '18px 8px 8px' }}>
            <h3>Código no encontrado</h3>
            <p style={{ marginBottom: 14 }}>
              El código <strong>{notFoundEan}</strong> no figura en los precios
              publicados hoy en General Pico.
            </p>
            <div className="scan-actions-stack">
              <button
                type="button"
                className="btn btn-primary"
                onClick={onSearchByName}
              >
                Buscar por nombre
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onClose}
              >
                Seguir escaneando
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

/* ============================================================
   SETTINGS / PREFERENCES SHEET
   ============================================================ */
export const SettingsSheet: React.FC<{
  open: boolean;
  prefs: UserPreferences;
  manifest: CatalogManifest | null;
  syncing: boolean;
  isOnline: boolean;
  onClose: () => void;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onSyncNow: () => void;
  onClearCache: () => void;
}> = ({
  open,
  prefs,
  manifest,
  syncing,
  isOnline,
  onClose,
  onUpdatePrefs,
  onSyncNow,
  onClearCache,
}) => (
  <div
    className={`overlay ${open ? 'open' : ''}`}
    id="settingsOverlay"
    aria-hidden={!open}
    onClick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div className="sheet" role="dialog" aria-modal="true">
      <div className="sheet-handle" />
      <div className="settings-title">Preferencias y precios</div>
      <div className="settings-sub">
        Elegí cómo querés que arranque la app cada vez que la abrís.
      </div>

      <div className="settings-group">
        <label className="settings-row">
          <div>
            <div className="settings-row-label">
              Iniciar con La Anónima PLUS activo
            </div>
            <div className="settings-row-hint">
              Aplica descuentos PLUS en la comparación inicial
            </div>
          </div>
          <input
            type="checkbox"
            className="settings-checkbox"
            checked={prefs.defaultUsePlus}
            onChange={(e) =>
              onUpdatePrefs({ defaultUsePlus: e.target.checked })
            }
          />
        </label>

        <label className="settings-row">
          <div>
            <div className="settings-row-label">
              Iniciar con &ldquo;Solo por unidad&rdquo;
            </div>
            <div className="settings-row-hint">
              Oculta bultos cerrados mayoristas por defecto
            </div>
          </div>
          <input
            type="checkbox"
            className="settings-checkbox"
            checked={prefs.defaultUnitOnly}
            onChange={(e) =>
              onUpdatePrefs({ defaultUnitOnly: e.target.checked })
            }
          />
        </label>

        <label className="settings-row">
          <div>
            <div className="settings-row-label">Letra grande</div>
            <div className="settings-row-hint">
              Aumenta el tamaño de nombres y precios para leer mejor
            </div>
          </div>
          <input
            type="checkbox"
            className="settings-checkbox"
            checked={prefs.largeText}
            onChange={(e) => onUpdatePrefs({ largeText: e.target.checked })}
          />
        </label>

        <label className="settings-row">
          <div>
            <div className="settings-row-label">
              Actualizar precios solo con Wi-Fi
            </div>
            <div className="settings-row-hint">
              Evita usar datos móviles al bajar el catálogo diario (~0,8 MB)
            </div>
          </div>
          <input
            type="checkbox"
            className="settings-checkbox"
            checked={prefs.wifiOnlySync}
            onChange={(e) => onUpdatePrefs({ wifiOnlySync: e.target.checked })}
          />
        </label>
      </div>

      {manifest && (
        <div className="settings-info-box">
          <div className="settings-info-head">
            <span>Catálogo offline cargado</span>
            <span className={`status-pill ${isOnline ? 'online' : 'offline'}`}>
              {isOnline ? 'Con señal' : 'Sin señal (offline)'}
            </span>
          </div>
          <div className="settings-info-line">
            <strong>{manifest.productCount.toLocaleString('es-AR')}</strong>{' '}
            productos · <strong>{manifest.plusCount}</strong> ofertas PLUS ·
            Fecha: <strong>{manifest.date}</strong>
          </div>
          {manifest.sourceDates && (
            <div className="settings-sources-grid">
              {Object.entries(manifest.sourceDates).map(([k, v]) => (
                <span key={k} className="source-chip">
                  {k.replace(/_/g, ' ')}: {v}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="scan-actions-stack" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="btn btn-green"
          disabled={syncing}
          onClick={onSyncNow}
        >
          {syncing ? 'Actualizando precios...' : 'Actualizar precios ahora'}
        </button>
        <button
          type="button"
          className="btn btn-outline"
          onClick={onClearCache}
        >
          Limpiar caché de fotos y consultas
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Listo
        </button>
      </div>
    </div>
  </div>
);
