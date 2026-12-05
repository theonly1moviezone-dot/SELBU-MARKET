
"use client";

import {
  createContext,
  useContext,
  useMemo,
  useCallback,
  useSyncExternalStore,
  type ReactNode,
} from "react";

export type CartProduct = {
  id: number;
  name: string;
  price: number;
  original_price?: number | null;
  image_url?: string | null;
  category?: string | null;
  stock?: number | null;
  customer_price?: number;
  original_customer_price?: number | null;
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
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  window.dispatchEvent(new Event(CART_EVENT));
}

export function CartProvider({ children }: { children: ReactNode }) {
  const snapshot = useSyncExternalStore(
    subscribe,
    getCartSnapshot,
    getServerSnapshot
  );

  const items = useMemo<CartItem[]>(() => {
    try {
      const parsed: unknown = JSON.parse(snapshot);

      if (!Array.isArray(parsed)) return [];

      return parsed.filter(
        (item): item is CartItem =>
          item &&
          typeof item.id === "number" &&
          typeof item.name === "string" &&
          typeof item.price === "number" &&
          Number.isFinite(item.price) &&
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
          total + (item.customer_price ?? getCustomerPrice(item.price)) * item.quantity,
        0
      ),

      addItem,
      removeItem,
      updateQuantity,
      clearCart,
    }),
    [items, addItem, removeItem, updateQuantity, clearCart]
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
