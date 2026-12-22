import React, { useEffect, useState } from 'react';
import type { Product } from '../types';

interface ProductThumbProps {
  product: Product;
  size?: 'md' | 'sm' | 'xs' | 'lg';
  onPreview?: (product: Product) => void;
}

export const ProductThumb: React.FC<ProductThumbProps> = ({
  product,
  size = 'md',
  onPreview,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [product.img]);

  const sizeClass = size === 'md' ? '' : size;

  if (!product.img || failed) {
    return (
      <span
        className={`prod-thumb ${sizeClass} placeholder`.trim()}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
          <line x1="12" y1="22.08" x2="12" y2="12" />
        </svg>
      </span>
    );
  }

  return (
    <button
      type="button"
      className={`prod-thumb ${sizeClass}`.trim()}
      onClick={(e) => {
        e.stopPropagation();
        onPreview?.(product);
      }}
      title="Ver foto ampliada"
      aria-label={`Ver foto de ${product.name}`}
    >
      <img
        src={product.img}
        alt={product.name}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    </button>
  );
};
