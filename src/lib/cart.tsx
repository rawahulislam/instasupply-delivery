import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';

import type { Product } from './types';

type CartValue = {
  quantities: Record<string, number>;
  setQuantity: (productId: string, qty: number) => void;
  clear: () => void;
  count: number;
  totalCents: (products: Product[]) => number;
};

const CartContext = createContext<CartValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  const setQuantity = useCallback((productId: string, qty: number) => {
    setQuantities((q) => {
      const next = { ...q };
      if (qty <= 0) delete next[productId];
      else next[productId] = Math.min(20, qty);
      return next;
    });
  }, []);

  const value = useMemo<CartValue>(
    () => ({
      quantities,
      setQuantity,
      clear: () => setQuantities({}),
      count: Object.values(quantities).reduce((a, b) => a + b, 0),
      // Display only. The server prices the order again from the database.
      totalCents: (products) =>
        products.reduce((sum, p) => sum + (quantities[p.id] ?? 0) * p.price_cents, 0),
    }),
    [quantities, setQuantity],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
