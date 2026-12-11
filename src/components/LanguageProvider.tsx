"use client";

import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";

type Language = "sw" | "en";
type LanguageContextType = { language: Language; setLanguage: (language: Language) => void };

const LANGUAGE_STORAGE_KEY = "celeb-market-language";
const LANGUAGE_CHANGE_EVENT = "selbu-language-change";
const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

function getStoredLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return saved === "en" ? "en" : "sw";
  } catch { return "sw"; }
}

function subscribeToLanguage(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(LANGUAGE_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(LANGUAGE_CHANGE_EVENT, callback);
  };
}

function getServerLanguage(): Language { return "sw"; }

export function LanguageProvider({ children }: { children: ReactNode }) {
  // useSyncExternalStore keeps the server snapshot deterministic (Swahili)
  // then restores the browser preference after hydration without blanking UI.
  const language = useSyncExternalStore(subscribeToLanguage, getStoredLanguage, getServerLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  function setLanguage(nextLanguage: Language) {
    try { localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage); } catch {
      // The language change is still broadcast for the current session.
    }
    window.dispatchEvent(new Event(LANGUAGE_CHANGE_EVENT));
  }

  return <LanguageContext.Provider value={{ language, setLanguage }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used inside LanguageProvider");
  return context;
}