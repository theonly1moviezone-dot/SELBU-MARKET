import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "./globals.css";
import { LanguageProvider } from "@/components/LanguageProvider";
import { AuthProvider } from "@/components/shared/AuthProvider";
import { CartProvider } from "@/components/cart/CartProvider";
import SELBUChat from "@/components/ai/SELBUChat";
import { defaultSiteMetadata } from "@/lib/site-config";

export const metadata: Metadata = defaultSiteMetadata;

export const viewport: Viewport = {
  themeColor: "#e79508",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="sw" dir="ltr">
      <body>
        <Suspense fallback={<div className="grid min-h-screen place-items-center bg-[#fffaf4] px-4 text-sm font-semibold text-[#746b61]">Inafungua SELBU MARKET…</div>}>
          <LanguageProvider>
            <AuthProvider>
              <CartProvider>
                {children}
                <SELBUChat />
              </CartProvider>
            </AuthProvider>
          </LanguageProvider>
        </Suspense>
      </body>
    </html>
  );
}