const mongoose = require('mongoose');

const pizzaSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    image: {
      type: String,
      default: '',
    },
    ingredients: {
      base: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Inventory',
        required: true,
      },
      sauce: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Inventory',
        required: true,
      },
      cheese: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Inventory',
        required: true,
      },
      vegetables: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Inventory',
        },
      ],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Pizza', pizzaSchema);