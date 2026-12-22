import React from 'react';
import { STORES } from '../data/stores';
import type { CartFolder, Product, StoreKey } from '../types';
import {
  computeCartTotals,
  formatArs,
  getEffectiveOffers,
  searchProducts,
} from '../utils/format';
import { ProductThumb } from './ProductThumb';
import { PlusBadgeSvg, StoreLogoBadge } from './StoreLogo';

interface CartViewProps {
  folders: CartFolder[];
  catalog: Product[];
  byEan: Map<string, Product>;
  usePlus: boolean;
  unitOnly: boolean;
  onOpenVoice: () => void;
  onToggleFolder: (folderId: string) => void;
  onChooseProduct: (folderId: string, ean: string) => void;
  onRemoveFolder: (folderId: string) => void;
  onChangeQty: (folderId: string, delta: number) => void;
  onOpenMaps: (storeKey: StoreKey) => void;
  onPreviewImg: (product: Product) => void;
}

export const CartView: React.FC<CartViewProps> = ({
  folders,
  catalog,
  byEan,
  usePlus,
  unitOnly,
  onOpenVoice,
  onToggleFolder,
  onChooseProduct,
  onRemoveFolder,
  onChangeQty,
  onOpenMaps,
  onPreviewImg,
}) => {
  const chosenItems: { product: Product; qty: number }[] = [];
  for (const f of folders) {
    if (f.chosenEan) {
      const p = byEan.get(f.chosenEan);
      if (p) chosenItems.push({ product: p, qty: f.qty });
    }
  }

  const totals = computeCartTotals(chosenItems, usePlus, unitOnly);

  return (
    <section>
      <div className="cart-header-card">
        <div>
          <div className="cart-title">Mi carrito</div>
          <div className="cart-sub">
            {folders.length}{' '}
            {folders.length === 1
              ? 'carpeta en tu lista'
              : 'carpetas en tu lista'}
          </div>
        </div>
        <button
          className="dictate-btn"
          type="button"
          onClick={onOpenVoice}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          </svg>
          <span>Dictar lista</span>
        </button>
      </div>

      {folders.length === 0 ? (
        <div className="empty-state">
          <svg
            width="42"
            height="42"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#9CA3AF"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="9" cy="21" r="1" />
            <circle cx="20" cy="21" r="1" />
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
          </svg>
          <h3>Tu carrito está vacío</h3>
          <p>
            Tocá <strong>Dictar lista</strong> para decir lo que necesitás (ej.
            &ldquo;atún, arroz y aceite&rdquo;) o sumá productos con el botón{' '}
            <strong>+</strong>.
          </p>
        </div>
      ) : (
        <>
          {folders.map((folder) => {
            const chosenProd = folder.chosenEan
              ? byEan.get(folder.chosenEan) || null
              : null;
            const chosenOffers = chosenProd
              ? getEffectiveOffers(chosenProd, usePlus, unitOnly)
              : [];
            const chosenBest = chosenOffers[0] || null;

            const matches = folder.open
              ? searchProducts(catalog, folder.query, 'all', usePlus, unitOnly, 12).items
              : [];

            return (
              <div className="folder-card" key={folder.id}>
                <div
                  className="folder-head"
                  onClick={() => onToggleFolder(folder.id)}
                  role="button"
                  tabIndex={0}
                >
                  <div className="folder-left">
                    <div className={`folder-icon ${chosenProd ? 'done' : ''}`}>
                      {chosenProd ? (
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      ) : (
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                        </svg>
                      )}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="folder-name">{folder.query}</div>
                      {chosenProd && chosenBest ? (
                        <div className="folder-status">
                          {chosenProd.brand || chosenProd.name.slice(0, 22)} ·{' '}
                          {STORES[chosenBest.store].shortName}
                        </div>
                      ) : (
                        <div className="folder-status pending">
                          Tocá para elegir marca
                        </div>
                      )}
                    </div>
                  </div>
                  <svg
                    className="chevron"
                    style={{
                      transform: folder.open ? 'rotate(180deg)' : 'none',
                    }}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </div>

                {chosenProd && chosenBest && !folder.open && (
                  <>
                    <div className="folder-chosen-row">
                      <ProductThumb
                        product={chosenProd}
                        size="sm"
                        onPreview={onPreviewImg}
                      />
                      <div className="chosen-info">
                        <div className="chosen-name">{chosenProd.name}</div>
                        <div className="chosen-price-line">
                          <span className="chosen-price">
                            {formatArs(chosenBest.effectivePrice * folder.qty)}
                          </span>
                          {chosenBest.usingPlus && (
                            <span className="badge badge-plus">
                              <PlusBadgeSvg />
                            </span>
                          )}
                          {chosenBest.unitQty > 1 && (
                            <span className="badge badge-bulto">
                              x{chosenBest.unitQty}
                            </span>
                          )}
                        </div>
                      </div>
                      <StoreLogoBadge
                        storeKey={chosenBest.store}
                        size="sm"
                        onOpenMaps={onOpenMaps}
                      />
                      <div className="qty-stepper">
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() => onChangeQty(folder.id, -1)}
                          aria-label="Restar unidad"
                        >
                          −
                        </button>
                        <span className="qty-val">{folder.qty}</span>
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() => onChangeQty(folder.id, 1)}
                          aria-label="Sumar unidad"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="folder-foot-actions">
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => onToggleFolder(folder.id)}
                      >
                        Cambiar marca
                      </button>
                      <button
                        type="button"
                        className="text-link-btn danger"
                        onClick={() => onRemoveFolder(folder.id)}
                      >
                        Quitar
                      </button>
                    </div>
                  </>
                )}

                {folder.open && (
                  <div className="folder-options">
                    {matches.length === 0 ? (
                      <div
                        style={{
                          padding: '10px 6px',
                          fontSize: 13,
                          color: '#6B7280',
                          textAlign: 'center',
                        }}
                      >
                        No encontramos opciones para &ldquo;{folder.query}&rdquo; con los
                        filtros actuales.
                      </div>
                    ) : (
                      matches.map((cand) => {
                        const offs = getEffectiveOffers(cand, usePlus, unitOnly);
                        if (offs.length === 0) return null;
                        const b = offs[0];
                        return (
                          <div className="folder-opt" key={cand.ean}>
                            <div
                              className="folder-opt-main"
                              onClick={() => onChooseProduct(folder.id, cand.ean)}
                            >
                              <div className="folder-opt-top">
                                <ProductThumb
                                  product={cand}
                                  size="xs"
                                  onPreview={onPreviewImg}
                                />
                                <div className="folder-opt-name">
                                  {cand.name}
                                  {cand.ref && (
                                    <div
                                      style={{
                                        fontSize: 11,
                                        color: '#6B7280',
                                        fontWeight: 500,
                                        marginTop: 2,
                                      }}
                                    >
                                      {cand.ref}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="folder-opt-bottom">
                                <div className="price-cluster">
                                  <span
                                    style={{
                                      fontSize: 17,
                                      fontWeight: 800,
                                      color: 'var(--green)',
                                      fontVariantNumeric: 'tabular-nums',
                                    }}
                                  >
                                    {formatArs(b.effectivePrice)}
                                  </span>
                                  {b.usingPlus && (
                                    <span className="badge badge-plus">
                                      <PlusBadgeSvg />
                                    </span>
                                  )}
                                  {b.unitQty > 1 && (
                                    <span className="badge badge-bulto">
                                      x{b.unitQty}
                                    </span>
                                  )}
                                  <StoreLogoBadge
                                    storeKey={b.store}
                                    size="sm"
                                    onOpenMaps={onOpenMaps}
                                  />
                                </div>
                                <button
                                  type="button"
                                  className="choose-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onChooseProduct(folder.id, cand.ean);
                                  }}
                                >
                                  Elegir
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                        padding: '2px 4px 0',
                      }}
                    >
                      <button
                        type="button"
                        className="text-link-btn danger"
                        onClick={() => onRemoveFolder(folder.id)}
                      >
                        Eliminar carpeta
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {chosenItems.length > 0 && (
            <div className="summary-card">
              <div className="summary-top">
                <div>
                  <div className="summary-label">
                    Total estimado ({chosenItems.length}{' '}
                    {chosenItems.length === 1 ? 'producto' : 'productos'})
                  </div>
                  <div className="summary-total">
                    {formatArs(totals.splitTotal)}
                  </div>
                </div>
                {totals.savings > 0 && (
                  <div className="summary-save-pill">
                    Ahorrás {formatArs(totals.savings)}
                  </div>
                )}
              </div>

              <div className="summary-divider" />

              <div className="breakdown-list">
                {totals.storeBreakdown.map((item) => (
                  <span className="breakdown-pill" key={item.store}>
                    <span>{STORES[item.store].shortName}:</span>
                    <strong>{formatArs(item.subtotal)}</strong>
                  </span>
                ))}
              </div>

              {totals.bestSingleStore &&
                totals.storeBreakdown.length > 1 &&
                totals.bestSingleStore.total > totals.splitTotal && (
                  <div className="single-store-compare">
                    <div className="single-store-title">
                      ¿Todo en un solo súper vs. repartir?
                    </div>
                    <div className="single-store-text">
                      En{' '}
                      <strong>
                        {STORES[totals.bestSingleStore.store].shortName}
                      </strong>{' '}
                      ({totals.bestSingleStore.coveredCount}/
                      {totals.bestSingleStore.totalChosenCount} ítems):{' '}
                      <strong>{formatArs(totals.bestSingleStore.total)}</strong> ·
                      Repartiendo ahorrás{' '}
                      <strong style={{ color: '#86EFAC' }}>
                        {formatArs(
                          totals.bestSingleStore.total - totals.splitTotal
                        )}
                      </strong>
                    </div>
                  </div>
                )}
            </div>
          )}
        </>
      )}
    </section>
  );
};
