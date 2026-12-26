const mongoose = require('mongoose');

const inventorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      enum: ['base', 'sauce', 'cheese', 'vegetable'],
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    stock: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    threshold: {
      type: Number,
      required: true,
      default: 20,
      min: 0,
    },
  },
  { timestamps: true }
);

inventorySchema.index({ name: 1, category: 1 }, { unique: true });

module.exports = mongoose.model('Inventory', inventorySchema);