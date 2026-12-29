"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, Headphones, RefreshCw, ShieldCheck, Truck } from "lucide-react";
import { useSession } from "@/lib/supabase/hooks";
import { addToCart } from "@/server/cart";
import {
  ORDER_CANCEL_WINDOW_HOURS,
  ORDER_DELIVERY_DAYS,
  ORDER_DELIVERY_MS,
  ORDER_RETURN_WINDOW_HOURS,
} from "@/lib/order-policies";
import { Button } from "@/components/ui/button";
import { notifyCartFly, notifyCartUpdated } from "@/lib/cart-events";
import { Card, CardContent } from "@/components/ui/card";
import { ProductReviews } from "@/components/storefront/product-reviews";
import { RelatedProducts } from "@/components/storefront/related-products";
import type { ReviewStats } from "@/server/reviews";
import type { ProductCardProps } from "@/components/storefront/product-card";

interface ProductDetailProps {
  product: {
    id: string;
    slug: string;
    title: string;
    description: string;
    brand?: string | null;
    condition?: string | null;
    categoryName: string;
    resellerName: string;
    fulfillmentMode: string;
    mainVariantId: string;
    sku: string;
    priceCents: number;
    compareAtCents?: number | null;
    availableStock: number;
    images: string[];
  };
  relatedProducts: ProductCardProps[];
  reviewStats: ReviewStats;
}

export default function ProductDetailClient({
  product,
  relatedProducts,
  reviewStats,
}: ProductDetailProps) {
  const router = useRouter();
  const { data: session } = useSession();

  const [selectedImage, setSelectedImage] = useState<string>(
    product.images[0] ?? "https://images.unsplash.com/photo-1570222094114-d054a817e56b?w=800&auto=format&fit=crop"
  );
  const [quantity, setQuantity] = useState<number>(1);
  const [adding, setAdding] = useState(false);
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addedSuccess, setAddedSuccess] = useState(false);

  const price = (product.priceCents / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  const compareAt = product.compareAtCents ? (product.compareAtCents / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 }) : null;
  const savingsPct = product.compareAtCents && product.compareAtCents > product.priceCents
    ? Math.round(((product.compareAtCents - product.priceCents) / product.compareAtCents) * 100)
    : null;

  async function handleAddToCart(isBuyNow = false, triggerEl?: Element | null) {
    if (!session) {
      router.push(`/login?callbackUrl=/products/${product.id}`);
      return;
    }

    if (isBuyNow) setBuying(true);
    else setAdding(true);

    setError(null);
    setAddedSuccess(false);

    const res = await addToCart(product.mainVariantId, quantity);

    setAdding(false);
    setBuying(false);

    if (!res.ok) {
      setError(res.error);
    } else if (isBuyNow) {
      notifyCartUpdated(res.cartCount);
      router.push("/checkout");
    } else {
      notifyCartFly(triggerEl);
      notifyCartUpdated(res.cartCount);
      setAddedSuccess(true);
      setTimeout(() => setAddedSuccess(false), 3000);
    }
  }

  return (
    <main className="store-details mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Breadcrumb nav */}
      <div className="mb-6 flex items-center gap-2 text-xs font-medium text-navy-600">
        <a href="/" className="hover:text-ink">Storefront</a>
        <span>/</span>
        <span className="text-navy-400">{product.categoryName}</span>
        <span>/</span>
        <span className="text-ink truncate max-w-xs">{product.title}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        {/* Left Column: Image Gallery */}
        <div className="space-y-4">
          <div className="w-full h-96 sm:h-[480px] rounded-2xl border border-line bg-white overflow-hidden shadow-sm flex items-center justify-center p-4">
            <img src={selectedImage} alt={product.title} className="max-h-full max-w-full object-contain" />
          </div>

          {product.images.length > 1 && (
            <div className="flex items-center gap-3 overflow-x-auto pb-2">
              {product.images.map((img, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedImage(img)}
                  className={`w-20 h-20 rounded-card border overflow-hidden shrink-0 transition-all ${
                    selectedImage === img ? "border-navy-900 ring-2 ring-navy-900/20" : "border-line opacity-70 hover:opacity-100"
                  }`}
                >
                  <img src={img} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Pricing & Purchase Controls */}
        <div className="space-y-6">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs font-mono font-semibold uppercase bg-navy-50 text-navy-600 px-2.5 py-0.5 rounded">
                {product.categoryName}
              </span>
              {product.condition && (
                <span className="text-xs font-semibold bg-amber-400/20 text-amber-700 px-2.5 py-0.5 rounded">
                  {product.condition}
                </span>
              )}
            </div>

            <h1 className="text-3xl font-display font-bold text-ink">{product.title}</h1>
            <p className="text-xs text-navy-600 mt-1">Brand: <span className="font-semibold text-ink">{product.brand || "Verified Brand"}</span> • SKU: <span className="font-mono">{product.sku}</span></p>

            {/* Rating summary */}
            <div className="flex items-center gap-2 mt-3 text-xs text-navy-600">
              <span className="text-amber-500 font-bold">
                {"★".repeat(Math.round(reviewStats.averageRating))}
                {"☆".repeat(Math.max(0, 5 - Math.round(reviewStats.averageRating)))}
              </span>
              <span className="font-bold text-ink">{reviewStats.totalReviews ? reviewStats.averageRating : "—"}</span>
              <span>({reviewStats.totalReviews} reviews)</span>
            </div>
          </div>

          {/* Seller attribution block */}
          <div className="rounded-card bg-navy-50/70 border border-line p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-navy-900 text-amber-400 flex items-center justify-center font-bold text-xs">
                ✓
              </div>
              <div>
                <p className="text-xs font-bold text-ink">Sold by Verified Reseller</p>
                <p className="text-xs text-navy-600">{product.resellerName}</p>
              </div>
            </div>
            <span className="text-[10px] font-mono uppercase bg-success/15 text-success px-2 py-0.5 rounded">
              Verified Partner
            </span>
          </div>

          {/* Pricing area */}
          <div className="py-2 border-y border-line flex items-baseline gap-4">
            <span className="text-3xl font-bold text-navy-900">₹{price}</span>
            {compareAt && (
              <span className="text-lg text-navy-400 line-through">₹{compareAt}</span>
            )}
            {savingsPct && (
              <span className="text-xs font-bold text-success bg-success/10 px-2 py-0.5 rounded">
                Save {savingsPct}%
              </span>
            )}
          </div>

          {error && (
            <div className="rounded-card bg-danger/10 border border-danger/20 p-3 text-xs font-medium text-danger">
              ⚠️ {error}
            </div>
          )}

          {addedSuccess && (
            <div className="rounded-card bg-success/10 border border-success/20 p-3 text-xs font-medium text-success flex items-center justify-between">
              <span>✓ Added to shopping cart!</span>
              <a href="/cart" className="font-bold underline text-xs">View Cart →</a>
            </div>
          )}

          {/* Quantity and Actions */}
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <span className="text-xs font-semibold text-navy-600 uppercase">Quantity:</span>
              <div className="flex items-center rounded-card border border-line bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="px-3 py-1.5 text-xs font-bold text-navy-600 hover:bg-navy-50"
                >
                  -
                </button>
                <span className="px-3 py-1.5 text-xs font-bold text-ink">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity(Math.min(product.availableStock, quantity + 1))}
                  className="px-3 py-1.5 text-xs font-bold text-navy-600 hover:bg-navy-50"
                >
                  +
                </button>
              </div>
              <span className="text-xs text-navy-400">({product.availableStock} in stock)</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <div className="relative flex-1">
                <Button
                  variant="primary"
                  loading={adding}
                  onClick={(e) => handleAddToCart(false, e.currentTarget)}
                  className="w-full py-3 bg-navy-900 text-paper font-semibold hover:bg-navy-600 text-sm"
                >
                  {addedSuccess ? "Added — Wrapped!" : "Add to Cart"}
                </Button>
              </div>
              <Button
                variant="primary"
                loading={buying}
                onClick={() => handleAddToCart(true)}
                className="flex-1 py-3 bg-amber-500 text-navy-900 font-bold hover:bg-amber-600 text-sm"
              >
                Buy Now
              </Button>
            </div>
          </div>

          {/* Delivery, Quality Check & Return Promises */}
          <div className="rounded-card border border-line bg-white p-4 space-y-2.5 text-xs shadow-xs">
            <p className="font-bold text-ink text-sm">Cartygo Delivery &amp; Protection Policy</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-navy-700">
              <div className="flex items-start gap-2">
                <Truck className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Delivery within {ORDER_DELIVERY_DAYS} days</strong> (by{" "}
                  <span suppressHydrationWarning>
                    {new Date(Date.now() + ORDER_DELIVERY_MS).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                  )
                </span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="h-4 w-4 text-success shrink-0 mt-0.5" />
                <span>
                  <strong>Pre-Delivery Quality Check</strong> before dispatch
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Clock className="h-4 w-4 text-navy-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Cancel within {ORDER_CANCEL_WINDOW_HOURS} hour</strong> of ordering
                </span>
              </div>
              <div className="flex items-start gap-2">
                <RefreshCw className="h-4 w-4 text-navy-700 shrink-0 mt-0.5" />
                <span>
                  <strong>{ORDER_RETURN_WINDOW_HOURS}-hour return &amp; replacement</strong> after delivery
                </span>
              </div>
            </div>
            <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2 text-[11px] text-navy-600">
              <span>Delivery delayed or any issue? Notify us anytime.</span>
              <Link
                href="/support"
                className="inline-flex items-center gap-1 font-bold text-amber-700 hover:underline"
              >
                <Headphones className="h-3.5 w-3.5" />
                <span>Customer Care →</span>
              </Link>
            </div>
          </div>

          {/* Product Description */}
          <Card>
            <CardContent className="p-4 space-y-2 text-xs text-navy-600">
              <p className="font-bold text-ink text-sm mb-1">Product Description</p>
              <p className="leading-relaxed">{product.description}</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Customer Reviews & Ratings */}
      <ProductReviews
        productId={product.id}
        productSlug={product.slug}
        initialStats={reviewStats}
      />

      {/* Related Products Algorithm Grid */}
      <RelatedProducts products={relatedProducts} />
    </main>
  );
}
