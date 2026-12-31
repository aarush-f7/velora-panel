import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { Customer, Order, Product } from '../models/index.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function daysFromNow(days) {
  return new Date(Date.now() + days * DAY_MS);
}

function daysAgo(days, hourIst = 12, minuteIst = 0) {
  const base = new Date(Date.now() - days * DAY_MS);
  const istDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(base);
  const hh = String(hourIst).padStart(2, '0');
  const mm = String(minuteIst).padStart(2, '0');
  return new Date(`${istDate}T${hh}:${mm}:00.000+05:30`);
}

// All prices are integer paise (1 INR = 100 paise)
const DEMO_PRODUCTS = [
  {
    name: 'Lumina Vitamin C Serum',
    slug: 'lumina-vitamin-c-serum',
    description: 'Brightening 10% Vitamin C daily facial serum.',
    category: 'Serum',
    tags: ['brightening', 'vitamin-c', 'bestseller'],
    themeColor: '#F3E8D2',
    isFeatured: true,
    variants: [
      {
        sku: 'VLR-LUM-30',
        sizeMl: 30,
        price: 129900,
        reorderLevel: 12,
        batches: [
          { batchCode: 'LUM30-EXP', quantity: 4, expiryDate: daysFromNow(-8), receivedAt: daysFromNow(-200) },
          { batchCode: 'LUM30-A1', quantity: 6, expiryDate: daysFromNow(18), receivedAt: daysFromNow(-120) },
          { batchCode: 'LUM30-B1', quantity: 40, expiryDate: daysFromNow(160), receivedAt: daysFromNow(-25) },
        ],
      },
      {
        sku: 'VLR-LUM-50',
        sizeMl: 50,
        price: 189900,
        reorderLevel: 10,
        batches: [
          { batchCode: 'LUM50-A1', quantity: 28, expiryDate: daysFromNow(140), receivedAt: daysFromNow(-40) },
        ],
      },
    ],
  },
  {
    name: 'Velvet Oud Eau de Parfum',
    slug: 'velvet-oud-eau-de-parfum',
    description: 'Warm amber, cedarwood, and rose oud fragrance.',
    category: 'Perfume',
    tags: ['luxury', 'evening', 'unisex'],
    themeColor: '#E8DCE4',
    isFeatured: true,
    variants: [
      {
        sku: 'VLR-OUD-50',
        sizeMl: 50,
        price: 249900,
        reorderLevel: 8,
        batches: [
          { batchCode: 'OUD50-A1', quantity: 5, expiryDate: daysFromNow(22), receivedAt: daysFromNow(-100) },
          { batchCode: 'OUD50-B1', quantity: 22, expiryDate: daysFromNow(280), receivedAt: daysFromNow(-20) },
        ],
      },
      {
        sku: 'VLR-OUD-100',
        sizeMl: 100,
        price: 399900,
        reorderLevel: 6,
        batches: [
          { batchCode: 'OUD100-A1', quantity: 3, expiryDate: daysFromNow(240), receivedAt: daysFromNow(-30) },
        ],
      },
    ],
  },
  {
    name: 'Hydra Calm Barrier Cream',
    slug: 'hydra-calm-barrier-cream',
    description: 'Ceramide and oat moisturizer for sensitive skin.',
    category: 'Cream',
    tags: ['ceramide', 'sensitive', 'hydrating'],
    themeColor: '#E6EDE3',
    isFeatured: true,
    variants: [
      {
        sku: 'VLR-HYD-50',
        sizeMl: 50,
        price: 99900,
        reorderLevel: 15,
        batches: [
          { batchCode: 'HYD50-A1', quantity: 8, expiryDate: daysFromNow(45), receivedAt: daysFromNow(-70) },
          { batchCode: 'HYD50-B1', quantity: 42, expiryDate: daysFromNow(180), receivedAt: daysFromNow(-15) },
        ],
      },
    ],
  },
  {
    name: 'Botanical Gel Cleanser',
    slug: 'botanical-gel-cleanser',
    description: 'Gentle pH-balanced green tea foaming cleanser.',
    category: 'Cleanser',
    tags: ['gentle', 'daily', 'oil-control'],
    themeColor: '#DFECE7',
    isFeatured: false,
    variants: [
      {
        sku: 'VLR-CLN-100',
        sizeMl: 100,
        price: 64900,
        reorderLevel: 15,
        batches: [
          { batchCode: 'CLN100-A1', quantity: 55, expiryDate: daysFromNow(210), receivedAt: daysFromNow(-35) },
        ],
      },
    ],
  },
  {
    name: 'Rose Neroli Body Lotion',
    slug: 'rose-neroli-body-lotion',
    description: 'Fast-absorbing shea and neroli body milk.',
    category: 'Body Care',
    tags: ['floral', 'body', 'moisturizing'],
    themeColor: '#F6E6E8',
    isFeatured: false,
    variants: [
      {
        sku: 'VLR-BDY-200',
        sizeMl: 200,
        price: 84900,
        reorderLevel: 10,
        batches: [
          { batchCode: 'BDY200-A1', quantity: 6, expiryDate: daysFromNow(75), receivedAt: daysFromNow(-60) },
        ],
      },
    ],
  },
  {
    name: 'Radiance Ritual Gift Set',
    slug: 'radiance-ritual-gift-set',
    description: 'Curated serum, cream, and mini perfume box.',
    category: 'Gift Set',
    tags: ['gift', 'festive', 'bundle'],
    themeColor: '#F2E7DC',
    isFeatured: true,
    variants: [
      {
        sku: 'VLR-GFT-01',
        sizeMl: 100,
        price: 349900,
        reorderLevel: 5,
        batches: [
          { batchCode: 'GFT01-A1', quantity: 0, expiryDate: daysFromNow(120), receivedAt: daysFromNow(-50) },
        ],
      },
    ],
  },
  {
    name: 'Night Peptide Repair Serum',
    slug: 'night-peptide-repair-serum',
    description: 'Overnight collagen-supporting peptide serum.',
    category: 'Serum',
    tags: ['night', 'anti-aging', 'peptide'],
    themeColor: '#DFE3EE',
    isFeatured: false,
    variants: [
      {
        sku: 'VLR-PEP-30',
        sizeMl: 30,
        price: 159900,
        reorderLevel: 10,
        batches: [
          { batchCode: 'PEP30-A1', quantity: 9, expiryDate: daysFromNow(12), receivedAt: daysFromNow(-150) },
          { batchCode: 'PEP30-B1', quantity: 25, expiryDate: daysFromNow(190), receivedAt: daysFromNow(-18) },
        ],
      },
    ],
  },
  {
    name: 'Saffron Rose Night Cream',
    slug: 'saffron-rose-night-cream',
    description: 'Rich saffron-infused restorative night balm.',
    category: 'Cream',
    tags: ['saffron', 'night', 'dry-skin'],
    themeColor: '#F5E1D4',
    isFeatured: false,
    variants: [
      {
        sku: 'VLR-SAF-50',
        sizeMl: 50,
        price: 139900,
        reorderLevel: 8,
        batches: [
          { batchCode: 'SAF50-A1', quantity: 20, expiryDate: daysFromNow(150), receivedAt: daysFromNow(-22) },
        ],
      },
    ],
  },
];

const DEMO_CUSTOMERS = [
  { name: 'Aanya Mehta', email: 'aanya.demo@velora.local', phone: '9820112201', city: 'Mumbai', state: 'Maharashtra', skinType: 'Sensitive' },
  { name: 'Riya Kapoor', email: 'riya.demo@velora.local', phone: '9820112202', city: 'New Delhi', state: 'Delhi', skinType: 'Dry' },
  { name: 'Kabir Nair', email: 'kabir.demo@velora.local', phone: '9820112203', city: 'Bengaluru', state: 'Karnataka', skinType: 'Oily' },
  { name: 'Meera Iyer', email: 'meera.demo@velora.local', phone: '9820112204', city: 'Chennai', state: 'Tamil Nadu', skinType: 'Combination' },
  { name: 'Arjun Verma', email: 'arjun.demo@velora.local', phone: '9820112205', city: 'Pune', state: 'Maharashtra', skinType: 'Normal' },
  { name: 'Diya Sengupta', email: 'diya.demo@velora.local', phone: '9820112206', city: 'Kolkata', state: 'West Bengal', skinType: 'Dry' },
  { name: 'Vivaan Rao', email: 'vivaan.demo@velora.local', phone: '9820112207', city: 'Hyderabad', state: 'Telangana', skinType: 'Oily' },
  { name: 'Neha Joshi', email: 'neha.demo@velora.local', phone: '9820112208', city: 'Jaipur', state: 'Rajasthan', skinType: 'Combination' },
  { name: 'Tara Kulkarni', email: 'tara.demo@velora.local', phone: '9820112209', city: 'Ahmedabad', state: 'Gujarat', skinType: 'Sensitive' },
  { name: 'Siddharth Malhotra', email: 'siddharth.demo@velora.local', phone: '9820112210', city: 'Chandigarh', state: 'Chandigarh', skinType: 'Normal' },
];

// Deterministic order plan spanning 88 days back through today
const DEMO_ORDER_PLAN = [
  { num: 1, daysAgo: 88, custIdx: 0, status: 'Delivered', lines: [['VLR-LUM-30', 1], ['VLR-CLN-100', 1]] },
  { num: 2, daysAgo: 84, custIdx: 1, status: 'Delivered', lines: [['VLR-SAF-50', 1]] },
  { num: 3, daysAgo: 79, custIdx: 2, status: 'Delivered', lines: [['VLR-OUD-50', 1], ['VLR-CLN-100', 2]] },
  { num: 4, daysAgo: 75, custIdx: 3, status: 'Cancelled', lines: [['VLR-LUM-50', 1]] },
  { num: 5, daysAgo: 71, custIdx: 4, status: 'Delivered', lines: [['VLR-BDY-200', 2]] },
  { num: 6, daysAgo: 66, custIdx: 5, status: 'Delivered', lines: [['VLR-PEP-30', 1], ['VLR-HYD-50', 1]] },
  { num: 7, daysAgo: 62, custIdx: 6, status: 'Delivered', lines: [['VLR-OUD-100', 1]] },
  { num: 8, daysAgo: 58, custIdx: 7, status: 'Delivered', lines: [['VLR-LUM-30', 2]] },
  { num: 9, daysAgo: 53, custIdx: 8, status: 'Delivered', lines: [['VLR-HYD-50', 2], ['VLR-CLN-100', 1]] },
  { num: 10, daysAgo: 49, custIdx: 9, status: 'Delivered', lines: [['VLR-GFT-01', 1]] },
  { num: 11, daysAgo: 44, custIdx: 0, status: 'Delivered', lines: [['VLR-PEP-30', 1]] },
  { num: 12, daysAgo: 41, custIdx: 1, status: 'Delivered', lines: [['VLR-OUD-50', 1], ['VLR-SAF-50', 1]] },
  { num: 13, daysAgo: 37, custIdx: 2, status: 'Cancelled', lines: [['VLR-OUD-100', 1]] },
  { num: 14, daysAgo: 34, custIdx: 3, status: 'Delivered', lines: [['VLR-LUM-50', 1], ['VLR-BDY-200', 1]] },
  { num: 15, daysAgo: 29, custIdx: 4, status: 'Delivered', lines: [['VLR-LUM-30', 1], ['VLR-HYD-50', 1]] },
  { num: 16, daysAgo: 26, custIdx: 5, status: 'Delivered', lines: [['VLR-SAF-50', 2]] },
  { num: 17, daysAgo: 23, custIdx: 6, status: 'Delivered', lines: [['VLR-CLN-100', 2], ['VLR-PEP-30', 1]] },
  { num: 18, daysAgo: 20, custIdx: 7, status: 'Delivered', lines: [['VLR-OUD-50', 1]] },
  { num: 19, daysAgo: 18, custIdx: 8, status: 'Delivered', lines: [['VLR-HYD-50', 1], ['VLR-BDY-200', 1]] },
  { num: 20, daysAgo: 15, custIdx: 9, status: 'Delivered', lines: [['VLR-LUM-50', 2]] },
  { num: 21, daysAgo: 13, custIdx: 0, status: 'Delivered', lines: [['VLR-OUD-50', 1], ['VLR-LUM-30', 1]] },
  { num: 22, daysAgo: 11, custIdx: 1, status: 'Cancelled', lines: [['VLR-BDY-200', 1]] },
  { num: 23, daysAgo: 9, custIdx: 2, status: 'Delivered', lines: [['VLR-CLN-100', 1], ['VLR-HYD-50', 1]] },
  { num: 24, daysAgo: 7, custIdx: 3, status: 'Delivered', lines: [['VLR-PEP-30', 2]] },
  { num: 25, daysAgo: 6, custIdx: 4, status: 'Shipped', lines: [['VLR-LUM-30', 1], ['VLR-SAF-50', 1]] },
  { num: 26, daysAgo: 5, custIdx: 5, status: 'Shipped', lines: [['VLR-OUD-50', 1]] },
  { num: 27, daysAgo: 4, custIdx: 6, status: 'Processing', lines: [['VLR-HYD-50', 2]] },
  { num: 28, daysAgo: 3, custIdx: 7, status: 'Processing', lines: [['VLR-LUM-50', 1], ['VLR-CLN-100', 1]] },
  { num: 29, daysAgo: 2, custIdx: 8, status: 'Pending', lines: [['VLR-PEP-30', 1], ['VLR-BDY-200', 1]] },
  { num: 30, daysAgo: 1, custIdx: 9, status: 'Pending', lines: [['VLR-OUD-50', 1], ['VLR-SAF-50', 1]] },
  { num: 31, daysAgo: 0, custIdx: 0, status: 'Pending', lines: [['VLR-LUM-30', 1]] },
  { num: 32, daysAgo: 0, custIdx: 2, status: 'Processing', lines: [['VLR-CLN-100', 1], ['VLR-HYD-50', 1]] },
];

async function seedDemo() {
  try {
    await connectDB();

    // 1. Products (never touches users; skips existing slugs)
    let createdProducts = 0;
    const skuLookup = new Map();

    for (const prodData of DEMO_PRODUCTS) {
      let product = await Product.findOne({ slug: prodData.slug });
      if (!product) {
        product = await Product.create(prodData);
        createdProducts += 1;
      }
      for (const variant of product.variants) {
        skuLookup.set(variant.sku, { product, variant });
      }
    }

    // 2. Customers (skips existing emails)
    let createdCustomers = 0;
    const customers = [];

    for (const custData of DEMO_CUSTOMERS) {
      let customer = await Customer.findOne({ email: custData.email });
      if (!customer) {
        customer = await Customer.create(custData);
        createdCustomers += 1;
      }
      customers.push(customer);
    }

    // 3. Orders (skips existing deterministic orderNumbers; uses real DB prices & batch references)
    let createdOrders = 0;

    for (const plan of DEMO_ORDER_PLAN) {
      const orderNumber = `VLR-DEMO-${String(plan.num).padStart(3, '0')}`;
      const existing = await Order.findOne({ orderNumber });
      if (existing) {
        continue;
      }

      const customer = customers[plan.custIdx];
      const items = [];
      let subtotal = 0;

      for (const [sku, quantity] of plan.lines) {
        const entry = skuLookup.get(sku);
        if (!entry) continue;

        const { product, variant } = entry;
        const unitPrice = variant.price;
        const lineTotal = unitPrice * quantity;
        subtotal += lineTotal;

        // Reference the latest-expiry batch for demo order allocation history
        const sortedBatches = [...variant.batches].sort(
          (a, b) => new Date(b.expiryDate).getTime() - new Date(a.expiryDate).getTime()
        );
        const batch = sortedBatches[0];

        items.push({
          product: product._id,
          productName: product.name,
          category: product.category,
          variantId: variant._id,
          sku: variant.sku,
          sizeMl: variant.sizeMl,
          quantity,
          unitPrice,
          lineTotal,
          batchAllocations: batch
            ? [
                {
                  batchId: batch._id,
                  batchCode: batch.batchCode,
                  quantity,
                  expiryDate: batch.expiryDate,
                },
              ]
            : [],
        });
      }

      const createdAt = daysAgo(plan.daysAgo, 10 + (plan.num % 9), (plan.num * 7) % 60);

      await Order.create({
        orderNumber,
        customer: customer._id,
        customerSkinType: customer.skinType,
        items,
        currency: 'INR',
        subtotal,
        discount: 0,
        shippingFee: 0,
        total: subtotal,
        status: plan.status,
        paymentStatus: plan.status === 'Cancelled' ? 'Refunded' : 'Paid',
        shippingAddress: {
          line1: `${10 + plan.num} Botanical Lane`,
          city: customer.city,
          state: customer.state,
          pincode: '400001',
        },
        createdAt,
        updatedAt: createdAt,
      });

      createdOrders += 1;
    }

    // 4. Recompute exact totalOrders & totalSpent for demo customers from non-cancelled orders
    const demoCustomerIds = customers.map((c) => c._id);
    const statsAgg = await Order.aggregate([
      {
        $match: {
          customer: { $in: demoCustomerIds },
          status: { $ne: 'Cancelled' },
        },
      },
      {
        $group: {
          _id: '$customer',
          totalOrders: { $sum: 1 },
          totalSpent: { $sum: '$total' },
        },
      },
    ]);
    const statsMap = new Map(statsAgg.map((row) => [row._id.toString(), row]));

    for (const customer of customers) {
      const stat = statsMap.get(customer._id.toString()) || { totalOrders: 0, totalSpent: 0 };
      await Customer.updateOne(
        { _id: customer._id },
        {
          $set: {
            totalOrders: stat.totalOrders,
            totalSpent: stat.totalSpent,
          },
        }
      );
    }

    console.log(
      `Demo seed complete. Created -> products: ${createdProducts}, customers: ${createdCustomers}, orders: ${createdOrders}. Users untouched.`
    );
  } catch (error) {
    console.error('Failed to seed demo data:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedDemo();
