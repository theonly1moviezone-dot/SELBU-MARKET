import type { Metadata, Viewport } from "next";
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
        <LanguageProvider>
          <AuthProvider>
            <CartProvider>
              {children}
              <SELBUChat />
            </CartProvider>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}