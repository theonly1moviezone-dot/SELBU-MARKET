"use client";

import Image from "next/image";
import type { PaymentProvider } from "@/lib/payment-providers";

type Props = {
  provider: PaymentProvider;
  size?: "sm" | "md";
};

export default function PaymentProviderLogo({ provider, size = "md" }: Props) {
  const dimensions = size === "sm" ? "h-9 w-9" : "h-11 w-11";

  return (
    <span
      className={`flex ${dimensions} shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#eee7dc] bg-white p-1`}
      role="img"
      aria-label={`${provider.name} logo`}
      title={provider.logoVerificationStatus === "verified" ? provider.name : `${provider.name}: nembo rasmi inasubiri uthibitisho`}
    >
      {provider.logoPath && provider.logoVerificationStatus === "verified" ? (
        <Image
          src={provider.logoPath}
          alt={provider.name}
          width={40}
          height={40}
          unoptimized
          className="h-full w-full object-contain"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center rounded-lg bg-[#f5f1e9] px-1 text-center text-[8px] font-bold leading-tight text-[#82796b]">
          LOGO PENDING
        </span>
      )}
    </span>
  );
}
