const express = require('express');
const Pizza = require('../models/Pizza');
const Inventory = require('../models/Inventory');

const router = express.Router();

// GET /api/pizzas (Ready-made pizza varieties)
router.get('/', async (req, res) => {
  try {
    const pizzas = await Pizza.find()
      .populate('ingredients.base', 'name price stock')
      .populate('ingredients.sauce', 'name price stock')
      .populate('ingredients.cheese', 'name price stock')
      .populate('ingredients.vegetables', 'name price stock')
      .sort({ price: 1 });

    res.json(pizzas);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load pizzas' });
  }
});

// GET /api/pizzas/options (Custom Pizza Builder ingredients)
router.get('/options', async (req, res) => {
  try {
    const items = await Inventory.find().sort({ category: 1, price: 1 });

    res.json({
      bases: items.filter((item) => item.category === 'base'),
      sauces: items.filter((item) => item.category === 'sauce'),
      cheeses: items.filter((item) => item.category === 'cheese'),
      vegetables: items.filter((item) => item.category === 'vegetable'),
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load builder options' });
  }
});

module.exports = router;