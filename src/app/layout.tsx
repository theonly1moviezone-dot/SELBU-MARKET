
import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "@/components/LanguageProvider";
import { AuthProvider } from "@/components/shared/AuthProvider";
import { CartProvider } from "@/components/cart/CartProvider";
import SELBUChat from "@/components/ai/SELBUChat";

export const metadata: Metadata = {
  title: "SELBU MARKET | Buy & Sell Online",
  description:
    "SELBU MARKET ni jukwaa la kununua na kuuza bidhaa mbalimbali kwa urahisi. Nunua bidhaa unazohitaji au uza bidhaa zako nasi.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="sw">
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
