import Link from "next/link";
import { ProductCard, ProductCardProps } from "./product-card";

interface PriceDropsProps {
  products: ProductCardProps[];
}

export function PriceDrops({ products }: PriceDropsProps) {
  const curatedDeals = products.slice(0, 4);

  if (!curatedDeals || curatedDeals.length === 0) {
    return null;
  }

  return (
    <section data-midnight-section="true" className="relative">
      <div className="mb-5 flex items-center justify-between gap-2">
        <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#103f33] sm:text-3xl">
          Price drops
        </h2>
        <Link
          href="/search?sort=price_asc#products"
          className="group flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#b32032] hover:underline sm:text-sm"
        >
          <span>View all deals</span>
          <span className="transition-transform duration-200 group-hover:translate-x-1">→</span>
        </Link>
      </div>

      {/* Curated 4-Item Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        {curatedDeals.map((prod) => (
          <ProductCard
            key={prod.id}
            {...prod}
            isPriceDrop={true}
          />
        ))}
      </div>
    </section>
  );
}
