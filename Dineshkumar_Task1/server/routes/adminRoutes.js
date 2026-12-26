const express = require('express');
const mongoose = require('mongoose');
const Inventory = require('../models/Inventory');
const Order = require('../models/Order');
const Pizza = require('../models/Pizza');
const { protect, adminOnly } = require('../middleware/auth');
const { checkLowStockAndAlert } = require('../utils/stockCron');

const router = express.Router();

const ALLOWED_STATUSES = ['Order Received', 'In Kitchen', 'Sent to Delivery'];

const isValidImageValue = (value) => {
  if (!value) return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^https?:\/\/\S+$/i.test(trimmed) && trimmed.length <= 2000) return true;
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed) &&
    trimmed.length <= 3500000
  ) {
    return true;
  }
  return false;
};

const populatePizza = (query) =>
  query
    .populate('ingredients.base', 'name price stock category')
    .populate('ingredients.sauce', 'name price stock category')
    .populate('ingredients.cheese', 'name price stock category')
    .populate('ingredients.vegetables', 'name price stock category');

const validatePizzaBody = async (body = {}) => {
  const { name, description, price, image = '', baseId, sauceId, cheeseId, vegetableIds = [] } = body;

  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanDescription = typeof description === 'string' ? description.trim() : '';
  const parsedPrice = Number(price);
  const cleanImage = typeof image === 'string' ? image.trim() : '';

  if (!cleanName || cleanName.length > 80) {
    return { error: { status: 400, message: 'Pizza name is required (max 80 characters)' } };
  }
  if (!cleanDescription || cleanDescription.length > 300) {
    return { error: { status: 400, message: 'Description is required (max 300 characters)' } };
  }
  if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
    return { error: { status: 400, message: 'Price must be 0 or greater' } };
  }
  if (!isValidImageValue(cleanImage)) {
    return {
      error: {
        status: 400,
        message: 'Photo must be a valid http/https image URL or an uploaded PNG/JPG/WEBP/GIF image',
      },
    };
  }

  if (
    !mongoose.Types.ObjectId.isValid(baseId) ||
    !mongoose.Types.ObjectId.isValid(sauceId) ||
    !mongoose.Types.ObjectId.isValid(cheeseId)
  ) {
    return { error: { status: 400, message: 'Select a valid base, sauce, and cheese' } };
  }

  const uniqueVegIds = [...new Set(Array.isArray(vegetableIds) ? vegetableIds.map(String) : [])];
  if (uniqueVegIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    return { error: { status: 400, message: 'One or more selected vegetables are invalid' } };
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
    return { error: { status: 400, message: 'Selected base, sauce, or cheese was not found' } };
  }
  if (vegetables.length !== uniqueVegIds.length) {
    return { error: { status: 400, message: 'One or more selected vegetables were not found' } };
  }

  return {
    data: {
      name: cleanName,
      description: cleanDescription,
      price: parsedPrice,
      image: cleanImage,
      ingredients: {
        base: base._id,
        sauce: sauce._id,
        cheese: cheese._id,
        vegetables: vegetables.map((v) => v._id),
      },
    },
  };
};

const emitPizzasUpdated = (req) => {
  const io = req.app.get('io');
  if (io) {
    io.emit('pizzas:updated');
  }
};

// Protect every route in this file (Admin JWT required)
router.use(protect, adminOnly);

// ---------------- PIZZAS MANAGEMENT ----------------

// GET /api/admin/pizzas
router.get('/pizzas', async (req, res) => {
  try {
    const pizzas = await populatePizza(Pizza.find().sort({ createdAt: -1 }));
    res.json(pizzas);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load pizzas' });
  }
});

// POST /api/admin/pizzas (Add new pizza variety with optional photo)
router.post('/pizzas', async (req, res) => {
  try {
    const validation = await validatePizzaBody(req.body);
    if (validation.error) {
      return res.status(validation.error.status).json({ message: validation.error.message });
    }

    const created = await Pizza.create(validation.data);
    const populated = await populatePizza(Pizza.findById(created._id));
    emitPizzasUpdated(req);

    res.status(201).json(populated);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'A pizza with this name already exists' });
    }
    res.status(500).json({ message: error.message || 'Failed to add pizza' });
  }
});

// PUT /api/admin/pizzas/:id (Edit pizza details, ingredients, or photo)
router.put('/pizzas/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid pizza ID' });
    }

    const validation = await validatePizzaBody(req.body);
    if (validation.error) {
      return res.status(validation.error.status).json({ message: validation.error.message });
    }

    const updated = await populatePizza(
      Pizza.findByIdAndUpdate(req.params.id, validation.data, {
        returnDocument: 'after',
        runValidators: true,
      })
    );

    if (!updated) {
      return res.status(404).json({ message: 'Pizza not found' });
    }

    emitPizzasUpdated(req);
    res.json(updated);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'Another pizza already uses this name' });
    }
    res.status(500).json({ message: error.message || 'Failed to update pizza' });
  }
});

// DELETE /api/admin/pizzas/:id (Remove pizza variety from menu)
router.delete('/pizzas/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid pizza ID' });
    }

    const deleted = await Pizza.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: 'Pizza not found' });
    }

    emitPizzasUpdated(req);
    res.json({ message: `"${deleted.name}" removed from menu.`, pizzaId: String(deleted._id) });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to delete pizza' });
  }
});

// ---------------- INVENTORY MANAGEMENT ----------------

// GET /api/admin/inventory
router.get('/inventory', async (req, res) => {
  try {
    const items = await Inventory.find().sort({ category: 1, name: 1 });
    res.json(items);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load inventory' });
  }
});

// PUT /api/admin/inventory/:id (Manual stock / threshold / price update)
router.put('/inventory/:id', async (req, res) => {
  try {
    const { stock, threshold, price } = req.body || {};
    const update = {};

    if (stock !== undefined) {
      const parsedStock = Number(stock);
      if (Number.isNaN(parsedStock) || parsedStock < 0) {
        return res.status(400).json({ message: 'Stock must be 0 or greater' });
      }
      update.stock = parsedStock;
    }

    if (threshold !== undefined) {
      const parsedThreshold = Number(threshold);
      if (Number.isNaN(parsedThreshold) || parsedThreshold < 0) {
        return res.status(400).json({ message: 'Threshold must be 0 or greater' });
      }
      update.threshold = parsedThreshold;
    }

    if (price !== undefined) {
      const parsedPrice = Number(price);
      if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
        return res.status(400).json({ message: 'Price must be 0 or greater' });
      }
      update.price = parsedPrice;
    }

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ message: 'Provide stock, threshold, or price to update' });
    }

    const updatedItem = await Inventory.findByIdAndUpdate(req.params.id, update, {
      returnDocument: 'after',
      runValidators: true,
    });

    if (!updatedItem) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }

    res.json(updatedItem);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to update inventory item' });
  }
});

// POST /api/admin/inventory/check-low-stock (Run alert check immediately)
router.post('/inventory/check-low-stock', async (req, res) => {
  try {
    const result = await checkLowStockAndAlert();
    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Low-stock check failed' });
  }
});

// ---------------- ORDERS MANAGEMENT ----------------

// GET /api/admin/orders (Paid online + COD orders)
router.get('/orders', async (req, res) => {
  try {
    const orders = await Order.find({
      $or: [
        { paymentStatus: 'paid' },
        { paymentMethod: 'cod', paymentStatus: 'pending' },
      ],
    })
      .populate('user', 'name email')
      .sort({ createdAt: -1 });

    res.json(orders);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load orders' });
  }
});

// PUT /api/admin/orders/:id/status
router.put('/orders/:id/status', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid order ID' });
    }

    const { status } = req.body || {};
    if (!ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({
        message: `Invalid status. Allowed: ${ALLOWED_STATUSES.join(', ')}`,
      });
    }

    const updatedOrder = await Order.findByIdAndUpdate(
      req.params.id,
      { status },
      { returnDocument: 'after', runValidators: true }
    ).populate('user', 'name email');

    if (!updatedOrder) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const io = req.app.get('io');
    if (io) {
      if (updatedOrder.user?._id) {
        io.to(`user:${updatedOrder.user._id}`).emit('order:statusUpdated', updatedOrder);
      }
      io.to('admins').emit('order:statusUpdated', updatedOrder);
    }

    res.json(updatedOrder);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to update order status' });
  }
});

// PUT /api/admin/orders/:id/mark-paid (Confirm cash collected for COD order)
router.put('/orders/:id/mark-paid', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid order ID' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.paymentMethod !== 'cod') {
      return res.status(400).json({ message: 'Only COD orders can be marked as paid here' });
    }

    if (order.paymentStatus !== 'paid') {
      order.paymentStatus = 'paid';
      order.paidAt = new Date();
      await order.save();
    }

    const populatedOrder = await Order.findById(order._id).populate('user', 'name email');

    const io = req.app.get('io');
    if (io) {
      if (populatedOrder.user?._id) {
        io.to(`user:${populatedOrder.user._id}`).emit('order:statusUpdated', populatedOrder);
      }
      io.to('admins').emit('order:statusUpdated', populatedOrder);
    }

    res.json(populatedOrder);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to mark COD order as paid' });
  }
});

// DELETE /api/admin/orders/:id (Permanently delete a delivered order)
router.delete('/orders/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid order ID' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.status !== 'Sent to Delivery') {
      return res.status(400).json({
        message: 'Only completed orders ("Sent to Delivery") can be deleted.',
      });
    }

    const customerId = String(order.user);
    const deletedId = String(order._id);
    await order.deleteOne();

    const io = req.app.get('io');
    if (io) {
      io.to('admins').emit('order:deleted', { orderId: deletedId });
      io.to(`user:${customerId}`).emit('order:deleted', { orderId: deletedId });
    }

    res.json({ message: 'Order permanently deleted.', orderId: deletedId });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to delete order' });
  }
});

module.exports = router;