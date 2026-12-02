
"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";

type Language = "sw" | "en";

type LanguageContextType = {
  language: Language;
  setLanguage: (language: Language) => void;
};

const LanguageContext = createContext<LanguageContextType | undefined>(
  undefined
);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>("sw");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      const savedLanguage = localStorage.getItem("celeb-market-language");

      if (!active) return;

      if (savedLanguage === "sw" || savedLanguage === "en") {
        setLanguageState(savedLanguage);
      }

      setReady(true);
    });

    return () => {
      active = false;
    };
  }, []);

  function setLanguage(nextLanguage: Language) {
    setLanguageState(nextLanguage);
    localStorage.setItem("celeb-market-language", nextLanguage);
  }

  if (!ready) return null;

  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);

  if (!context) {
    throw new Error(
      "useLanguage must be used inside LanguageProvider"
    );
  }

  return context;
}
