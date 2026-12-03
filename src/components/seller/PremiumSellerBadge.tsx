import { Crown } from "lucide-react";

export default function PremiumSellerBadge({
  className = "",
}: {
  className?: string;
}) {
  return (
    <span
      title="This product is listed by a SELBU MARKET Premium Seller."
      aria-label="Premium Seller"
      className={`inline-flex items-center gap-1.5 rounded-full border border-[#d7a83d]/70 bg-[#2a2418]/95 px-2.5 py-1 text-[9px] font-extrabold tracking-[0.08em] text-[#f5cf73] shadow-sm ${className}`}
    >
      <Crown size={12} strokeWidth={2.5} aria-hidden="true" />
      PREMIUM SELLER
    </span>
  );
}
