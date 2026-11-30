
import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "@/components/LanguageProvider";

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
          {children}
        </LanguageProvider>
      </body>
    </html>
  );
}
