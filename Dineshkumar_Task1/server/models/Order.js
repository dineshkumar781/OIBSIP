const mongoose = require('mongoose');

const ingredientSelectionSchema = new mongoose.Schema(
  {
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Inventory',
      required: true,
    },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const orderItemSchema = new mongoose.Schema(
  {
    pizzaName: {
      type: String,
      default: 'Custom Pizza',
    },
    selections: {
      base: { type: ingredientSelectionSchema, required: true },
      sauce: { type: ingredientSelectionSchema, required: true },
      cheese: { type: ingredientSelectionSchema, required: true },
      vegetables: [ingredientSelectionSchema],
    },
    quantity: {
      type: Number,
      default: 1,
      min: 1,
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    items: {
      type: [orderItemSchema],
      default: [],
    },
    pizzaName: {
      type: String,
      default: 'Custom Pizza',
    },
    selections: {
      base: { type: ingredientSelectionSchema, required: true },
      sauce: { type: ingredientSelectionSchema, required: true },
      cheese: { type: ingredientSelectionSchema, required: true },
      vegetables: [ingredientSelectionSchema],
    },
    quantity: {
      type: Number,
      default: 1,
      min: 1,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    paymentMethod: {
      type: String,
      enum: ['razorpay', 'online_demo', 'cod'],
      default: 'razorpay',
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid', 'failed'],
      default: 'pending',
    },
    receiptNumber: {
      type: String,
      default: null,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    hiddenByCustomer: {
      type: Boolean,
      default: false,
    },
    razorpayOrderId: {
      type: String,
      default: null,
    },
    razorpayPaymentId: {
      type: String,
      default: null,
    },
    razorpaySignature: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ['Order Received', 'In Kitchen', 'Sent to Delivery'],
      default: 'Order Received',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Order', orderSchema);