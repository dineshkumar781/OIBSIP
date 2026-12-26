const cron = require('node-cron');
const Inventory = require('../models/Inventory');
const sendEmail = require('./sendEmail');

const checkLowStockAndAlert = async () => {
  try {
    const lowStockItems = await Inventory.find({
      $expr: { $lt: ['$stock', '$threshold'] },
    }).sort({ category: 1, name: 1 });

    if (lowStockItems.length === 0) {
      return { alerted: false, count: 0 };
    }

    const adminEmail =
      process.env.ADMIN_EMAIL && process.env.ADMIN_EMAIL !== 'your_admin_email@gmail.com'
        ? process.env.ADMIN_EMAIL
        : 'admin@pizzadelivery.local';

    const lines = lowStockItems.map(
      (item) =>
        `- ${item.name} (${item.category}): ${item.stock} left (threshold: ${item.threshold})`
    );

    const text = `Low Stock Alert!\n\nThe following items are below their threshold:\n\n${lines.join(
      '\n'
    )}\n\nPlease restock them from the Admin Inventory Dashboard.`;

    const html = `
      <h2>Low Stock Alert</h2>
      <p>The following inventory items are below their threshold:</p>
      <ul>
        ${lowStockItems
          .map(
            (item) =>
              `<li><strong>${item.name}</strong> (${item.category}): <b>${item.stock}</b> left (threshold: ${item.threshold})</li>`
          )
          .join('')}
      </ul>
      <p>Please restock them from the Admin Inventory Dashboard.</p>
    `;

    await sendEmail({
      to: adminEmail,
      subject: `Low Stock Alert: ${lowStockItems.length} item(s) need restocking`,
      text,
      html,
    });

    console.log(`[CRON] Low-stock alert sent for ${lowStockItems.length} item(s).`);
    return { alerted: true, count: lowStockItems.length, items: lowStockItems };
  } catch (error) {
    console.error(`[CRON] Low-stock check error: ${error.message}`);
    return { alerted: false, error: error.message };
  }
};

const startStockAlertCron = () => {
  // Default: runs at minute 0 of every hour (0 * * * *)
  const schedule = process.env.STOCK_CRON_SCHEDULE || '0 * * * *';
  cron.schedule(schedule, () => {
    console.log('[CRON] Running scheduled inventory check...');
    checkLowStockAndAlert();
  });
  console.log(`[CRON] Stock alert scheduler started (${schedule})`);
};

module.exports = { checkLowStockAndAlert, startStockAlertCron };