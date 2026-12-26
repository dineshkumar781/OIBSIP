const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const Razorpay = require('razorpay');
const Order = require('../models/Order');
const Pizza = require('../models/Pizza');
const Inventory = require('../models/Inventory');
const { protect } = require('../middleware/auth');

const router = express.Router();

const getRazorpayInstance = () => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (
    !keyId ||
    !keySecret ||
    keyId === 'your_razorpay_test_key_id' ||
    keySecret === 'your_razorpay_test_key_secret'
  ) {
    return null;
  }

  return new Razorpay({ key_id: keyId, key_secret: keySecret });
};

const toSelection = (item) => ({
  item: item._id,
  name: item.name,
  price: item.price,
});

const generateReceiptNumber = (prefix) => {
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `SC-${prefix}-${Date.now().toString().slice(-6)}-${suffix}`;
};

const aggregateIngredientRequirements = (items) => {
  const requirements = new Map();

  for (const orderItem of items) {
    const qty = orderItem.quantity || 1;
    const seenInItem = new Set();
    const rawEntries = [
      orderItem.selections?.base,
      orderItem.selections?.sauce,
      orderItem.selections?.cheese,
      ...(orderItem.selections?.vegetables || []),
    ].filter(Boolean);

    for (const entry of rawEntries) {
      const id = String(entry.item);
      if (seenInItem.has(id)) continue;
      seenInItem.add(id);

      const current = requirements.get(id);
      if (current) {
        current.qty += qty;
      } else {
        requirements.set(id, { id, name: entry.name, qty });
      }
    }
  }

  return Array.from(requirements.values());
};

const validateAggregatedStock = async (items) => {
  const requirements = aggregateIngredientRequirements(items);
  if (requirements.length === 0) {
    return { ok: false, message: 'No ingredients found in order' };
  }

  const docs = await Inventory.find({
    _id: { $in: requirements.map((r) => r.id) },
  });
  const docMap = new Map(docs.map((d) => [String(d._id), d]));

  for (const req of requirements) {
    const doc = docMap.get(req.id);
    if (!doc || doc.stock < req.qty) {
      return {
        ok: false,
        message: `Insufficient stock for ${doc ? doc.name : req.name} (need ${req.qty}, available ${doc ? doc.stock : 0})`,
      };
    }
  }

  return { ok: true };
};

const resolveSingleItem = async (rawItem = {}) => {
  const { pizzaId, selections, quantity = 1 } = rawItem;
  const qty = Number(quantity);

  if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
    return {
      error: { status: 400, message: 'Quantity for each item must be a whole number between 1 and 20' },
    };
  }

  if (pizzaId) {
    if (!mongoose.Types.ObjectId.isValid(pizzaId)) {
      return { error: { status: 400, message: 'Invalid pizza ID' } };
    }

    const pizza = await Pizza.findById(pizzaId).populate(
      'ingredients.base ingredients.sauce ingredients.cheese ingredients.vegetables'
    );
    if (!pizza) {
      return { error: { status: 404, message: 'One of the selected pizzas was not found' } };
    }

    const { base, sauce, cheese, vegetables = [] } = pizza.ingredients;
    if (!base || !sauce || !cheese) {
      return { error: { status: 400, message: `"${pizza.name}" is missing required ingredients` } };
    }

    const validVegetables = vegetables.filter(Boolean);
    return {
      item: {
        pizzaName: pizza.name,
        quantity: qty,
        unitPrice: pizza.price,
        subtotal: pizza.price * qty,
        selections: {
          base: toSelection(base),
          sauce: toSelection(sauce),
          cheese: toSelection(cheese),
          vegetables: validVegetables.map(toSelection),
        },
      },
    };
  }

  if (selections && selections.baseId && selections.sauceId && selections.cheeseId) {
    const { baseId, sauceId, cheeseId, vegetableIds = [] } = selections;
    if (
      !mongoose.Types.ObjectId.isValid(baseId) ||
      !mongoose.Types.ObjectId.isValid(sauceId) ||
      !mongoose.Types.ObjectId.isValid(cheeseId)
    ) {
      return { error: { status: 400, message: 'Invalid base, sauce, or cheese ID' } };
    }

    const uniqueVegIds = [...new Set(Array.isArray(vegetableIds) ? vegetableIds.map(String) : [])];
    if (uniqueVegIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
      return { error: { status: 400, message: 'One or more selected vegetable IDs are invalid' } };
    }

    const [base, sauce, cheese, vegetables] = await Promise.all([
      Inventory.findOne({ _id: baseId, category: 'base' }),
      Inventory.findOne({ _id: sauceId, category: 'sauce' }),
      Inventory.findOne({ _id: cheeseId, category: 'cheese' }),
      uniqueVegIds.length > 0
        ? Inventory.find({ _id: { $in: uniqueVegIds }, category: 'vegetable' })
        : Promise.resolve([]),
    ]);

    if (!base || !sauce || !cheese) {
      return { error: { status: 400, message: 'Please select a valid base, sauce, and cheese' } };
    }
    if (vegetables.length !== uniqueVegIds.length) {
      return { error: { status: 400, message: 'One or more selected vegetables are invalid' } };
    }

    const unitPrice =
      base.price +
      sauce.price +
      cheese.price +
      vegetables.reduce((sum, veg) => sum + veg.price, 0);

    return {
      item: {
        pizzaName: rawItem.pizzaName ? String(rawItem.pizzaName).trim().slice(0, 80) : 'Custom Pizza',
        quantity: qty,
        unitPrice,
        subtotal: unitPrice * qty,
        selections: {
          base: toSelection(base),
          sauce: toSelection(sauce),
          cheese: toSelection(cheese),
          vegetables: vegetables.map(toSelection),
        },
      },
    };
  }

  return {
    error: { status: 400, message: 'Provide either pizzaId or custom pizza selections' },
  };
};

const resolveOrderPayload = async (body = {}) => {
  let rawItems = [];

  if (Array.isArray(body.items) && body.items.length > 0) {
    if (body.items.length > 20) {
      return { error: { status: 400, message: 'You can order up to 20 different items at once' } };
    }
    rawItems = body.items;
  } else {
    rawItems = [body];
  }

  const resolvedItems = [];
  for (const raw of rawItems) {
    const result = await resolveSingleItem(raw);
    if (result.error) return result;
    resolvedItems.push(result.item);
  }

  const totalQty = resolvedItems.reduce((sum, item) => sum + item.quantity, 0);
  if (totalQty > 50) {
    return { error: { status: 400, message: 'Maximum 50 pizzas per order' } };
  }

  const stockCheck = await validateAggregatedStock(resolvedItems);
  if (!stockCheck.ok) {
    return { error: { status: 400, message: stockCheck.message } };
  }

  const totalAmount = resolvedItems.reduce((sum, item) => sum + item.subtotal, 0);
  const pizzaName =
    resolvedItems.length === 1
      ? resolvedItems[0].pizzaName
      : `${resolvedItems[0].pizzaName} + ${resolvedItems.length - 1} more`;

  return {
    items: resolvedItems,
    pizzaName,
    selections: resolvedItems[0].selections,
    quantity: totalQty,
    totalAmount,
  };
};

const rollbackStock = async (decremented) => {
  for (const entry of decremented) {
    await Inventory.findByIdAndUpdate(entry.id, { $inc: { stock: entry.qty } });
  }
};

const decrementStockOrFail = async (orderLike) => {
  const orderItems =
    Array.isArray(orderLike.items) && orderLike.items.length > 0
      ? orderLike.items
      : [{ selections: orderLike.selections, quantity: orderLike.quantity }];

  const requirements = aggregateIngredientRequirements(orderItems);
  const decremented = [];

  for (const req of requirements) {
    const updated = await Inventory.findOneAndUpdate(
      { _id: req.id, stock: { $gte: req.qty } },
      { $inc: { stock: -req.qty } },
      { returnDocument: 'after' }
    );

    if (!updated) {
      await rollbackStock(decremented);
      return { ok: false, failedItemName: req.name };
    }

    decremented.push({ id: req.id, qty: req.qty });
  }

  return { ok: true, decremented };
};

const emitOrderCreated = (req, populatedOrder) => {
  const io = req.app.get('io');
  if (!io) return;
  io.to('admins').emit('order:created', populatedOrder);
  if (populatedOrder.user?._id) {
    io.to(`user:${populatedOrder.user._id}`).emit('order:statusUpdated', populatedOrder);
  }
};

// POST /api/orders/create-razorpay-order (Single item OR cart items; Razorpay or Demo Mode)
router.post('/create-razorpay-order', protect, async (req, res) => {
  try {
    const resolved = await resolveOrderPayload(req.body);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ message: resolved.error.message });
    }

    const { items, pizzaName, selections, quantity, totalAmount } = resolved;
    const razorpay = getRazorpayInstance();

    if (!razorpay) {
      const demoOrderId = `DEMO_ORD_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const order = await Order.create({
        user: req.user._id,
        items,
        pizzaName,
        selections,
        quantity,
        totalAmount,
        paymentMethod: 'online_demo',
        paymentStatus: 'pending',
        razorpayOrderId: demoOrderId,
        status: 'Order Received',
      });

      return res.status(201).json({
        mode: 'demo',
        orderId: order._id,
        demoOrderId,
        pizzaName,
        quantity,
        itemCount: items.length,
        amount: Math.round(totalAmount * 100),
        currency: 'INR',
        totalAmount,
      });
    }

    const rzpOrder = await razorpay.orders.create({
      amount: Math.round(totalAmount * 100),
      currency: 'INR',
      receipt: `pizza_${Date.now()}`,
    });

    const order = await Order.create({
      user: req.user._id,
      items,
      pizzaName,
      selections,
      quantity,
      totalAmount,
      paymentMethod: 'razorpay',
      paymentStatus: 'pending',
      razorpayOrderId: rzpOrder.id,
      status: 'Order Received',
    });

    res.status(201).json({
      mode: 'razorpay',
      orderId: order._id,
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      totalAmount,
      keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Could not create payment order' });
  }
});

// POST /api/orders/verify-payment (Real Razorpay checkout verification)
router.post('/verify-payment', protect, async (req, res) => {
  try {
    const {
      orderId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body || {};

    if (!orderId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ message: 'Incomplete payment verification data' });
    }

    if (!process.env.RAZORPAY_KEY_SECRET) {
      return res.status(400).json({ message: 'Razorpay secret is not configured on the server' });
    }

    const order = await Order.findOne({ _id: orderId, user: req.user._id });
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.paymentMethod !== 'razorpay') {
      return res.status(400).json({ message: 'This order is not a Razorpay checkout order' });
    }

    if (order.paymentStatus === 'paid') {
      return res.json({ message: 'Order already verified', order });
    }

    if (order.razorpayOrderId !== razorpay_order_id) {
      return res.status(400).json({ message: 'Razorpay order ID mismatch' });
    }

    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedSignature, 'utf8');
    const receivedBuf = Buffer.from(razorpay_signature, 'utf8');
    const isValid =
      expectedBuf.length === receivedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, receivedBuf);

    if (!isValid) {
      order.paymentStatus = 'failed';
      await order.save();
      return res.status(400).json({ message: 'Invalid payment signature' });
    }

    const stockResult = await decrementStockOrFail(order);
    if (!stockResult.ok) {
      order.paymentStatus = 'failed';
      await order.save();
      return res.status(400).json({
        message: `Insufficient stock for ${stockResult.failedItemName}`,
      });
    }

    order.paymentStatus = 'paid';
    order.razorpayPaymentId = razorpay_payment_id;
    order.razorpaySignature = razorpay_signature;
    order.receiptNumber = generateReceiptNumber('RZP');
    order.paidAt = new Date();
    order.status = 'Order Received';
    await order.save();

    const populatedOrder = await Order.findById(order._id).populate('user', 'name email');
    emitOrderCreated(req, populatedOrder);

    res.json({ message: 'Payment verified and order confirmed!', order: populatedOrder });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Payment verification failed' });
  }
});

// POST /api/orders/verify-demo-payment (Simulated online payment success)
router.post('/verify-demo-payment', protect, async (req, res) => {
  try {
    const { orderId } = req.body || {};
    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ message: 'Valid orderId is required' });
    }

    const order = await Order.findOne({ _id: orderId, user: req.user._id });
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.paymentMethod !== 'online_demo') {
      return res.status(400).json({ message: 'This order is not enabled for demo checkout' });
    }

    if (order.paymentStatus === 'paid') {
      const existing = await Order.findById(order._id).populate('user', 'name email');
      return res.json({ message: 'Demo payment already verified', order: existing });
    }

    if (order.paymentStatus !== 'pending') {
      return res.status(400).json({ message: 'This demo payment session is no longer active' });
    }

    const stockResult = await decrementStockOrFail(order);
    if (!stockResult.ok) {
      order.paymentStatus = 'failed';
      await order.save();
      return res.status(400).json({
        message: `Insufficient stock for ${stockResult.failedItemName}`,
      });
    }

    order.paymentStatus = 'paid';
    order.razorpayPaymentId = `DEMO_PAY_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    order.razorpaySignature = 'DEMO_SIMULATED';
    order.receiptNumber = generateReceiptNumber('DEMO');
    order.paidAt = new Date();
    order.status = 'Order Received';
    await order.save();

    const populatedOrder = await Order.findById(order._id).populate('user', 'name email');
    emitOrderCreated(req, populatedOrder);

    res.json({
      message: 'Demo payment verified and receipt generated!',
      order: populatedOrder,
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Could not confirm demo payment' });
  }
});

// POST /api/orders/demo-payment-failed (Simulated failure or cancel)
router.post('/demo-payment-failed', protect, async (req, res) => {
  try {
    const { orderId } = req.body || {};
    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ message: 'Valid orderId is required' });
    }

    const order = await Order.findOne({
      _id: orderId,
      user: req.user._id,
      paymentMethod: 'online_demo',
      paymentStatus: 'pending',
    });

    if (order) {
      order.paymentStatus = 'failed';
      await order.save();
    }

    res.json({ message: 'Demo payment marked as failed. Stock was not deducted.' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Could not update failed demo payment' });
  }
});

// POST /api/orders/create-cod-order (Cash on Delivery — single item OR cart items)
router.post('/create-cod-order', protect, async (req, res) => {
  let decremented = [];

  try {
    const resolved = await resolveOrderPayload(req.body);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ message: resolved.error.message });
    }

    const { items, pizzaName, selections, quantity, totalAmount } = resolved;
    const stockResult = await decrementStockOrFail({ items, selections, quantity });
    if (!stockResult.ok) {
      return res.status(400).json({
        message: `Insufficient stock for ${stockResult.failedItemName}`,
      });
    }

    decremented = stockResult.decremented;

    const order = await Order.create({
      user: req.user._id,
      items,
      pizzaName,
      selections,
      quantity,
      totalAmount,
      paymentMethod: 'cod',
      paymentStatus: 'pending',
      receiptNumber: generateReceiptNumber('COD'),
      status: 'Order Received',
    });

    const populatedOrder = await Order.findById(order._id).populate('user', 'name email');
    emitOrderCreated(req, populatedOrder);

    res.status(201).json({
      message: 'Cash on Delivery order placed successfully!',
      order: populatedOrder,
    });
  } catch (error) {
    if (decremented.length > 0) {
      await rollbackStock(decremented);
    }
    res.status(500).json({ message: error.message || 'Could not place COD order' });
  }
});

// GET /api/orders/my-orders (Paid online + active COD orders, excluding hidden)
router.get('/my-orders', protect, async (req, res) => {
  try {
    const orders = await Order.find({
      user: req.user._id,
      hiddenByCustomer: { $ne: true },
      $or: [
        { paymentStatus: 'paid' },
        { paymentMethod: 'cod', paymentStatus: 'pending' },
      ],
    }).sort({ createdAt: -1 });

    res.json(orders);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load orders' });
  }
});

// DELETE /api/orders/:id (Customer hides a delivered order from their own view)
router.delete('/:id', protect, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid order ID' });
    }

    const order = await Order.findOne({
      _id: req.params.id,
      user: req.user._id,
      hiddenByCustomer: { $ne: true },
    });

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.status !== 'Sent to Delivery') {
      return res.status(400).json({
        message: 'Only completed orders ("Sent to Delivery") can be removed.',
      });
    }

    order.hiddenByCustomer = true;
    await order.save();

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user._id}`).emit('order:deleted', { orderId: String(order._id) });
    }

    res.json({ message: 'Order removed from your history.', orderId: order._id });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to remove order' });
  }
});

module.exports = router;