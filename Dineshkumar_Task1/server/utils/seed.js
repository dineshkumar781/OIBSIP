require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Inventory = require('../models/Inventory');
const Pizza = require('../models/Pizza');

const inventorySeed = [
  // 5 Pizza Bases
  { name: 'Classic Hand Tossed', category: 'base', price: 80, stock: 30, threshold: 20 },
  { name: 'Thin Crust', category: 'base', price: 90, stock: 30, threshold: 20 },
  { name: 'Whole Wheat Crust', category: 'base', price: 100, stock: 25, threshold: 20 },
  { name: 'Cheese Burst Base', category: 'base', price: 130, stock: 25, threshold: 20 },
  { name: 'Gluten-Free Base', category: 'base', price: 140, stock: 25, threshold: 20 },

  // 5 Sauces
  { name: 'Classic Tomato Basil', category: 'sauce', price: 40, stock: 30, threshold: 20 },
  { name: 'Spicy Arrabbiata', category: 'sauce', price: 50, stock: 30, threshold: 20 },
  { name: 'Garlic White Alfredo', category: 'sauce', price: 60, stock: 25, threshold: 20 },
  { name: 'Smoky BBQ Sauce', category: 'sauce', price: 55, stock: 25, threshold: 20 },
  { name: 'Pesto Sauce', category: 'sauce', price: 70, stock: 25, threshold: 20 },

  // 4 Cheeses
  { name: 'Mozzarella', category: 'cheese', price: 60, stock: 40, threshold: 20 },
  { name: 'Cheddar', category: 'cheese', price: 65, stock: 35, threshold: 20 },
  { name: 'Parmesan Blend', category: 'cheese', price: 75, stock: 30, threshold: 20 },
  { name: 'Vegan Cheese', category: 'cheese', price: 85, stock: 25, threshold: 20 },

  // 6 Vegetables
  { name: 'Onions', category: 'vegetable', price: 20, stock: 40, threshold: 20 },
  { name: 'Capsicum', category: 'vegetable', price: 25, stock: 40, threshold: 20 },
  { name: 'Tomatoes', category: 'vegetable', price: 20, stock: 40, threshold: 20 },
  { name: 'Sweet Corn', category: 'vegetable', price: 30, stock: 35, threshold: 20 },
  { name: 'Mushrooms', category: 'vegetable', price: 40, stock: 30, threshold: 20 },
  { name: 'Black Olives', category: 'vegetable', price: 45, stock: 30, threshold: 20 },
];

const seedData = async () => {
  try {
    await connectDB();

    // 1. Seed Inventory
    const itemMap = {};
    for (const item of inventorySeed) {
      let doc = await Inventory.findOne({ name: item.name, category: item.category });
      if (!doc) {
        doc = await Inventory.create(item);
      }
      itemMap[item.name] = doc._id;
    }
    console.log(`Inventory ready: ${Object.keys(itemMap).length} items`);

    // 2. Seed Ready-Made Pizzas
    const pizzaSeed = [
      {
        name: 'Margherita Classic',
        description: 'Hand tossed base with classic tomato basil sauce, mozzarella, and fresh tomatoes.',
        price: 249,
        image: '',
        ingredients: {
          base: itemMap['Classic Hand Tossed'],
          sauce: itemMap['Classic Tomato Basil'],
          cheese: itemMap['Mozzarella'],
          vegetables: [itemMap['Tomatoes']],
        },
      },
      {
        name: 'Farmhouse Delight',
        description: 'Loaded with onions, capsicum, tomatoes, and mushrooms on a classic crust.',
        price: 349,
        image: '',
        ingredients: {
          base: itemMap['Classic Hand Tossed'],
          sauce: itemMap['Classic Tomato Basil'],
          cheese: itemMap['Mozzarella'],
          vegetables: [
            itemMap['Onions'],
            itemMap['Capsicum'],
            itemMap['Tomatoes'],
            itemMap['Mushrooms'],
          ],
        },
      },
      {
        name: 'Spicy Arrabbiata Veggie',
        description: 'Crispy thin crust topped with fiery arrabbiata sauce, cheddar, onions, and capsicum.',
        price: 329,
        image: '',
        ingredients: {
          base: itemMap['Thin Crust'],
          sauce: itemMap['Spicy Arrabbiata'],
          cheese: itemMap['Cheddar'],
          vegetables: [itemMap['Onions'], itemMap['Capsicum'], itemMap['Black Olives']],
        },
      },
      {
        name: 'BBQ Corn & Olive',
        description: 'Cheese burst base layered with smoky BBQ sauce, sweet corn, onions, and black olives.',
        price: 369,
        image: '',
        ingredients: {
          base: itemMap['Cheese Burst Base'],
          sauce: itemMap['Smoky BBQ Sauce'],
          cheese: itemMap['Mozzarella'],
          vegetables: [itemMap['Sweet Corn'], itemMap['Onions'], itemMap['Black Olives']],
        },
      },
      {
        name: 'Pesto Mushroom Supreme',
        description: 'Whole wheat crust with pesto sauce, parmesan blend, mushrooms, and sweet corn.',
        price: 399,
        image: '',
        ingredients: {
          base: itemMap['Whole Wheat Crust'],
          sauce: itemMap['Pesto Sauce'],
          cheese: itemMap['Parmesan Blend'],
          vegetables: [itemMap['Mushrooms'], itemMap['Sweet Corn']],
        },
      },
    ];

    for (const pizza of pizzaSeed) {
      const existing = await Pizza.findOne({ name: pizza.name });
      if (!existing) {
        await Pizza.create(pizza);
      }
    }
    console.log(`Pizzas ready: ${pizzaSeed.length} varieties`);

    // 3. Seed Separate Admin User
    const adminEmail =
      process.env.ADMIN_EMAIL && process.env.ADMIN_EMAIL !== 'your_admin_email@gmail.com'
        ? process.env.ADMIN_EMAIL.toLowerCase()
        : 'admin@pizzadelivery.local';
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@12345';

    const existingAdmin = await User.findOne({ email: adminEmail });
    if (!existingAdmin) {
      await User.create({
        name: 'Store Admin',
        email: adminEmail,
        password: adminPassword,
        role: 'admin',
        isVerified: true,
      });
      console.log(`Admin created -> Email: ${adminEmail} | Password: ${adminPassword}`);
    } else {
      console.log(`Admin already exists -> Email: ${adminEmail}`);
    }

    await mongoose.connection.close();
    console.log('Seeding completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error(`Seed error: ${error.message}`);
    process.exit(1);
  }
};

seedData();