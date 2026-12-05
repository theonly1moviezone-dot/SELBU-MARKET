
"use client";

import {
  createContext,
  useContext,
  useMemo,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { supabase } from "@/lib/supabase";

export type CartProduct = {
  id: number;
  name: string;
  /** @deprecated Seller price is accepted only for legacy callers and is never persisted or displayed. */
  price?: number;
  /** @deprecated Seller price is accepted only for legacy callers and is never persisted or displayed. */
  original_price?: number | null;
  image_url?: string | null;
  category?: string | null;
  stock?: number | null;
  customer_price?: number;
  original_customer_price?: number | null;
  price_verified?: boolean;
};

export type CartItem = CartProduct & {
  quantity: number;
};

type CartContextType = {
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  addItem: (product: CartProduct) => void;
  removeItem: (productId: number) => void;
  updateQuantity: (productId: number, quantity: number) => void;
  clearCart: () => void;
  pricingStatus: "loading" | "ready" | "error";
};

const STORAGE_KEY = "selbu-market-cart";
const CART_EVENT = "selbu-cart-updated";

const CartContext = createContext<CartContextType | undefined>(undefined);

// Viwango vya commission vya SELBU MARKET
export function getCommissionRate(price: number): number {
  if (price <= 50000) return 12;
  if (price <= 200000) return 15;
  return 20;
}

// Hesabu commission kwa usahihi wa decimal mbili.
export function getCommissionAmount(price: number): number {
  const rate = getCommissionRate(price);
  return Math.round(((price * rate) / 100) * 100) / 100;
}

// Bei ambayo mnunuzi anatakiwa kuona.
export function getCustomerPrice(price: number): number {
  return price + getCommissionAmount(price);
}

function getCartSnapshot() {
  if (typeof window === "undefined") return "[]";
  return localStorage.getItem(STORAGE_KEY) || "[]";
}

function getServerSnapshot() {
  return "[]";
}

function subscribe(callback: () => void) {
  window.addEventListener(CART_EVENT, callback);
  window.addEventListener("storage", callback);

  return () => {
    window.removeEventListener(CART_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function saveCart(items: CartItem[]) {
  // Never persist seller/base prices in browser storage. Older cart entries are
  // sanitized on the next cart write, including price refreshes and quantity changes.
  const safeItems = items.map((item) => {
    const safeItem = { ...item };
    delete safeItem.price;
    delete safeItem.original_price;
    return safeItem;
  });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(safeItems));
  window.dispatchEvent(new Event(CART_EVENT));
}

export function CartProvider({ children }: { children: ReactNode }) {
  const snapshot = useSyncExternalStore(
    subscribe,
    getCartSnapshot,
    getServerSnapshot
  );

  const [pricingStatus, setPricingStatus] = useState<"loading" | "ready" | "error">("loading");

  const items = useMemo<CartItem[]>(() => {
    try {
      const parsed: unknown = JSON.parse(snapshot);

      if (!Array.isArray(parsed)) return [];

      return parsed.filter(
        (item): item is CartItem =>
          item &&
          typeof item.id === "number" &&
          typeof item.name === "string" &&
          (item.price === undefined || (typeof item.price === "number" && Number.isFinite(item.price))) &&
          (item.customer_price === undefined || (typeof item.customer_price === "number" && Number.isFinite(item.customer_price) && item.customer_price >= 0)) &&
          (item.original_customer_price == null || (typeof item.original_customer_price === "number" && Number.isFinite(item.original_customer_price) && item.original_customer_price >= 0)) &&
          typeof item.quantity === "number" &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0
      );
    } catch {
      return [];
    }
  }, [snapshot]);

  const productIdsKey = items.map((item) => item.id).sort((a, b) => a - b).join(",");

  // Remove legacy seller-price fields already stored by earlier app versions.
  useEffect(() => {
    try {
      const parsed: unknown = JSON.parse(getCartSnapshot());
      if (Array.isArray(parsed) && parsed.some((item) => item && typeof item === "object" && ("price" in item || "original_price" in item))) {
        const validItems = parsed.filter((item) => item && typeof item === "object") as CartItem[];
        saveCart(validItems);
      }
    } catch {
      saveCart([]);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function refreshPrices() {
      if (!productIdsKey) {
        setPricingStatus("ready");
        return;
      }

      setPricingStatus("loading");
      const ids = productIdsKey.split(",").map(Number);
      const pricingMap = new Map<number, {
        customer_price: number;
        original_customer_price: number | null;
      }>();

      for (let index = 0; index < ids.length; index += 30) {
        const { data, error } = await supabase.rpc("get_selbu_product_customer_prices", {
          p_product_ids: ids.slice(index, index + 30),
        });

        if (error) {
          console.error("SELBU CART PRICE REFRESH ERROR:", error.message);
          if (active) setPricingStatus("error");
          return;
        }

        for (const row of data ?? []) {
          pricingMap.set(Number(row.product_id), {
            customer_price: Number(row.customer_price),
            original_customer_price: row.original_customer_price == null ? null : Number(row.original_customer_price),
          });
        }
      }

      if (!active) return;

      let current: CartItem[] = [];
      try {
        const parsed: unknown = JSON.parse(getCartSnapshot());
        if (Array.isArray(parsed)) current = parsed as CartItem[];
      } catch {
        current = [];
      }

      const refreshed = current.map((item) => {
        const pricing = pricingMap.get(item.id);
        if (!pricing) {
          return {
            ...item,
            customer_price: undefined,
            original_customer_price: null,
            price: undefined,
            original_price: null,
            price_verified: false,
          };
        }
        return {
          ...item,
          price: undefined,
          original_price: null,
          customer_price: pricing.customer_price,
          original_customer_price: pricing.original_customer_price,
          price_verified: true,
        };
      });

      saveCart(refreshed);
      setPricingStatus("ready");
    }

    void refreshPrices();
    return () => { active = false; };
  }, [productIdsKey]);

  const addItem = useCallback(
    (product: CartProduct) => {
      const current = items;
      const existing = current.find((item) => item.id === product.id);

      if (existing) {
        const nextQuantity = existing.quantity + 1;

        if (product.stock != null && nextQuantity > product.stock) return;

        saveCart(
          current.map((item) =>
            item.id === product.id
              ? { ...item, ...product, quantity: nextQuantity }
              : item
          )
        );

        return;
      }

      if (product.stock != null && product.stock < 1) return;

      saveCart([...current, { ...product, quantity: 1 }]);
    },
    [items]
  );

  const removeItem = useCallback(
    (productId: number) => {
      saveCart(items.filter((item) => item.id !== productId));
    },
    [items]
  );

  const updateQuantity = useCallback(
    (productId: number, quantity: number) => {
      if (!Number.isInteger(quantity) || quantity < 1) {
        saveCart(items.filter((item) => item.id !== productId));
        return;
      }

      saveCart(
        items.map((item) => {
          if (item.id !== productId) return item;

          const safeQuantity =
            item.stock != null ? Math.min(quantity, item.stock) : quantity;

          return { ...item, quantity: safeQuantity };
        })
      );
    },
    [items]
  );

  const clearCart = useCallback(() => {
    saveCart([]);
  }, []);

  const value = useMemo<CartContextType>(
    () => ({
      items,

      itemCount: items.reduce(
        (total, item) => total + item.quantity,
        0
      ),

      // Jumla ya mnunuzi: bei ya seller + commission.
      // Bei ya awali ya seller haibadilishwi kwenye cart.
      subtotal: items.reduce(
        (total, item) =>
          total + (item.price_verified ? (item.customer_price ?? 0) : 0) * item.quantity,
        0
      ),

      pricingStatus,
      addItem,
      removeItem,
      updateQuantity,
      clearCart,
    }),
    [items, pricingStatus, addItem, removeItem, updateQuantity, clearCart]
  );

  return (
    <CartContext.Provider value={value}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error("useCart must be used inside CartProvider");
  }

  return context;
}
