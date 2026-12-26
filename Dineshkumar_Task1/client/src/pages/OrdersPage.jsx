import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';

const STATUS_STEPS = ['Order Received', 'In Kitchen', 'Sent to Delivery'];

const getPaymentBadge = (order) => {
  if (order.paymentMethod === 'cod') {
    return order.paymentStatus === 'paid'
      ? { label: 'COD — Paid', className: 'badge badge-ok' }
      : { label: 'COD — Pending', className: 'badge badge-cod' };
  }
  if (order.paymentMethod === 'online_demo') {
    return { label: 'Paid Online (Demo)', className: 'badge badge-ok' };
  }
  return { label: 'Paid Online (Razorpay)', className: 'badge badge-ok' };
};

const getOrderItems = (order) => {
  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items;
  }
  return [
    {
      pizzaName: order.pizzaName || 'Custom Pizza',
      quantity: order.quantity || 1,
      unitPrice: order.quantity ? Math.round(order.totalAmount / order.quantity) : order.totalAmount,
      subtotal: order.totalAmount,
      selections: order.selections,
    },
  ];
};

const formatIngredientNames = (selections) =>
  [
    selections?.base?.name,
    selections?.sauce?.name,
    selections?.cheese?.name,
    ...(selections?.vegetables || []).map((v) => v.name),
  ].filter(Boolean);

export default function OrdersPage() {
  const { user } = useAuth();
  const location = useLocation();
  const socket = useSocket();
  const openedFromNav = useRef(false);

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(() => location.state?.successMessage || '');
  const [receiptOrder, setReceiptOrder] = useState(null);
  const [removingId, setRemovingId] = useState(null);

  const fetchOrders = useCallback(async () => {
    setError('');
    try {
      const res = await api.get('/orders/my-orders');
      setOrders(res.data);

      const targetId = location.state?.openReceiptOrderId;
      if (targetId && !openedFromNav.current) {
        const matched = res.data.find((o) => o._id === targetId);
        if (matched) {
          setReceiptOrder(matched);
          openedFromNav.current = true;
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load your orders.');
    } finally {
      setLoading(false);
    }
  }, [location.state]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    if (!socket) return;

    const handleStatusUpdate = (updatedOrder) => {
      if (updatedOrder.hiddenByCustomer) return;

      setOrders((prev) => {
        const exists = prev.some((o) => o._id === updatedOrder._id);
        if (exists) {
          return prev.map((o) => (o._id === updatedOrder._id ? updatedOrder : o));
        }
        return [updatedOrder, ...prev];
      });

      setReceiptOrder((current) =>
        current && current._id === updatedOrder._id ? updatedOrder : current
      );
    };

    const handleOrderDeleted = ({ orderId }) => {
      setOrders((prev) => prev.filter((o) => o._id !== orderId));
      setReceiptOrder((current) => (current && current._id === orderId ? null : current));
    };

    socket.on('order:statusUpdated', handleStatusUpdate);
    socket.on('order:deleted', handleOrderDeleted);

    return () => {
      socket.off('order:statusUpdated', handleStatusUpdate);
      socket.off('order:deleted', handleOrderDeleted);
    };
  }, [socket]);

  const handleRemoveOrder = async (order) => {
    const confirmed = window.confirm(
      `Remove order #${order._id.slice(-6).toUpperCase()} from your order history? (The store keeps its record.)`
    );
    if (!confirmed) return;

    setError('');
    setNotice('');
    setRemovingId(order._id);
    try {
      await api.delete(`/orders/${order._id}`);
      setOrders((prev) => prev.filter((o) => o._id !== order._id));
      if (receiptOrder?._id === order._id) setReceiptOrder(null);
      setNotice(`Order #${order._id.slice(-6).toUpperCase()} removed from your history.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not remove order.');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">My Orders</h1>
          <p className="muted-text">
            Track your pizzas live from kitchen to delivery.
            {socket ? ' (Live updates connected)' : ''}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={fetchOrders} className="btn btn-outline btn-sm">
            Refresh
          </button>
          <Link to="/builder" className="btn btn-primary btn-sm">
            New Custom Pizza
          </Link>
        </div>
      </div>

      {notice && <div className="alert alert-success">{notice}</div>}
      {error && <div className="alert alert-error">{error}</div>}
      {loading && <p className="muted-text">Loading orders...</p>}

      {!loading && orders.length === 0 && (
        <div className="card">
          <h2 className="card-title">No Orders Yet</h2>
          <p className="muted-text" style={{ marginBottom: '0.75rem' }}>
            Order a pizza variety or build your own to watch live status updates here.
          </p>
          <Link to="/" className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }}>
            Explore Menu
          </Link>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
        {orders.map((order) => {
          const currentIndex = STATUS_STEPS.indexOf(order.status);
          const orderItems = getOrderItems(order);
          const paymentBadge = getPaymentBadge(order);
          const canRemove = order.status === 'Sent to Delivery';

          return (
            <article key={order._id} className="card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                }}
              >
                <div>
                  <h2 className="card-title">
                    {orderItems.length > 1
                      ? `${order.pizzaName} (${order.quantity} pizzas)`
                      : `${orderItems[0].pizzaName} × ${orderItems[0].quantity}`}
                  </h2>
                  <p className="muted-text" style={{ fontSize: '0.84rem' }}>
                    Order #{order._id.slice(-6).toUpperCase()} •{' '}
                    {new Date(order.createdAt).toLocaleString()}
                  </p>
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <span className={paymentBadge.className}>{paymentBadge.label}</span>
                  <span className="badge badge-status">{order.status}</span>
                  <span className="price">₹{order.totalAmount}</span>
                </div>
              </div>

              <div className="order-items-list">
                {orderItems.map((line, idx) => (
                  <div key={`${order._id}-item-${idx}`} className="order-item-row">
                    <div>
                      <strong>
                        {line.pizzaName} × {line.quantity}
                      </strong>
                      <div className="ingredient-tags" style={{ marginTop: '0.25rem' }}>
                        {formatIngredientNames(line.selections).map((name, i) => (
                          <span key={`${name}-${i}`} className="tag">
                            {name}
                          </span>
                        ))}
                      </div>
                    </div>
                    <span className="muted-text">₹{line.subtotal}</span>
                  </div>
                ))}
              </div>

              <div className="tracker">
                {STATUS_STEPS.map((stage, idx) => {
                  const className =
                    idx === currentIndex
                      ? 'tracker-step current'
                      : idx < currentIndex
                        ? 'tracker-step reached'
                        : 'tracker-step';
                  return (
                    <div key={stage} className={className}>
                      {stage}
                    </div>
                  );
                })}
              </div>

              <div className="row-actions" style={{ marginTop: '0.35rem' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setReceiptOrder(order)}
                >
                  View / Print Receipt
                </button>
                {canRemove && (
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    disabled={removingId === order._id}
                    onClick={() => handleRemoveOrder(order)}
                  >
                    {removingId === order._id ? 'Removing...' : 'Remove'}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {receiptOrder && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Order Receipt">
          <div className="modal-card printable-receipt">
            <div className="modal-header">
              <div>
                <h2>SliceCraft Pizza</h2>
                <p className="muted-text" style={{ fontSize: '0.84rem' }}>
                  {receiptOrder.paymentMethod === 'cod'
                    ? 'Cash on Delivery Receipt'
                    : receiptOrder.paymentMethod === 'online_demo'
                      ? 'Demo Payment Receipt'
                      : 'Payment Receipt'}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm no-print"
                onClick={() => setReceiptOrder(null)}
              >
                Close
              </button>
            </div>

            {receiptOrder.paymentMethod === 'online_demo' && (
              <div className="demo-banner">
                DEMO RECEIPT — SIMULATED TEST PAYMENT (NO REAL MONEY)
              </div>
            )}

            {receiptOrder.paymentMethod === 'cod' && receiptOrder.paymentStatus !== 'paid' && (
              <div className="demo-banner">
                CASH ON DELIVERY — PAYMENT PENDING AT DELIVERY
              </div>
            )}

            <div className="receipt-row">
              <span>Receipt No</span>
              <strong>
                {receiptOrder.receiptNumber || `SC-${receiptOrder._id.slice(-6).toUpperCase()}`}
              </strong>
            </div>
            <div className="receipt-row">
              <span>Order ID</span>
              <span>#{receiptOrder._id.slice(-6).toUpperCase()}</span>
            </div>
            <div className="receipt-row">
              <span>Date</span>
              <span>{new Date(receiptOrder.createdAt).toLocaleString()}</span>
            </div>
            <div className="receipt-row">
              <span>Customer</span>
              <span>{user?.name || user?.email}</span>
            </div>

            <div className="receipt-items-box">
              {getOrderItems(receiptOrder).map((line, idx) => (
                <div key={`rcpt-${idx}`} className="receipt-row">
                  <span>
                    <strong>
                      {line.pizzaName} × {line.quantity}
                    </strong>
                    <br />
                    <small className="muted-text">
                      {formatIngredientNames(line.selections).join(', ')}
                    </small>
                  </span>
                  <strong>₹{line.subtotal}</strong>
                </div>
              ))}
            </div>

            <div className="receipt-row">
              <span>Payment Method</span>
              <span>
                {receiptOrder.paymentMethod === 'cod'
                  ? 'Cash on Delivery'
                  : receiptOrder.paymentMethod === 'online_demo'
                    ? 'Online (Demo Mode)'
                    : 'Razorpay'}
              </span>
            </div>
            <div className="receipt-row">
              <span>Payment Status</span>
              <strong style={{ textTransform: 'capitalize' }}>{receiptOrder.paymentStatus}</strong>
            </div>
            <div className="receipt-row">
              <span>Reference ID</span>
              <span>{receiptOrder.razorpayPaymentId || 'Pay on delivery'}</span>
            </div>
            <div className="receipt-row">
              <span>Order Status</span>
              <span>{receiptOrder.status}</span>
            </div>
            <div className="receipt-row receipt-total">
              <span>Total Amount</span>
              <span className="price">₹{receiptOrder.totalAmount}</span>
            </div>

            <div className="modal-actions no-print">
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => window.print()}
              >
                Print / Save PDF
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setReceiptOrder(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}