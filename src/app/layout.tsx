import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SnowfallProvider } from "@/components/layout/snowfall-preference";
import { Header } from "@/components/layout/header";
import { SessionProvider } from "@/components/providers/session-provider";
import { PwaLaunchAnimation } from "@/components/pwa/pwa-launch-animation";
import { PwaZoomLock } from "@/components/pwa/pwa-zoom-lock";
import { PwaBottomNav } from "@/components/pwa/pwa-bottom-nav";
import { ChristmasEffects } from "@/components/layout/christmas-effects";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#073c32",
};

export const metadata: Metadata = {
  title: "Cartygo — Verified Reseller Marketplace",
  description: "The trusted reseller-only marketplace for verified products.",
  manifest: "/manifest.json",
  icons: { icon: "/icons/christmas.png" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover"
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:wght@600;700;800&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-paper text-ink font-body flex flex-col antialiased">
        <SessionProvider>
          <SnowfallProvider>
            <PwaZoomLock />
            <PwaLaunchAnimation />
            <ChristmasEffects />
            <Header />
            <div className="store-content relative z-10 flex-1">{children}</div>
            <footer className="store-legal relative z-10 border-t border-line bg-paper py-8 text-center text-xs text-navy-400 transition-colors duration-[590ms]">
              <div className="mx-auto max-w-7xl px-6 flex flex-col md:flex-row items-center justify-between gap-4">
                <p>© {new Date().getFullYear()} Cartygo Marketplace Inc. All rights reserved.</p>
                <div className="flex flex-wrap items-center justify-center gap-5 text-navy-600 font-medium">
                  <span>Quality Checked Before Delivery</span>
                  <span>7-Day Delivery Promise</span>
                  <span>1-Hr Cancel • 72-Hr Return/Replace</span>
                  <a href="/support" className="text-amber-700 font-semibold hover:underline">
                    Customer Care
                  </a>
                </div>
              </div>
            </footer>
            <PwaBottomNav />
          </SnowfallProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
