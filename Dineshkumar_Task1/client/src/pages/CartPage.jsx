import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

export default function CartPage() {
  const { user } = useAuth();
  const { items, cartCount, cartTotal, updateQuantity, removeItem, clearCart } = useCart();
  const navigate = useNavigate();

  const [paymentMethod, setPaymentMethod] = useState('online');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [pizzaPhotos, setPizzaPhotos] = useState({});

  const [demoSession, setDemoSession] = useState(null);
  const [demoBusy, setDemoBusy] = useState(false);

  // Load live pizza photos so base64 images display without bloating localStorage
  useEffect(() => {
    let active = true;
    api
      .get('/pizzas')
      .then((res) => {
        if (!active) return;
        const map = {};
        res.data.forEach((p) => {
          if (p.image) map[p._id] = p.image;
        });
        setPizzaPhotos(map);
      })
      .catch(() => {
        // Thumbnails are optional enhancement
      });
    return () => {
      active = false;
    };
  }, []);

  const handleQtyChange = (cartKey, nextQty) => {
    setError('');
    const result = updateQuantity(cartKey, nextQty);
    if (result && result.ok === false && result.message) {
      setError(result.message);
    }
  };

  const buildCartPayload = () => ({
    items: items.map((item) =>
      item.type === 'variety' && item.pizzaId
        ? {
            pizzaId: item.pizzaId,
            quantity: item.quantity,
          }
        : {
            pizzaName: item.pizzaName || 'Custom Pizza',
            quantity: item.quantity,
            selections: {
              baseId: item.selections?.base?._id,
              sauceId: item.selections?.sauce?._id,
              cheeseId: item.selections?.cheese?._id,
              vegetableIds: (item.selections?.vegetables || []).map((v) => v._id),
            },
          }
    ),
  });

  const handleCheckout = async () => {
    if (items.length === 0) return;
    setError('');
    setSubmitting(true);

    try {
      const payload = buildCartPayload();

      if (paymentMethod === 'cod') {
        const { data } = await api.post('/orders/create-cod-order', payload);
        clearCart();
        navigate('/orders', {
          state: {
            successMessage: `Cash on Delivery order placed for ${cartCount} pizza(s)! Receipt ready below.`,
            openReceiptOrderId: data.order._id,
          },
        });
        return;
      }

      const { data } = await api.post('/orders/create-razorpay-order', payload);

      if (data.mode === 'demo') {
        setDemoSession(data);
        setSubmitting(false);
        return;
      }

      if (!window.Razorpay) {
        setError('Razorpay checkout script failed to load. Check your internet and refresh.');
        setSubmitting(false);
        return;
      }

      const options = {
        key: data.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID,
        amount: data.amount,
        currency: data.currency,
        name: 'SliceCraft Pizza',
        description: `Cart Order (${cartCount} pizza${cartCount === 1 ? '' : 's'})`,
        order_id: data.razorpayOrderId,
        prefill: {
          name: user?.name || '',
          email: user?.email || '',
        },
        theme: { color: '#ea580c' },
        modal: {
          ondismiss: () => setSubmitting(false),
        },
        handler: async (response) => {
          try {
            const verifyRes = await api.post('/orders/verify-payment', {
              orderId: data.orderId,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            clearCart();
            navigate('/orders', {
              state: {
                successMessage: 'Payment verified! Your combined cart order is confirmed.',
                openReceiptOrderId: verifyRes.data.order?._id || data.orderId,
              },
            });
          } catch (verifyErr) {
            setError(
              verifyErr.response?.data?.message ||
                'Payment succeeded, but verification failed. Please contact support.'
            );
            setSubmitting(false);
          }
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp) => {
        setError(resp.error?.description || 'Test payment failed. Please try again.');
        setSubmitting(false);
      });
      rzp.open();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not start checkout. Please try again.');
      setSubmitting(false);
    }
  };

  const handleDemoSuccess = async () => {
    if (!demoSession) return;
    setError('');
    setDemoBusy(true);
    try {
      const { data } = await api.post('/orders/verify-demo-payment', {
        orderId: demoSession.orderId,
      });
      clearCart();
      setDemoSession(null);
      navigate('/orders', {
        state: {
          successMessage: 'Demo payment succeeded! Your itemized demo receipt is ready below.',
          openReceiptOrderId: data.order._id,
        },
      });
    } catch (err) {
      setDemoSession(null);
      setError(err.response?.data?.message || 'Demo payment verification failed.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleDemoFailure = async (cancelled = false) => {
    if (!demoSession) return;
    setDemoBusy(true);
    try {
      await api.post('/orders/demo-payment-failed', { orderId: demoSession.orderId });
    } catch {
      // Best-effort cleanup
    } finally {
      setDemoSession(null);
      setDemoBusy(false);
      setError(
        cancelled
          ? 'Payment cancelled. Your cart items are still saved and stock was not reduced.'
          : 'Simulated payment failed. Your cart items are still saved and stock was not reduced.'
      );
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">My Cart</h1>
          <p className="muted-text">
            {cartCount > 0
              ? `${cartCount} pizza${cartCount === 1 ? '' : 's'} ready for combined checkout.`
              : 'Add signature varieties or custom pizzas to order multiple items at once.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <Link to="/" className="btn btn-outline btn-sm">
            + Add More Pizzas
          </Link>
          <Link to="/builder" className="btn btn-outline btn-sm">
            + Build Custom
          </Link>
          {items.length > 0 && (
            <button
              type="button"
              className="btn btn-danger-outline btn-sm"
              onClick={() => {
                if (window.confirm('Remove all items from your cart?')) {
                  clearCart();
                }
              }}
            >
              Clear Cart
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {items.length === 0 ? (
        <div className="card">
          <h2 className="card-title">Your Cart Is Empty</h2>
          <p className="muted-text" style={{ marginBottom: '1rem' }}>
            Explore our menu or build your own custom pizza, then click Add to Cart.
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Link to="/" className="btn btn-primary btn-sm">
              Browse Pizzas
            </Link>
            <Link to="/builder" className="btn btn-outline btn-sm">
              Build Custom Pizza
            </Link>
          </div>
        </div>
      ) : (
        <div className="cart-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {items.map((item) => {
              const thumbUrl = (item.pizzaId && pizzaPhotos[item.pizzaId]) || item.image || '';
              const tags = [
                item.selections?.base?.name,
                item.selections?.sauce?.name,
                item.selections?.cheese?.name,
                ...(item.selections?.vegetables || []).map((v) => v.name),
              ].filter(Boolean);

              return (
                <article key={item.cartKey} className="card cart-item">
                  <div className="cart-thumb">
                    {thumbUrl ? (
                      <img src={thumbUrl} alt={item.pizzaName} />
                    ) : (
                      <span aria-hidden="true">🍕</span>
                    )}
                  </div>

                  <div className="cart-item-body">
                    <div className="cart-item-top">
                      <div>
                        <h2 className="card-title">{item.pizzaName}</h2>
                        <span className="muted-text" style={{ fontSize: '0.82rem' }}>
                          {item.type === 'custom' ? 'Custom Build' : 'Signature Variety'} • ₹
                          {item.unitPrice} each
                        </span>
                      </div>
                      <span className="price">₹{item.unitPrice * item.quantity}</span>
                    </div>

                    <div className="ingredient-tags">
                      {tags.map((name, idx) => (
                        <span key={`${name}-${idx}`} className="tag">
                          {name}
                        </span>
                      ))}
                    </div>

                    <div className="cart-item-actions">
                      <div className="qty-stepper" role="group" aria-label="Quantity">
                        <button
                          type="button"
                          onClick={() => handleQtyChange(item.cartKey, item.quantity - 1)}
                          aria-label="Decrease quantity"
                        >
                          −
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => handleQtyChange(item.cartKey, item.quantity + 1)}
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>

                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => removeItem(item.cartKey)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="card" style={{ alignSelf: 'start' }}>
            <h2 className="card-title">Checkout Summary</h2>
            <div className="summary-row">
              <span>Line Items</span>
              <strong>{items.length}</strong>
            </div>
            <div className="summary-row">
              <span>Total Pizzas</span>
              <strong>{cartCount}</strong>
            </div>

            <div className="form-group" style={{ marginTop: '0.85rem' }}>
              <label>Payment Method</label>
              <div className="payment-options">
                <button
                  type="button"
                  className={`payment-option ${paymentMethod === 'online' ? 'selected' : ''}`}
                  onClick={() => setPaymentMethod('online')}
                >
                  <strong>Pay Online (Razorpay / Demo Mode)</strong>
                  <small>One combined receipt covering every pizza in your cart.</small>
                </button>

                <button
                  type="button"
                  className={`payment-option ${paymentMethod === 'cod' ? 'selected' : ''}`}
                  onClick={() => setPaymentMethod('cod')}
                >
                  <strong>Cash on Delivery (COD)</strong>
                  <small>Place order now and pay cash when your pizzas arrive.</small>
                </button>
              </div>
            </div>

            <div className="summary-row summary-total">
              <span>Total</span>
              <span className="price">₹{cartTotal}</span>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={submitting}
              onClick={handleCheckout}
            >
              {submitting
                ? 'Processing...'
                : paymentMethod === 'cod'
                  ? `Place COD Order — ₹${cartTotal}`
                  : `Pay ₹${cartTotal} Online`}
            </button>
          </div>
        </div>
      )}

      {demoSession && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Demo Payment">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <h2>Demo Online Payment</h2>
                <p className="muted-text" style={{ fontSize: '0.84rem' }}>
                  SliceCraft Checkout Sandbox
                </p>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={demoBusy}
                onClick={() => handleDemoFailure(true)}
              >
                Close
              </button>
            </div>

            <div className="demo-banner">
              SIMULATED TEST PAYMENT — NO REAL MONEY CHARGED
            </div>

            <div className="receipt-row">
              <span>Demo Order Ref</span>
              <strong>{demoSession.demoOrderId}</strong>
            </div>
            <div className="receipt-row">
              <span>Order Summary</span>
              <span>
                {demoSession.pizzaName} ({demoSession.quantity} pizza
                {demoSession.quantity === 1 ? '' : 's'})
              </span>
            </div>
            <div className="receipt-row">
              <span>Customer</span>
              <span>{user?.email}</span>
            </div>
            <div className="receipt-row receipt-total">
              <span>Amount Due</span>
              <span className="price">₹{demoSession.totalAmount}</span>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={demoBusy}
                onClick={handleDemoSuccess}
              >
                {demoBusy ? 'Confirming...' : 'Simulate Payment Success'}
              </button>
              <button
                type="button"
                className="btn btn-danger-outline"
                disabled={demoBusy}
                onClick={() => handleDemoFailure(false)}
              >
                Simulate Failure
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}