import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../context/AuthContext';

export default function OrderSummaryPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [draft] = useState(() => {
    if (location.state && location.state.selections) {
      return location.state;
    }
    try {
      const saved = sessionStorage.getItem('pendingOrderDraft');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [quantity, setQuantity] = useState(() => (draft?.quantity >= 1 ? draft.quantity : 1));
  const [paymentMethod, setPaymentMethod] = useState('online');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [demoSession, setDemoSession] = useState(null);
  const [demoBusy, setDemoBusy] = useState(false);

  if (!draft || !draft.selections) {
    return (
      <div className="page-container">
        <div className="card">
          <h1 className="page-title">No Order Selected</h1>
          <p className="muted-text" style={{ marginBottom: '1rem' }}>
            Pick a pizza variety or build a custom pizza first.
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
      </div>
    );
  }

  const { base, sauce, cheese, vegetables = [] } = draft.selections;
  const unitPrice = draft.unitPrice;
  const totalAmount = unitPrice * quantity;

  const buildOrderPayload = () =>
    draft.type === 'variety'
      ? { pizzaId: draft.pizzaId, quantity }
      : {
          quantity,
          selections: {
            baseId: base._id,
            sauceId: sauce._id,
            cheeseId: cheese._id,
            vegetableIds: vegetables.map((v) => v._id),
          },
        };

  const handleCheckout = async () => {
    setError('');
    setSubmitting(true);

    try {
      const payload = buildOrderPayload();

      if (paymentMethod === 'cod') {
        const { data } = await api.post('/orders/create-cod-order', payload);
        sessionStorage.removeItem('pendingOrderDraft');
        navigate('/orders', {
          state: {
            successMessage:
              'Cash on Delivery order placed! Pay when your pizza arrives. Receipt ready below.',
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
        description: `${draft.pizzaName} (x${quantity})`,
        order_id: data.razorpayOrderId,
        prefill: {
          name: user?.name || '',
          email: user?.email || '',
        },
        theme: { color: '#d9480f' },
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
            sessionStorage.removeItem('pendingOrderDraft');
            navigate('/orders', {
              state: {
                successMessage: 'Payment verified! Your order is confirmed and in our kitchen queue.',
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
      sessionStorage.removeItem('pendingOrderDraft');
      setDemoSession(null);
      navigate('/orders', {
        state: {
          successMessage: 'Demo online payment succeeded! Your demo receipt is ready below.',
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
      // Best effort cleanup for demo session
    } finally {
      setDemoSession(null);
      setDemoBusy(false);
      setError(
        cancelled
          ? 'Payment cancelled. No order was confirmed and stock was not reduced.'
          : 'Simulated payment failed. No order was confirmed and kitchen stock was not reduced.'
      );
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Order Summary</h1>
          <p className="muted-text">Review your selections and choose how you want to pay.</p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="summary-grid">
        <div className="card">
          <h2 className="card-title">{draft.pizzaName}</h2>
          <div className="summary-row">
            <span>Base</span>
            <strong>
              {base?.name} {draft.type === 'custom' ? `(₹${base?.price})` : ''}
            </strong>
          </div>
          <div className="summary-row">
            <span>Sauce</span>
            <strong>
              {sauce?.name} {draft.type === 'custom' ? `(₹${sauce?.price})` : ''}
            </strong>
          </div>
          <div className="summary-row">
            <span>Cheese</span>
            <strong>
              {cheese?.name} {draft.type === 'custom' ? `(₹${cheese?.price})` : ''}
            </strong>
          </div>
          <div className="summary-row">
            <span>Vegetables</span>
            <strong>
              {vegetables.length > 0 ? vegetables.map((v) => v.name).join(', ') : 'None'}
            </strong>
          </div>
        </div>

        <div className="card">
          <h2 className="card-title">Checkout</h2>
          <div className="form-group">
            <label htmlFor="order-qty">Quantity</label>
            <input
              id="order-qty"
              type="number"
              min="1"
              max="20"
              className="form-control"
              value={quantity}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val >= 1 && val <= 20) setQuantity(val);
              }}
            />
          </div>

          <div className="form-group">
            <label>Payment Method</label>
            <div className="payment-options">
              <button
                type="button"
                className={`payment-option ${paymentMethod === 'online' ? 'selected' : ''}`}
                onClick={() => setPaymentMethod('online')}
              >
                <strong>Pay Online (Razorpay / Demo Mode)</strong>
                <small>Uses test checkout with an instant printable demo receipt.</small>
              </button>

              <button
                type="button"
                className={`payment-option ${paymentMethod === 'cod' ? 'selected' : ''}`}
                onClick={() => setPaymentMethod('cod')}
              >
                <strong>Cash on Delivery (COD)</strong>
                <small>Place order now and pay cash when your pizza arrives.</small>
              </button>
            </div>
          </div>

          <div className="summary-row">
            <span>Price per pizza</span>
            <span>₹{unitPrice}</span>
          </div>
          <div className="summary-row summary-total">
            <span>Total</span>
            <span className="price">₹{totalAmount}</span>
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
                ? `Place COD Order — ₹${totalAmount}`
                : `Pay ₹${totalAmount} Online`}
          </button>

          <Link
            to={draft.type === 'custom' ? '/builder' : '/'}
            className="btn btn-outline btn-block"
          >
            Change Selection
          </Link>
        </div>
      </div>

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
              <span>Item</span>
              <span>
                {demoSession.pizzaName} × {demoSession.quantity}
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

            <p className="muted-text" style={{ fontSize: '0.84rem', marginTop: '0.75rem' }}>
              Choose an outcome below to test backend verification, stock updates, and receipt
              generation.
            </p>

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