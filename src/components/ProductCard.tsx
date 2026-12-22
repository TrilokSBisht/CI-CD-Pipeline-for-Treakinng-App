import { Heart, Plus } from 'lucide-react';
import type { ProductDTO } from '../types/shop.ts';
import { discountPercent, formatInr } from '../lib/format.ts';
import { ProductVisual } from './ProductVisual.tsx';

interface ProductCardProps {
  product: ProductDTO;
  isWishlisted: boolean;
  onOpen: (slug: string) => void;
  onAddToCart: (product: ProductDTO) => void;
  onToggleWishlist: (productId: number) => void;
}

export function ProductCard({
  product,
  isWishlisted,
  onOpen,
  onAddToCart,
  onToggleWishlist,
}: ProductCardProps) {
  const pctOff = discountPercent(product.priceInr, product.compareAtPriceInr);
  const outOfStock = product.stockQty <= 0;

  return (
    <article className="group flex flex-col bg-white border border-[#D5DBD7] hover:border-[#9AA7A0] transition-all duration-200 hover:-translate-y-0.5 rounded-md overflow-hidden">
      <div className="relative aspect-[4/3] w-full bg-[#ECEFEE] overflow-hidden">
        <button
          type="button"
          onClick={() => onOpen(product.slug)}
          className="w-full h-full block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D3D31]"
          aria-label={`View ${product.name}`}
        >
          <ProductVisual
            src={product.images[0]}
            alt={product.name}
            visualKey={product.visualKey}
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </button>

        <button
          type="button"
          onClick={() => onToggleWishlist(product.id)}
          aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          className={`absolute top-3 right-3 h-9 w-9 rounded-full flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D3D31] ${
            isWishlisted
              ? 'bg-[#1D3D31] text-white'
              : 'bg-white/90 text-[#141917] hover:bg-white'
          }`}
        >
          <Heart className="w-4 h-4" fill={isWishlisted ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="p-4 flex flex-col flex-1 gap-2">
        <div className="flex items-center justify-between gap-2 text-xs text-[#4C5752]">
          <span className="truncate">{product.categoryName}</span>
          {pctOff ? (
            <span className="text-[#B45A1C] font-medium shrink-0 tabular-nums">{pctOff}% off</span>
          ) : outOfStock ? (
            <span className="text-[#8B2E24] font-medium shrink-0">Out of stock</span>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => onOpen(product.slug)}
          className="text-left text-[16px] font-semibold leading-snug text-[#141917] hover:text-[#1D3D31] transition-colors line-clamp-2 focus-visible:outline-none focus-visible:underline"
        >
          {product.name}
        </button>

        <div className="mt-auto pt-3 flex items-center justify-between gap-3 border-t border-[#ECEFEE]">
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-[15px] font-semibold text-[#141917]">
              {formatInr(product.priceInr)}
            </span>
            {product.compareAtPriceInr && product.compareAtPriceInr > product.priceInr ? (
              <span className="text-xs text-[#6B7771] line-through">
                {formatInr(product.compareAtPriceInr)}
              </span>
            ) : null}
          </div>

          <button
            type="button"
            disabled={outOfStock}
            onClick={() => onAddToCart(product)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded bg-[#1D3D31] text-white hover:bg-[#152E24] disabled:bg-[#C6CDC9] disabled:text-[#4C5752] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[#1D3D31]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{outOfStock ? 'Sold Out' : 'Add'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
