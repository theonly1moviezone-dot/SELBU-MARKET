"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";

type Language = "sw" | "en";
type LanguageContextType = { language: Language; setLanguage: (language: Language) => void };

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: ReactNode }) {
  // Render immediately in Swahili so public pages are server-renderable and
  // do not disappear while browser preferences are being restored.
  const [language, setLanguageState] = useState<Language>("sw");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("celeb-market-language");
      if (saved === "sw" || saved === "en") setLanguageState(saved);
    } catch {
      // Storage may be unavailable in private browsing; keep the default.
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  function setLanguage(nextLanguage: Language) {
    setLanguageState(nextLanguage);
    try { localStorage.setItem("celeb-market-language", nextLanguage); } catch {
      // The language still changes for this session if storage is blocked.
    }
  }

  return <LanguageContext.Provider value={{ language, setLanguage }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used inside LanguageProvider");
  return context;
}