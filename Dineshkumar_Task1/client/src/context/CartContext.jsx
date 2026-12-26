import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';

const CartContext = createContext(null);

const MAX_ITEM_QTY = 20;
const MAX_TOTAL_QTY = 50;

const getStorageKey = (user) => {
  if (!user || user.role !== 'user') return null;
  const identifier = user._id || user.id || user.email || 'default';
  return `slicecraft_cart_${identifier}`;
};

const buildCartKey = (draft) => {
  if (draft.type === 'variety' && draft.pizzaId) {
    return `variety:${draft.pizzaId}`;
  }
  const vegKey = (draft.selections?.vegetables || [])
    .map((v) => String(v._id))
    .sort()
    .join(',');
  return `custom:${draft.selections?.base?._id || ''}|${draft.selections?.sauce?._id || ''}|${draft.selections?.cheese?._id || ''}|${vegKey}`;
};

export function CartProvider({ children }) {
  const { user } = useAuth();
  const storageKey = getStorageKey(user);

  const [items, setItems] = useState([]);
  const [loadedKey, setLoadedKey] = useState(null);

  useEffect(() => {
    if (!storageKey) {
      setItems([]);
      setLoadedKey(null);
      return;
    }

    try {
      const saved = localStorage.getItem(storageKey);
      const parsed = saved ? JSON.parse(saved) : [];
      setItems(Array.isArray(parsed) ? parsed : []);
    } catch {
      setItems([]);
    }
    setLoadedKey(storageKey);
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey || loadedKey !== storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
    } catch {
      // Ignore quota errors on restricted browsers
    }
  }, [items, storageKey, loadedKey]);

  const addItem = useCallback(
    (draft) => {
      const addQty = Math.max(1, Math.min(MAX_ITEM_QTY, Number(draft.quantity) || 1));
      const cartKey = buildCartKey(draft);
      const currentTotal = items.reduce((sum, item) => sum + item.quantity, 0);
      const existing = items.find((item) => item.cartKey === cartKey);

      if (currentTotal + addQty > MAX_TOTAL_QTY) {
        return {
          ok: false,
          message: `Cart limit reached (maximum ${MAX_TOTAL_QTY} pizzas per order).`,
        };
      }

      if (existing && existing.quantity + addQty > MAX_ITEM_QTY) {
        return {
          ok: false,
          message: `Maximum ${MAX_ITEM_QTY} of the same pizza allowed in cart.`,
        };
      }

      if (existing) {
        setItems((prev) =>
          prev.map((item) =>
            item.cartKey === cartKey
              ? { ...item, quantity: Math.min(MAX_ITEM_QTY, item.quantity + addQty) }
              : item
          )
        );
      } else {
        const sanitized = {
          cartKey,
          type: draft.type === 'variety' ? 'variety' : 'custom',
          pizzaId: draft.pizzaId || null,
          pizzaName: draft.pizzaName || 'Custom Pizza',
          unitPrice: Number(draft.unitPrice) || 0,
          quantity: addQty,
          // Store only HTTP URLs in localStorage to avoid quota issues with base64 uploads
          image:
            typeof draft.image === 'string' && /^https?:\/\//i.test(draft.image)
              ? draft.image
              : '',
          selections: {
            base: draft.selections?.base
              ? {
                  _id: draft.selections.base._id,
                  name: draft.selections.base.name,
                  price: draft.selections.base.price,
                }
              : null,
            sauce: draft.selections?.sauce
              ? {
                  _id: draft.selections.sauce._id,
                  name: draft.selections.sauce.name,
                  price: draft.selections.sauce.price,
                }
              : null,
            cheese: draft.selections?.cheese
              ? {
                  _id: draft.selections.cheese._id,
                  name: draft.selections.cheese.name,
                  price: draft.selections.cheese.price,
                }
              : null,
            vegetables: (draft.selections?.vegetables || []).map((v) => ({
              _id: v._id,
              name: v.name,
              price: v.price,
            })),
          },
        };
        setItems((prev) => [...prev, sanitized]);
      }

      return { ok: true, cartKey };
    },
    [items]
  );

  const updateQuantity = useCallback(
    (cartKey, nextQty) => {
      const target = items.find((item) => item.cartKey === cartKey);
      if (!target) return { ok: false };

      if (nextQty <= 0) {
        setItems((prev) => prev.filter((item) => item.cartKey !== cartKey));
        return { ok: true };
      }

      if (nextQty > MAX_ITEM_QTY) {
        return { ok: false, message: `Maximum ${MAX_ITEM_QTY} per pizza allowed.` };
      }

      const otherTotal = items
        .filter((item) => item.cartKey !== cartKey)
        .reduce((sum, item) => sum + item.quantity, 0);

      if (otherTotal + nextQty > MAX_TOTAL_QTY) {
        return {
          ok: false,
          message: `Maximum ${MAX_TOTAL_QTY} pizzas allowed per order.`,
        };
      }

      setItems((prev) =>
        prev.map((item) => (item.cartKey === cartKey ? { ...item, quantity: nextQty } : item))
      );
      return { ok: true };
    },
    [items]
  );

  const removeItem = useCallback((cartKey) => {
    setItems((prev) => prev.filter((item) => item.cartKey !== cartKey));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const cartCount = useMemo(
    () => items.reduce((sum, item) => sum + (item.quantity || 0), 0),
    [items]
  );

  const cartTotal = useMemo(
    () => items.reduce((sum, item) => sum + (item.unitPrice || 0) * (item.quantity || 0), 0),
    [items]
  );

  const value = useMemo(
    () => ({
      items,
      cartCount,
      cartTotal,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [items, cartCount, cartTotal, addItem, updateQuantity, removeItem, clearCart]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return ctx;
}