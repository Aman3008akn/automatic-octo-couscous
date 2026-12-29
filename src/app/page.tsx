import Link from "next/link";
import { searchCatalog } from "@/server/search";
import { HeroCarousel } from "@/components/storefront/hero-carousel";
import { ProductCard } from "@/components/storefront/product-card";
import { CartygoDrop } from "@/components/storefront/cartygo-drop";
import { PriceDrops } from "@/components/storefront/price-drops";
import { Footer } from "@/components/storefront/footer";
import { NewYearShop } from "@/components/storefront/new-year-shop";
import { AppDownloadBanner } from "@/components/storefront/app-download-banner";
import { getBanners } from "@/server/banners";
import { LiveRefresher } from "@/components/providers/realtime-provider";

export const revalidate = 60;

export default async function HomePage() {
  // Fetch products for storefront sections (reuse popularProducts slice for Cartygo Drop)
  const [{ items: popularProducts }, { items: dealProducts }, heroBanners] = await Promise.all([
    searchCatalog({ take: 24, sortBy: "newest", includeCount: false }),
    searchCatalog({ take: 4, sortBy: "price_asc", includeCount: false }),
    getBanners("HERO_CAROUSEL"),
  ]);
  const dropProducts = popularProducts.slice(0, 8);

  return (
    <div className="store-home min-h-screen bg-[#fffefa] flex flex-col">
      <LiveRefresher topics={["catalog"]} />
      <main className="mx-auto w-full max-w-[1360px] px-3 py-4 sm:px-6 sm:py-6 lg:px-10 flex-1 space-y-10 sm:space-y-14">
        <NewYearShop />
        <CartygoDrop products={dropProducts} />
        <HeroCarousel banners={heroBanners.length > 0 ? heroBanners : undefined} />
        <PriceDrops products={dealProducts} />

        <section id={dropProducts.length ? undefined : "new-year-picks"} className="scroll-mt-48 md:scroll-mt-40">
          <div className="mb-5 flex items-center justify-between gap-2">
            <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#0b1939] sm:text-3xl">
              Popular on Cartygo
            </h2>
            <Link
              href="/search#products"
              className="group flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#905b12] hover:underline sm:text-sm"
            >
              <span>Explore all</span>
              <span className="transition-transform duration-200 group-hover:translate-x-1">→</span>
            </Link>
          </div>

          {popularProducts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-white p-12 text-center text-navy-600">
              <p className="text-sm font-semibold text-navy-800">No products found in catalogue.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {popularProducts.map((prod) => (
                <ProductCard key={prod.id} {...prod} />
              ))}
            </div>
          )}
        </section>

        <AppDownloadBanner />
      </main>

      <Footer />
    </div>
  );
}
