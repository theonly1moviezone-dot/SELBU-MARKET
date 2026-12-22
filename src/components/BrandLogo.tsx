import Image from "next/image";

type BrandLogoProps = {
  size?: "small" | "medium" | "large";
  showTagline?: boolean;
  tone?: "dark" | "light";
};

export default function BrandLogo({
  size = "medium",
  showTagline = true,
  tone = "dark",
}: BrandLogoProps) {
  const sizes = {
    small: {
      icon: "h-10 w-12",
      name: "text-xl",
      tagline: "text-[9px]",
      gap: "gap-2",
    },
    medium: {
      icon: "h-14 w-16",
      name: "text-2xl",
      tagline: "text-[10px]",
      gap: "gap-2.5",
    },
    large: {
      icon: "h-16 w-[76px] sm:h-[70px] sm:w-[84px]",
      name: "text-[23px] sm:text-[34px]",
      tagline: "text-[10px] sm:text-xs",
      gap: "gap-3",
    },
  };

  const current = sizes[size];

  return (
    <div className={`inline-flex shrink-0 items-center ${current.gap}`}>
      <Image
        src="/selbu-market-logo.png"
        alt="SELBU MARKET"
        width={160}
        height={126}
        priority
        className={`${current.icon} shrink-0 object-contain`}
      />

      <div className="flex min-w-0 flex-col justify-center">
        <div
          className={`${current.name} whitespace-nowrap font-black leading-[0.95] tracking-[-0.065em]`}
        >
          <span className="text-[#e79508]">SELBU</span>
          <span className={`ml-1 ${tone === "light" ? "text-white" : "text-[#171614]"}`}>MARKET</span>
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
