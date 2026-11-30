
"use client";

import { useLanguage } from "./LanguageProvider";

export default function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="flex items-center gap-1 rounded-full border border-[#e9e4db] p-1 text-[11px]">
      <button
        type="button"
        onClick={() => setLanguage("sw")}
        className={`rounded-full px-3 py-2 transition ${
          language === "sw"
            ? "bg-[#25241f] text-white"
            : "text-[#77736b] hover:text-black"
        }`}
      >
        SW
      </button>

      <button
        type="button"
        onClick={() => setLanguage("en")}
        className={`rounded-full px-3 py-2 transition ${
          language === "en"
            ? "bg-[#25241f] text-white"
            : "text-[#77736b] hover:text-black"
        }`}
      >
        EN
      </button>
    </div>
  );
}
