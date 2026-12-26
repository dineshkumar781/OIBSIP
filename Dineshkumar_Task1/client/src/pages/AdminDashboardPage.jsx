import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../api/api';
import { useSocket } from '../context/SocketContext';

const STATUS_OPTIONS = ['Order Received', 'In Kitchen', 'Sent to Delivery'];

const EMPTY_PIZZA_FORM = {
  name: '',
  price: '',
  description: '',
  image: '',
  baseId: '',
  sauceId: '',
  cheeseId: '',
  vegetableIds: [],
};

const getPaymentInfo = (order) => {
  if (order.paymentMethod === 'cod') {
    return order.paymentStatus === 'paid'
      ? { label: 'COD — Paid', className: 'badge badge-ok' }
      : { label: 'COD — Pending', className: 'badge badge-cod' };
  }
  if (order.paymentMethod === 'online_demo') {
    return { label: 'Paid (Demo)', className: 'badge badge-ok' };
  }
  return { label: 'Paid (Razorpay)', className: 'badge badge-ok' };
};

const getOrderItems = (order) => {
  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items;
  }
  return [
    {
      pizzaName: order.pizzaName || 'Custom Pizza',
      quantity: order.quantity || 1,
      selections: order.selections,
    },
  ];
};

const compressImageFile = (file) =>
  new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      reject(new Error('Please choose a PNG, JPG, WEBP, or GIF image.'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Photo is too large (max 10 MB before compression).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.onload = () => {
      const rawDataUrl = reader.result;
      if (file.type === 'image/gif' && rawDataUrl.length < 1600000) {
        resolve(rawDataUrl);
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Could not process that image file.'));
      img.onload = () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const compressed = canvas.toDataURL('image/jpeg', 0.78);
        if (compressed.length > 3400000) {
          reject(new Error('Compressed image is still too large. Please try a smaller photo.'));
          return;
        }
        resolve(compressed);
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });

export default function AdminDashboardPage() {
  const socket = useSocket();
  const pizzaFormRef = useRef(null);
  const fileInputRef = useRef(null);

  const [tab, setTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [pizzas, setPizzas] = useState([]);
  const [edits, setEdits] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [checkingAlert, setCheckingAlert] = useState(false);

  const [pizzaForm, setPizzaForm] = useState(EMPTY_PIZZA_FORM);
  const [editingPizzaId, setEditingPizzaId] = useState(null);
  const [savingPizza, setSavingPizza] = useState(false);

  const bases = useMemo(() => inventory.filter((i) => i.category === 'base'), [inventory]);
  const sauces = useMemo(() => inventory.filter((i) => i.category === 'sauce'), [inventory]);
  const cheeses = useMemo(() => inventory.filter((i) => i.category === 'cheese'), [inventory]);
  const vegetables = useMemo(
    () => inventory.filter((i) => i.category === 'vegetable'),
    [inventory]
  );

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [ordersRes, invRes, pizzasRes] = await Promise.all([
        api.get('/admin/orders'),
        api.get('/admin/inventory'),
        api.get('/admin/pizzas'),
      ]);
      setOrders(ordersRes.data);
      setInventory(invRes.data);
      setPizzas(pizzasRes.data);

      const initialEdits = {};
      invRes.data.forEach((item) => {
        initialEdits[item._id] = {
          stock: String(item.stock),
          threshold: String(item.threshold),
        };
      });
      setEdits(initialEdits);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load admin dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!socket) return;

    const handleNewOrder = (order) => {
      setOrders((prev) => {
        if (prev.some((o) => o._id === order._id)) return prev;
        return [order, ...prev];
      });
      setFeedback(`New order received: #${order._id.slice(-6).toUpperCase()}`);
    };

    const handleOrderUpdated = (updated) => {
      setOrders((prev) => prev.map((o) => (o._id === updated._id ? updated : o)));
    };

    const handleOrderDeleted = ({ orderId }) => {
      setOrders((prev) => prev.filter((o) => o._id !== orderId));
    };

    const handlePizzasUpdated = async () => {
      try {
        const res = await api.get('/admin/pizzas');
        setPizzas(res.data);
      } catch {
        // Keep current list on background refresh error
      }
    };

    socket.on('order:created', handleNewOrder);
    socket.on('order:statusUpdated', handleOrderUpdated);
    socket.on('order:deleted', handleOrderDeleted);
    socket.on('pizzas:updated', handlePizzasUpdated);

    return () => {
      socket.off('order:created', handleNewOrder);
      socket.off('order:statusUpdated', handleOrderUpdated);
      socket.off('order:deleted', handleOrderDeleted);
      socket.off('pizzas:updated', handlePizzasUpdated);
    };
  }, [socket]);

  // ---------- ORDER ACTIONS ----------

  const handleStatusChange = async (orderId, nextStatus) => {
    setError('');
    setFeedback('');
    try {
      const res = await api.put(`/admin/orders/${orderId}/status`, { status: nextStatus });
      setOrders((prev) => prev.map((o) => (o._id === orderId ? res.data : o)));
      setFeedback(`Order #${orderId.slice(-6).toUpperCase()} updated to "${nextStatus}".`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not update order status.');
    }
  };

  const handleMarkPaid = async (order) => {
    setError('');
    setFeedback('');
    try {
      const res = await api.put(`/admin/orders/${order._id}/mark-paid`);
      setOrders((prev) => prev.map((o) => (o._id === order._id ? res.data : o)));
      setFeedback(`COD order #${order._id.slice(-6).toUpperCase()} marked as Paid.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not mark COD order as paid.');
    }
  };

  const handleDeleteOrder = async (order) => {
    const unpaidWarning =
      order.paymentMethod === 'cod' && order.paymentStatus === 'pending'
        ? ' Note: This COD order is still marked Pending.'
        : '';
    const confirmed = window.confirm(
      `Permanently delete completed order #${order._id.slice(-6).toUpperCase()} from the database?${unpaidWarning}`
    );
    if (!confirmed) return;

    setError('');
    setFeedback('');
    try {
      await api.delete(`/admin/orders/${order._id}`);
      setOrders((prev) => prev.filter((o) => o._id !== order._id));
      setFeedback(`Order #${order._id.slice(-6).toUpperCase()} permanently deleted.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not delete order.');
    }
  };

  // ---------- PIZZA MANAGER ACTIONS ----------

  const resetPizzaForm = () => {
    setPizzaForm(EMPTY_PIZZA_FORM);
    setEditingPizzaId(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleToggleVeg = (vegId) => {
    setPizzaForm((prev) => {
      const exists = prev.vegetableIds.includes(vegId);
      return {
        ...prev,
        vegetableIds: exists
          ? prev.vegetableIds.filter((id) => id !== vegId)
          : [...prev.vegetableIds, vegId],
      };
    });
  };

  const handlePhotoFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError('');
    setFeedback('');
    try {
      const dataUrl = await compressImageFile(file);
      setPizzaForm((prev) => ({ ...prev, image: dataUrl }));
      setFeedback('Photo ready! Click Add/Save Pizza to apply changes.');
    } catch (err) {
      setError(err.message || 'Could not load photo.');
    }
  };

  const handleSavePizza = async (e) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    setSavingPizza(true);

    const payload = {
      name: pizzaForm.name.trim(),
      price: Number(pizzaForm.price),
      description: pizzaForm.description.trim(),
      image: pizzaForm.image.trim(),
      baseId: pizzaForm.baseId,
      sauceId: pizzaForm.sauceId,
      cheeseId: pizzaForm.cheeseId,
      vegetableIds: pizzaForm.vegetableIds,
    };

    try {
      if (editingPizzaId) {
        const res = await api.put(`/admin/pizzas/${editingPizzaId}`, payload);
        setPizzas((prev) => prev.map((p) => (p._id === editingPizzaId ? res.data : p)));
        setFeedback(`Updated pizza "${res.data.name}" — customers see it live.`);
      } else {
        const res = await api.post('/admin/pizzas', payload);
        setPizzas((prev) => [res.data, ...prev]);
        setFeedback(`Added new pizza "${res.data.name}" to the menu!`);
      }
      resetPizzaForm();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save pizza.');
    } finally {
      setSavingPizza(false);
    }
  };

  const handleEditPizza = (pizza) => {
    setError('');
    setFeedback('');
    setEditingPizzaId(pizza._id);
    setPizzaForm({
      name: pizza.name || '',
      price: String(pizza.price ?? ''),
      description: pizza.description || '',
      image: pizza.image || '',
      baseId: pizza.ingredients?.base?._id || '',
      sauceId: pizza.ingredients?.sauce?._id || '',
      cheeseId: pizza.ingredients?.cheese?._id || '',
      vegetableIds: (pizza.ingredients?.vegetables || []).map((v) => v._id),
    });
    pizzaFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDeletePizza = async (pizza) => {
    const confirmed = window.confirm(`Remove "${pizza.name}" from the menu permanently?`);
    if (!confirmed) return;

    setError('');
    setFeedback('');
    try {
      await api.delete(`/admin/pizzas/${pizza._id}`);
      setPizzas((prev) => prev.filter((p) => p._id !== pizza._id));
      if (editingPizzaId === pizza._id) resetPizzaForm();
      setFeedback(`Removed "${pizza.name}" from the menu.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not delete pizza.');
    }
  };

  // ---------- INVENTORY ACTIONS ----------

  const handleEditField = (id, field, value) => {
    setEdits((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        [field]: value,
      },
    }));
  };

  const handleSaveInventory = async (item) => {
    setError('');
    setFeedback('');
    const row = edits[item._id];
    if (!row || row.stock === '' || row.threshold === '') {
      setError('Stock and threshold cannot be empty.');
      return;
    }

    try {
      const res = await api.put(`/admin/inventory/${item._id}`, {
        stock: Number(row.stock),
        threshold: Number(row.threshold),
      });
      setInventory((prev) => prev.map((i) => (i._id === item._id ? res.data : i)));
      setEdits((prev) => ({
        ...prev,
        [item._id]: {
          stock: String(res.data.stock),
          threshold: String(res.data.threshold),
        },
      }));
      setFeedback(
        `Saved "${res.data.name}" (Stock: ${res.data.stock}, Threshold: ${res.data.threshold}).`
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update inventory item.');
    }
  };

  const handleCheckLowStock = async () => {
    setError('');
    setFeedback('');
    setCheckingAlert(true);
    try {
      const res = await api.post('/admin/inventory/check-low-stock');
      if (res.data.alerted) {
        setFeedback(
          `Low-stock alert triggered for ${res.data.count} item(s). Check your email (or node server terminal in local mode).`
        );
      } else if (res.data.error) {
        setError(res.data.error);
      } else {
        setFeedback('All inventory items are currently at or above their thresholds.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Low-stock check failed.');
    } finally {
      setCheckingAlert(false);
    }
  };

  const lowStockCount = inventory.filter((item) => item.stock < item.threshold).length;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Admin Dashboard</h1>
          <p className="muted-text">
            Manage live orders, menu pizzas &amp; photos, and kitchen inventory.
            {socket ? ' (Live updates connected)' : ''}
          </p>
        </div>
        <button type="button" onClick={loadData} className="btn btn-outline btn-sm">
          Refresh Data
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {feedback && <div className="alert alert-success">{feedback}</div>}

      <div className="tabs">
        <button
          type="button"
          className={`btn btn-sm ${tab === 'orders' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setTab('orders')}
        >
          Orders ({orders.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'pizzas' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setTab('pizzas')}
        >
          Pizzas ({pizzas.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'inventory' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setTab('inventory')}
        >
          Inventory ({inventory.length}){lowStockCount > 0 ? ` — ${lowStockCount} Low` : ''}
        </button>
      </div>

      {loading && <p className="muted-text">Loading dashboard...</p>}

      {!loading && tab === 'orders' && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Pizza &amp; Ingredients</th>
                <th>Payment</th>
                <th>Total</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', color: '#94a3b8' }}>
                    No orders yet. Place a demo online or COD order from a customer account to see it
                    here.
                  </td>
                </tr>
              ) : (
                orders.map((order) => {
                  const paymentInfo = getPaymentInfo(order);
                  const canDelete = order.status === 'Sent to Delivery';
                  const isPendingCod =
                    order.paymentMethod === 'cod' && order.paymentStatus === 'pending';
                  const orderItems = getOrderItems(order);

                  return (
                    <tr key={order._id}>
                      <td>
                        <strong>#{order._id.slice(-6).toUpperCase()}</strong>
                        <div className="muted-text" style={{ fontSize: '0.78rem' }}>
                          {new Date(order.createdAt).toLocaleString()}
                        </div>
                      </td>
                      <td>
                        <div>{order.user?.name || 'Customer'}</div>
                        <div className="muted-text" style={{ fontSize: '0.8rem' }}>
                          {order.user?.email}
                        </div>
                      </td>
                      <td>
                        {orderItems.map((line, idx) => {
                          const ingList = [
                            line.selections?.base?.name,
                            line.selections?.sauce?.name,
                            line.selections?.cheese?.name,
                            ...(line.selections?.vegetables || []).map((v) => v.name),
                          ]
                            .filter(Boolean)
                            .join(', ');
                          return (
                            <div
                              key={`${order._id}-line-${idx}`}
                              style={{ marginBottom: idx < orderItems.length - 1 ? '0.45rem' : 0 }}
                            >
                              <strong>
                                {line.pizzaName} × {line.quantity}
                              </strong>
                              <div className="muted-text" style={{ fontSize: '0.78rem' }}>
                                {ingList}
                              </div>
                            </div>
                          );
                        })}
                      </td>
                      <td>
                        <span className={paymentInfo.className}>{paymentInfo.label}</span>
                        {order.receiptNumber && (
                          <div className="muted-text" style={{ fontSize: '0.75rem' }}>
                            {order.receiptNumber}
                          </div>
                        )}
                      </td>
                      <td>
                        <strong>₹{order.totalAmount}</strong>
                      </td>
                      <td>
                        <select
                          className="form-control"
                          style={{ minWidth: '155px', padding: '0.4rem 0.5rem' }}
                          value={order.status}
                          onChange={(e) => handleStatusChange(order._id, e.target.value)}
                        >
                          {STATUS_OPTIONS.map((statusOption) => (
                            <option key={statusOption} value={statusOption}>
                              {statusOption}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div className="row-actions">
                          {isPendingCod && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => handleMarkPaid(order)}
                            >
                              Mark Paid
                            </button>
                          )}
                          {canDelete ? (
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => handleDeleteOrder(order)}
                            >
                              Delete
                            </button>
                          ) : (
                            !isPendingCod && (
                              <span className="muted-text" style={{ fontSize: '0.78rem' }}>
                                Complete to delete
                              </span>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {!loading && tab === 'pizzas' && (
        <div className="admin-pizzas-layout">
          <div className="card" ref={pizzaFormRef}>
            <div className="modal-header">
              <div>
                <h2 className="card-title" style={{ marginBottom: '0.2rem' }}>
                  {editingPizzaId ? 'Edit Pizza Variety' : 'Add New Pizza Variety'}
                </h2>
                <p className="muted-text" style={{ fontSize: '0.84rem' }}>
                  Changes sync instantly to the customer menu with photos and live stock tracking.
                </p>
              </div>
              {editingPizzaId && (
                <button type="button" className="btn btn-outline btn-sm" onClick={resetPizzaForm}>
                  Cancel Edit
                </button>
              )}
            </div>

            <form onSubmit={handleSavePizza} className="admin-pizza-form">
              <div className="admin-form-row">
                <div className="form-group">
                  <label htmlFor="pizza-name">Pizza Name</label>
                  <input
                    id="pizza-name"
                    type="text"
                    className="form-control"
                    maxLength={80}
                    placeholder="e.g., Paneer Tikka Feast"
                    value={pizzaForm.name}
                    onChange={(e) => setPizzaForm((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="pizza-price">Price (₹)</label>
                  <input
                    id="pizza-price"
                    type="number"
                    min="0"
                    step="1"
                    className="form-control"
                    placeholder="399"
                    value={pizzaForm.price}
                    onChange={(e) => setPizzaForm((p) => ({ ...p, price: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="pizza-desc">Description</label>
                <textarea
                  id="pizza-desc"
                  rows={2}
                  maxLength={300}
                  className="form-control"
                  placeholder="Short description shown on the customer menu card"
                  value={pizzaForm.description}
                  onChange={(e) => setPizzaForm((p) => ({ ...p, description: e.target.value }))}
                  required
                />
              </div>

              <div className="admin-form-row-3">
                <div className="form-group">
                  <label htmlFor="pizza-base">Base</label>
                  <select
                    id="pizza-base"
                    className="form-control"
                    value={pizzaForm.baseId}
                    onChange={(e) => setPizzaForm((p) => ({ ...p, baseId: e.target.value }))}
                    required
                  >
                    <option value="">Select base...</option>
                    {bases.map((item) => (
                      <option key={item._id} value={item._id}>
                        {item.name} (Stock: {item.stock})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="pizza-sauce">Sauce</label>
                  <select
                    id="pizza-sauce"
                    className="form-control"
                    value={pizzaForm.sauceId}
                    onChange={(e) => setPizzaForm((p) => ({ ...p, sauceId: e.target.value }))}
                    required
                  >
                    <option value="">Select sauce...</option>
                    {sauces.map((item) => (
                      <option key={item._id} value={item._id}>
                        {item.name} (Stock: {item.stock})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="pizza-cheese">Cheese</label>
                  <select
                    id="pizza-cheese"
                    className="form-control"
                    value={pizzaForm.cheeseId}
                    onChange={(e) => setPizzaForm((p) => ({ ...p, cheeseId: e.target.value }))}
                    required
                  >
                    <option value="">Select cheese...</option>
                    {cheeses.map((item) => (
                      <option key={item._id} value={item._id}>
                        {item.name} (Stock: {item.stock})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>Vegetables (optional multi-select)</label>
                <div className="veg-picker">
                  {vegetables.map((veg) => {
                    const checked = pizzaForm.vegetableIds.includes(veg._id);
                    return (
                      <button
                        key={veg._id}
                        type="button"
                        className={`veg-chip ${checked ? 'selected' : ''}`}
                        onClick={() => handleToggleVeg(veg._id)}
                      >
                        {checked ? '✓ ' : ''}
                        {veg.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="admin-photo-row">
                <div className="form-group" style={{ flex: 1 }}>
                  <label htmlFor="pizza-photo-file">Pizza Photo (Choose File or Paste URL)</label>
                  <div className="row-actions" style={{ marginBottom: '0.55rem' }}>
                    <input
                      ref={fileInputRef}
                      id="pizza-photo-file"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      style={{ display: 'none' }}
                      onChange={handlePhotoFileChange}
                    />
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Choose Photo from Device
                    </button>
                    {pizzaForm.image && (
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => setPizzaForm((p) => ({ ...p, image: '' }))}
                      >
                        Remove Photo
                      </button>
                    )}
                  </div>
                  <input
                    id="pizza-photo-url"
                    type="text"
                    className="form-control"
                    placeholder="Or paste https://... image URL"
                    value={pizzaForm.image.startsWith('data:') ? '' : pizzaForm.image}
                    onChange={(e) => setPizzaForm((p) => ({ ...p, image: e.target.value }))}
                  />
                  {pizzaForm.image.startsWith('data:') && (
                    <small className="muted-text" style={{ display: 'block', marginTop: '0.3rem' }}>
                      Device photo selected and compressed — click Save to apply.
                    </small>
                  )}
                </div>

                <div className="photo-preview-box">
                  {pizzaForm.image ? (
                    <img src={pizzaForm.image} alt="Pizza preview" />
                  ) : (
                    <span>No Photo</span>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                <button type="submit" className="btn btn-primary" disabled={savingPizza}>
                  {savingPizza
                    ? 'Saving...'
                    : editingPizzaId
                      ? 'Save Pizza Changes'
                      : 'Add Pizza to Menu'}
                </button>
                {editingPizzaId && (
                  <button type="button" className="btn btn-outline" onClick={resetPizzaForm}>
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="admin-pizza-grid">
            {pizzas.map((pizza) => {
              const ing = pizza.ingredients || {};
              const tags = [
                ing.base?.name,
                ing.sauce?.name,
                ing.cheese?.name,
                ...(ing.vegetables || []).map((v) => v.name),
              ].filter(Boolean);

              return (
                <article key={pizza._id} className="card admin-pizza-card">
                  <div className="pizza-card-media">
                    {pizza.image ? (
                      <img src={pizza.image} alt={pizza.name} className="pizza-card-img" />
                    ) : (
                      <div className="pizza-card-placeholder" aria-hidden="true">
                        <span>No Photo</span>
                      </div>
                    )}
                  </div>

                  <div className="cart-item-top">
                    <h3 className="card-title">{pizza.name}</h3>
                    <span className="price">₹{pizza.price}</span>
                  </div>
                  <p className="card-desc">{pizza.description}</p>

                  <div className="ingredient-tags">
                    {tags.map((name, idx) => (
                      <span key={`${name}-${idx}`} className="tag">
                        {name}
                      </span>
                    ))}
                  </div>

                  <div className="row-actions" style={{ marginTop: 'auto' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => handleEditPizza(pizza)}
                    >
                      Edit / Photo
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-outline btn-sm"
                      onClick={() => handleDeletePizza(pizza)}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {!loading && tab === 'inventory' && (
        <>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '1rem',
              gap: '0.75rem',
              flexWrap: 'wrap',
            }}
          >
            <span className="muted-text">
              {lowStockCount > 0
                ? `${lowStockCount} item(s) currently below threshold.`
                : 'All inventory levels look healthy.'}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={checkingAlert}
              onClick={handleCheckLowStock}
            >
              {checkingAlert ? 'Checking...' : 'Check Low Stock & Send Alert'}
            </button>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Threshold</th>
                  <th>Health</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {inventory.map((item) => {
                  const rowEdit = edits[item._id] || {
                    stock: String(item.stock),
                    threshold: String(item.threshold),
                  };
                  const isLow = item.stock < item.threshold;

                  return (
                    <tr key={item._id}>
                      <td>
                        <strong>{item.name}</strong>
                      </td>
                      <td style={{ textTransform: 'capitalize' }}>{item.category}</td>
                      <td>₹{item.price}</td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          className="inline-input"
                          value={rowEdit.stock}
                          onChange={(e) => handleEditField(item._id, 'stock', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          className="inline-input"
                          value={rowEdit.threshold}
                          onChange={(e) => handleEditField(item._id, 'threshold', e.target.value)}
                        />
                      </td>
                      <td>
                        <span className={`badge ${isLow ? 'badge-low' : 'badge-ok'}`}>
                          {isLow ? 'Low Stock' : 'In Stock'}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => handleSaveInventory(item)}
                        >
                          Save
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
