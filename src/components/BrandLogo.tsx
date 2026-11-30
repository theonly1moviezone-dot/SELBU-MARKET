
type BrandLogoProps = {
  size?: "small" | "medium" | "large";
  showTagline?: boolean;
};

export default function BrandLogo({
  size = "medium",
  showTagline = true,
}: BrandLogoProps) {
  const sizes = {
    small: {
      container: "h-10 w-10",
      icon: "h-7 w-7",
      name: "text-xl",
      tagline: "text-[9px]",
      gap: "gap-2",
    },
    medium: {
      container: "h-14 w-14",
      icon: "h-10 w-10",
      name: "text-2xl",
      tagline: "text-[10px]",
      gap: "gap-2.5",
    },
    large: {
      container: "h-16 w-16 sm:h-[70px] sm:w-[70px]",
      icon: "h-12 w-12 sm:h-[54px] sm:w-[54px]",
      name: "text-[23px] sm:text-[34px]",
      tagline: "text-[10px] sm:text-xs",
      gap: "gap-3",
    },
  };

  const current = sizes[size];

  return (
    <div className={`inline-flex shrink-0 items-center ${current.gap}`}>
      {/* SHOPPING BAG ICON */}
      <div
        className={`${current.container} flex shrink-0 items-center justify-center rounded-2xl bg-[#e79508] shadow-[0_5px_14px_rgba(231,149,8,0.25)]`}
      >
        <svg
          viewBox="0 0 48 48"
          className={current.icon}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="SELBU MARKET shopping bag"
        >
          {/* Bag handle */}
          <path
            d="M16 18V13C16 8.6 19.1 5.5 24 5.5C28.9 5.5 32 8.6 32 13V18"
            stroke="#292622"
            strokeWidth="3.5"
            strokeLinecap="round"
          />

          {/* Main shopping bag */}
          <path
            d="M9 17.5H39L36.2 41.5H11.8L9 17.5Z"
            fill="#292622"
          />

          {/* Bag top detail */}
          <path
            d="M17 25V22.5C17 18.8 19.7 16.5 24 16.5C28.3 16.5 31 18.8 31 22.5V25"
            stroke="#e79508"
            strokeWidth="2.4"
            strokeLinecap="round"
          />

          {/* Brand sparkle */}
          <path
            d="M24 28L25.2 31.2L28.5 32.5L25.2 33.7L24 37L22.8 33.7L19.5 32.5L22.8 31.2L24 28Z"
            fill="#e79508"
          />
        </svg>
      </div>

      {/* BRAND NAME */}
      <div className="flex min-w-0 flex-col justify-center">
        <div
          className={`${current.name} whitespace-nowrap font-black leading-[0.95] tracking-[-0.065em]`}
        >
          <span className="text-[#e79508]">SELBU</span>
          <span className="ml-1 text-[#171614]">MARKET</span>
        </div>

        {showTagline && (
          <p
            className={`${current.tagline} mt-1 font-semibold tracking-[0.04em] text-[#625f58]`}
          >
            Soko lako la mtandaoni.
          </p>
        )}
      </div>
    </div>
  );
}
