"use client";

import {
  createContext,
  useContext,
  useMemo,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  useRef,
  useLayoutEffect,
  type ReactNode,
} from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/shared/AuthProvider";

export type CartProduct = {
  id: number;
  name: string;
  price: number;
  original_price?: number | null;
  image_url?: string | null;
  category?: string | null;
  stock?: number | null;
  quantity_unit?: string;
  customer_price?: number;
  original_customer_price?: number | null;
  price_verified?: boolean;
};
export type CartItem = CartProduct & { quantity: number };

type CartContextType = {
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  addItem: (product: CartProduct) => void;
  removeItem: (productId: number) => void;
  updateQuantity: (productId: number, quantity: number) => void;
  clearCart: () => void;
  pricingStatus: "loading" | "ready" | "error";
  syncStatus: "local" | "loading" | "syncing" | "synced" | "error";
};

const STORAGE_KEY = "selbu-market-cart";
const CART_EVENT = "selbu-cart-updated";

type AccountCartOperation = { id: string; productId: number; quantity: number };
type AccountCartBackup = { items: CartItem[]; pending: AccountCartOperation[] };
const accountCartWriteQueues = new Map<string, Promise<void>>();
const accountStorageKey = (userId: string) => `selbu-market-cart:${userId}`;

function readAccountCartBackup(userId: string): AccountCartBackup {
  try {
    const raw = localStorage.getItem(accountStorageKey(userId));
    if (!raw) return { items: [], pending: [] };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { items: [], pending: [] };
    const value = parsed as { items?: unknown; pending?: unknown };
    return {
      items: Array.isArray(value.items) ? parseCart(JSON.stringify(value.items)) : [],
      pending: Array.isArray(value.pending) ? value.pending.filter((item): item is AccountCartOperation =>
        Boolean(item && typeof item === "object" &&
          typeof (item as AccountCartOperation).id === "string" &&
          Number.isSafeInteger((item as AccountCartOperation).productId) &&
          Number.isInteger((item as AccountCartOperation).quantity)
        )
      ) : [],
    };
  } catch {
    return { items: [], pending: [] };
  }
}

function writeAccountCartBackup(userId: string, backup: AccountCartBackup) {
  try {
    localStorage.setItem(accountStorageKey(userId), JSON.stringify(backup));
    window.dispatchEvent(new Event(CART_EVENT));
  } catch (error) {
    console.error("SELBU LOCAL ACCOUNT CART BACKUP ERROR:", error);
  }
}

async function writeAccountCartOperation(
  userId: string,
  operation: AccountCartOperation
): Promise<string | null> {
  const queueKey = `${userId}:${operation.productId}`;
  const previous = accountCartWriteQueues.get(queueKey) ?? Promise.resolve();
  const task = previous.catch(() => undefined).then(async () => {
    const result = operation.quantity <= 0
      ? await supabase.from("user_cart_items").delete()
          .eq("user_id", userId).eq("product_id", operation.productId)
      : await supabase.from("user_cart_items").upsert({
          user_id: userId,
          product_id: operation.productId,
          quantity: Math.min(99, operation.quantity),
        }, { onConflict: "user_id,product_id" });
    if (result.error) throw new Error(result.error.message);
  });
  accountCartWriteQueues.set(queueKey, task);
  try {
    await task;
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Cart synchronization failed.";
  } finally {
    if (accountCartWriteQueues.get(queueKey) === task) accountCartWriteQueues.delete(queueKey);
  }
}

function unpricedBackupItems(items: CartItem[]) {
  return items.map((item) => ({
    ...item,
    customer_price: undefined,
    original_customer_price: null,
    price_verified: false,
  }));
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function getCommissionRate(price: number): number {
  if (price <= 50000) return 12;
  if (price <= 200000) return 15;
  return 20;
}
export function getCommissionAmount(price: number): number {
  return Math.round(((price * getCommissionRate(price)) / 100) * 100) / 100;
}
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
function saveGuestCart(items: CartItem[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  window.dispatchEvent(new Event(CART_EVENT));
}
function parseCart(snapshot: string): CartItem[] {
  try {
    const parsed: unknown = JSON.parse(snapshot);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is CartItem =>
      item && typeof item.id === "number" && Number.isSafeInteger(item.id) &&
      typeof item.name === "string" && typeof item.price === "number" &&
      Number.isFinite(item.price) && typeof item.quantity === "number" &&
      Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 99
    );
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const guestSnapshot = useSyncExternalStore(subscribe, getCartSnapshot, getServerSnapshot);
  const [accountItems, setAccountItems] = useState<CartItem[]>([]);
  const [cartOwnerId, setCartOwnerId] = useState<string | null>(null);
  const [pricingStatus, setPricingStatus] = useState<"loading" | "ready" | "error">("loading");
  const [syncStatus, setSyncStatus] = useState<"local" | "loading" | "syncing" | "synced" | "error">("loading");

  const items = useMemo(
    () => user ? (cartOwnerId === user.id ? accountItems : []) : parseCart(guestSnapshot),
    [user, cartOwnerId, accountItems, guestSnapshot]
  );
  const latestItemsRef = useRef(items);
  useLayoutEffect(() => {
    latestItemsRef.current = items;
  }, [items]);
  const userId = user?.id ?? null;

  // On sign-in, merge any guest cart into the account cart once, then use the
  // database as the durable source across browsers and devices.
  // On sign-in, restore local pending writes, merge guest items, and reload
  // the authoritative account cart from Supabase.
  useEffect(() => {
    if (authLoading) return;
    let active = true;

    async function loadAccountCart() {
      if (!user) {
        setCartOwnerId(null);
        setAccountItems([]);
        setPricingStatus("ready");
        setSyncStatus("local");
        return;
      }

      setPricingStatus("loading");
      setSyncStatus("loading");
      const backup = readAccountCartBackup(user.id);
      const restoreLocalBackup = () => {
        if (!active || backup.items.length === 0) return false;
        setAccountItems(unpricedBackupItems(backup.items));
        setCartOwnerId(user.id);
        setPricingStatus("error");
        setSyncStatus("error");
        return true;
      };

      const { data: existingRows, error: existingError } = await supabase
        .from("user_cart_items")
        .select("product_id,quantity")
        .eq("user_id", user.id);

      if (existingError) {
        console.error("SELBU ACCOUNT CART LOAD ERROR:", existingError.message);
        if (!restoreLocalBackup() && active) {
          setPricingStatus("error");
          setSyncStatus("error");
        }
        return;
      }

      const quantities = new Map<number, number>();
      for (const row of existingRows ?? []) quantities.set(Number(row.product_id), Number(row.quantity));
      const guestItems = parseCart(getCartSnapshot());
      for (const item of guestItems) {
        quantities.set(item.id, Math.min(99, (quantities.get(item.id) ?? 0) + item.quantity));
      }

      if (guestItems.length > 0) {
        const mergedRows = [...quantities.entries()].map(([product_id, quantity]) => ({
          user_id: user.id, product_id, quantity,
        }));
        const { error: mergeError } = await supabase
          .from("user_cart_items")
          .upsert(mergedRows, { onConflict: "user_id,product_id" });
        if (mergeError) {
          console.error("SELBU GUEST CART MERGE ERROR:", mergeError.message);
          if (!restoreLocalBackup() && active) {
            setPricingStatus("error");
            setSyncStatus("error");
          }
          return;
        }
        localStorage.removeItem(STORAGE_KEY);
        window.dispatchEvent(new Event(CART_EVENT));
      }

      // Replay the latest pending local mutation for each product. This covers
      // a browser closing or power loss before Supabase acknowledged a cart write.
      const pendingBackup = readAccountCartBackup(user.id);
      if (pendingBackup.pending.length > 0) {
        const latestOperations = new Map<number, AccountCartOperation>();
        for (const operation of pendingBackup.pending) latestOperations.set(operation.productId, operation);
        for (const operation of latestOperations.values()) {
          const writeError = await writeAccountCartOperation(user.id, operation);
          if (writeError) {
            console.error("SELBU ACCOUNT CART OUTBOX REPLAY ERROR:", writeError);
            if (!restoreLocalBackup() && active) {
              setPricingStatus("error");
              setSyncStatus("error");
            }
            return;
          }
        }
        const processedIds = new Set([...latestOperations.values()].map((operation) => operation.id));
        const latestBackup = readAccountCartBackup(user.id);
        writeAccountCartBackup(user.id, {
          items: latestBackup.items,
          pending: latestBackup.pending.filter((operation) => !processedIds.has(operation.id)),
        });
      }

      const { data: rows, error: rowsError } = await supabase
        .from("user_cart_items")
        .select("product_id,quantity")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false });

      if (rowsError) {
        console.error("SELBU ACCOUNT CART READ ERROR:", rowsError.message);
        if (!restoreLocalBackup() && active) {
          setPricingStatus("error");
          setSyncStatus("error");
        }
        return;
      }

      const ids = (rows ?? []).map((row) => Number(row.product_id));
      if (ids.length === 0) {
        if (active) {
          setAccountItems([]);
          setCartOwnerId(user.id);
          setPricingStatus("ready");
          setSyncStatus("synced");
          writeAccountCartBackup(user.id, { items: [], pending: readAccountCartBackup(user.id).pending });
        }
        return;
      }

      const { data: products, error: productsError } = await supabase
        .from("products")
        .select("id,name,price,image_url,category,stock,quantity_unit")
        .in("id", ids);

      if (productsError) {
        console.error("SELBU ACCOUNT CART PRODUCTS ERROR:", productsError.message);
        if (!restoreLocalBackup() && active) {
          setPricingStatus("error");
          setSyncStatus("error");
        }
        return;
      }

      const productMap = new Map((products ?? []).map((product) => [Number(product.id), product]));
      const loaded: CartItem[] = (rows ?? []).flatMap((row) => {
        const product = productMap.get(Number(row.product_id));
        if (!product) return [];
        return [{
          id: Number(product.id),
          name: product.name,
          price: Number(product.price),
          image_url: product.image_url,
          category: product.category,
          stock: product.stock == null ? null : Number(product.stock),
          quantity_unit: product.quantity_unit ?? "piece",
          quantity: Number(row.quantity),
        }];
      });

      if (active) {
        setAccountItems(loaded);
        setCartOwnerId(user.id);
        setPricingStatus("loading");
        const remaining = readAccountCartBackup(user.id).pending;
        setSyncStatus(remaining.length ? "error" : "synced");
        writeAccountCartBackup(user.id, { items: loaded, pending: remaining });
      }
    }

    let loadingPromise: Promise<void> | null = null;
    let reloadRequested = false;
    const scheduleLoad = () => {
      if (loadingPromise) {
        reloadRequested = true;
        return;
      }
      loadingPromise = loadAccountCart().finally(() => {
        loadingPromise = null;
        if (reloadRequested && active) {
          reloadRequested = false;
          scheduleLoad();
        }
      });
    };

    scheduleLoad();
    window.addEventListener("online", scheduleLoad);
    const channel = user
      ? supabase.channel(`selbu-account-cart-${user.id}`)
          .on("postgres_changes", {
            event: "*",
            schema: "public",
            table: "user_cart_items",
            filter: `user_id=eq.${user.id}`,
          }, scheduleLoad)
          .subscribe()
      : null;

    return () => {
      active = false;
      window.removeEventListener("online", scheduleLoad);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [user, authLoading]);

  const productIdsKey = items.map((item) => item.id).sort((a, b) => a - b).join(",");

  useEffect(() => {
    let active = true;
    async function refreshPrices() {
      if (!productIdsKey) {
        if (active && (!userId || cartOwnerId === userId)) setPricingStatus("ready");
        return;
      }
      if (userId && cartOwnerId !== userId) return;

      setPricingStatus("loading");
      const ids = productIdsKey.split(",").map(Number);
      const pricingMap = new Map<number, {
        effective_seller_price: number;
        customer_price: number;
        original_customer_price: number | null;
        original_seller_price: number | null;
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
            effective_seller_price: Number(row.effective_seller_price),
            customer_price: Number(row.customer_price),
            original_customer_price: row.original_customer_price == null ? null : Number(row.original_customer_price),
            original_seller_price: row.original_seller_price == null ? null : Number(row.original_seller_price),
          });
        }
      }
      if (!active) return;

      // Keep the latest quantity/optimistic cart fields. A user may change
      // quantity while the price RPC is still in flight for the same product IDs.
      const refreshed = latestItemsRef.current.map((item) => {
        const pricing = pricingMap.get(item.id);
        if (!pricing) return {
          ...item, customer_price: undefined, original_customer_price: null,
          original_price: null, price_verified: false,
        };
        return {
          ...item, price: pricing.effective_seller_price,
          customer_price: pricing.customer_price,
          original_customer_price: pricing.original_customer_price,
          original_price: pricing.original_seller_price,
          price_verified: true,
        };
      });

      if (userId) setAccountItems(refreshed);
      else saveGuestCart(refreshed);
      setPricingStatus("ready");
    }
    void refreshPrices();
    return () => { active = false; };
  }, [productIdsKey, userId, cartOwnerId]);

  const persistAccountItem = useCallback(async (productId: number, quantity: number, snapshot: CartItem[]) => {
    if (!user) return;
    const operation: AccountCartOperation = {
      id: crypto.randomUUID(),
      productId,
      quantity: Math.min(99, Math.max(0, quantity)),
    };
    const existingBackup = readAccountCartBackup(user.id);
    writeAccountCartBackup(user.id, {
      items: snapshot,
      pending: [...existingBackup.pending, operation],
    });
    setSyncStatus("syncing");

    // Share the same per-account/product queue with offline replay so an old
    // outbox operation can never overwrite a newer quantity change.
    const writeError = await writeAccountCartOperation(user.id, operation);
    if (writeError) {
      console.error("SELBU CART SYNC ERROR:", writeError);
      setSyncStatus("error");
      return;
    }

    const latestBackup = readAccountCartBackup(user.id);
    const pending = latestBackup.pending.filter((item) => item.id !== operation.id);
    writeAccountCartBackup(user.id, { items: latestBackup.items, pending });
    setSyncStatus(pending.length > 0 ? "syncing" : "synced");
  }, [user]);

  const addItem = useCallback((product: CartProduct) => {
    const existing = items.find((item) => item.id === product.id);
    const nextQuantity = Math.min(99, (existing?.quantity ?? 0) + 1);
    if (product.stock != null && nextQuantity > product.stock) return;
    if (user) {
      if (cartOwnerId !== user.id) return;
      const nextItems = existing
        ? items.map((item) => item.id === product.id ? { ...item, ...product, quantity: nextQuantity } : item)
        : [...items, { ...product, quantity: 1 }];
      setAccountItems(nextItems);
      void persistAccountItem(product.id, nextQuantity, nextItems);
      return;
    }
    saveGuestCart(existing
      ? items.map((item) => item.id === product.id ? { ...item, ...product, quantity: nextQuantity } : item)
      : [...items, { ...product, quantity: 1 }]);
  }, [items, user, cartOwnerId, persistAccountItem]);

  const removeItem = useCallback((productId: number) => {
    if (user) {
      const nextItems = items.filter((item) => item.id !== productId);
      setAccountItems(nextItems);
      void persistAccountItem(productId, 0, nextItems);
    } else saveGuestCart(items.filter((item) => item.id !== productId));
  }, [items, user, persistAccountItem]);

  const updateQuantity = useCallback((productId: number, quantity: number) => {
    if (!Number.isInteger(quantity) || quantity < 1) {
      removeItem(productId);
      return;
    }
    const target = items.find((item) => item.id === productId);
    if (!target) return;
    const safeQuantity = Math.min(99, target.stock != null ? Math.min(quantity, target.stock) : quantity);
    if (user) {
      const nextItems = items.map((item) => item.id === productId ? { ...item, quantity: safeQuantity } : item);
      setAccountItems(nextItems);
      void persistAccountItem(productId, safeQuantity, nextItems);
    } else {
      saveGuestCart(items.map((item) => item.id === productId ? { ...item, quantity: safeQuantity } : item));
    }
  }, [items, user, persistAccountItem, removeItem]);

  const clearCart = useCallback(() => {
    if (user) {
      const currentItems = items;
      setAccountItems([]);
      if (currentItems.length === 0) {
        writeAccountCartBackup(user.id, { items: [], pending: readAccountCartBackup(user.id).pending });
        return;
      }
      setSyncStatus("syncing");
      void Promise.all(currentItems.map((item) => persistAccountItem(item.id, 0, []))).then(() => {
        setSyncStatus(readAccountCartBackup(user.id).pending.length ? "error" : "synced");
      });
    } else saveGuestCart([]);
  }, [items, user, persistAccountItem]);

  const value = useMemo<CartContextType>(() => ({
    items,
    itemCount: items.reduce((total, item) => total + item.quantity, 0),
    subtotal: items.reduce((total, item) =>
      total + (item.price_verified ? (item.customer_price ?? 0) : 0) * item.quantity, 0),
    pricingStatus,
    syncStatus,
    addItem,
    removeItem,
    updateQuantity,
    clearCart,
  }), [items, pricingStatus, syncStatus, addItem, removeItem, updateQuantity, clearCart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}
