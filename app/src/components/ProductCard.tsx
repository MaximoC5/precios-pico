import React from 'react';
import { STORES } from '../data/stores';
import type { Product, StoreKey } from '../types';
import { formatArs, getEffectiveOffers } from '../utils/format';
import { ProductThumb } from './ProductThumb';
import { PlusBadgeSvg, StoreLogoBadge } from './StoreLogo';

interface ProductCardProps {
  product: Product;
  usePlus: boolean;
  unitOnly: boolean;
  expanded: boolean;
  inCart: boolean;
  onToggleExpand: (ean: string) => void;
  onQuickAdd: (product: Product) => void;
  onOpenMaps: (storeKey: StoreKey) => void;
  onPreviewImg: (product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = React.memo(
  ({
    product,
    usePlus,
    unitOnly,
    expanded,
    inCart,
    onToggleExpand,
    onQuickAdd,
    onOpenMaps,
    onPreviewImg,
  }) => {
    const offers = getEffectiveOffers(product, usePlus, unitOnly);
    if (offers.length === 0) return null;

    const best = offers[0];
    const worst = offers[offers.length - 1];
    const savePct =
      offers.length > 1 && worst.effectivePrice > best.effectivePrice
        ? Math.round((1 - best.effectivePrice / worst.effectivePrice) * 100)
        : 0;

    return (
      <article className={`product-card ${expanded ? 'expanded' : ''}`}>
        <div
          className="card-main"
          onClick={() => onToggleExpand(product.ean)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onToggleExpand(product.ean);
            }
          }}
        >
          <div className="card-top-row">
            <ProductThumb product={product} size="md" onPreview={onPreviewImg} />
            <div className="card-info">
              <div className="product-name">{product.name}</div>
              <div className="product-sub">
                {product.brand && <span>{product.brand}</span>}
                {product.brand && <span>·</span>}
                <span>
                  {offers.length}{' '}
                  {offers.length === 1 ? 'sucursal' : 'opciones'}
                </span>
                {product.ref && (
                  <>
                    <span>·</span>
                    <span className="ref-unit-tag">{product.ref}</span>
                  </>
                )}
              </div>
            </div>
            <button
              type="button"
              className={`add-btn ${inCart ? 'added' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                onQuickAdd(product);
              }}
              aria-label={`Agregar ${product.name} al carrito`}
              title="Agregar al carrito"
            >
              {inCart ? (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                >
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              )}
            </button>
          </div>

          <div className="card-price-row">
            <div className="price-cluster">
              <span className="price-big is-best">
                {formatArs(best.effectivePrice)}
              </span>
              {best.strikePrice && (
                <span className="price-old">{formatArs(best.strikePrice)}</span>
              )}
              {best.usingPlus && (
                <span className="badge badge-plus">
                  <PlusBadgeSvg />
                </span>
              )}
              {best.promoTag && !best.usingPlus && (
                <span className="badge badge-promo">{best.promoTag}</span>
              )}
              {best.unitQty > 1 && (
                <span className="badge badge-bulto">x{best.unitQty} bulto</span>
              )}
              {savePct >= 8 && (
                <span className="badge badge-saving">-{savePct}%</span>
              )}
            </div>

            <div className="cheapest-right">
              <StoreLogoBadge
                storeKey={best.store}
                size="md"
                onOpenMaps={onOpenMaps}
              />
              <svg
                className="chevron"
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
          </div>
        </div>

        <div className="accordion-body">
          <div className="accordion-inner">
            <div className="store-rows">
              {offers.map((o, idx) => {
                const st = STORES[o.store];
                const isCheapest = idx === 0;
                const diff = o.effectivePrice - best.effectivePrice;
                const diffPct =
                  best.effectivePrice > 0
                    ? Math.round((diff / best.effectivePrice) * 100)
                    : 0;
                return (
                  <div
                    key={`${o.store}-${o.unitQty}-${idx}`}
                    className={`store-row ${isCheapest ? 'is-cheapest' : ''}`}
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
                        {o.promoTag && !o.usingPlus && (
                          <span className="badge badge-promo">{o.promoTag}</span>
                        )}
                        {o.unitQty > 1 && (
                          <span className="badge badge-bulto">
                            Bulto x{o.unitQty}
                            {o.bultoTotal ? ` (${formatArs(o.bultoTotal)})` : ''}
                          </span>
                        )}
                      </div>
                      <div className="store-addr">{st.branchShort}</div>
                    </div>
                    <div className="store-price-col">
                      <div className="store-price">
                        {formatArs(o.effectivePrice)}
                      </div>
                      {isCheapest ? (
                        <div className="store-diff best">Más barato</div>
                      ) : (
                        <div className="store-diff">
                          +{formatArs(diff)}
                          {diffPct > 0 ? ` (+${diffPct}%)` : ''}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="map-hint-row">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                <span>Tocá cualquier logo para abrir la sucursal en Google Maps</span>
              </div>
            </div>
          </div>
        </div>
      </article>
    );
  }
);
