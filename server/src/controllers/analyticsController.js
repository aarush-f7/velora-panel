import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { SKIN_TYPES } from '../models/Customer.js';
import { ApiError } from '../utils/errors.js';
import {
  IST_TIMEZONE,
  buildCsv,
  canViewRevenue,
  formatIstDate,
  getIstDayRange,
  parseDaysQuery,
} from '../utils/analytics.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const EXPORT_TYPES = ['orders', 'products', 'sales-trend', 'low-stock'];

async function computeExpiryData(now = new Date()) {
  // Exclude soft-deleted products from expiry alerts
  const products = await Product.find({ isDeleted: { $ne: true } }).select(
    'name category variants isActive'
  );

  const buckets = {
    expired: 0,
    within30Days: 0,
    within60Days: 0,
    within90Days: 0,
    later: 0,
  };

  const items = [];

  for (const product of products) {
    for (const variant of product.variants || []) {
      for (const batch of variant.batches || []) {
        if (!batch.quantity || batch.quantity <= 0) continue;

        const expiryDate = new Date(batch.expiryDate);
        const daysToExpiry = Math.ceil((expiryDate.getTime() - now.getTime()) / DAY_MS);

        let bucket;
        if (expiryDate <= now) {
          bucket = 'expired';
        } else if (daysToExpiry <= 30) {
          bucket = 'within30Days';
        } else if (daysToExpiry <= 60) {
          bucket = 'within60Days';
        } else if (daysToExpiry <= 90) {
          bucket = 'within90Days';
        } else {
          bucket = 'later';
        }

        buckets[bucket] += 1;

        items.push({
          productId: product._id,
          productName: product.name,
          category: product.category,
          variantId: variant._id,
          sku: variant.sku,
          sizeMl: variant.sizeMl,
          batchId: batch._id,
          batchCode: batch.batchCode,
          quantity: batch.quantity,
          expiryDate,
          daysToExpiry,
          bucket,
        });
      }
    }
  }

  items.sort((a, b) => a.expiryDate.getTime() - b.expiryDate.getTime());

  return { buckets, items };
}

async function computeLowStockData(now = new Date()) {
  // Exclude soft-deleted and inactive products from stock alerts
  const products = await Product.find({
    isDeleted: { $ne: true },
    isActive: true,
  }).select('name category variants');

  const items = [];

  for (const product of products) {
    for (const variant of product.variants || []) {
      const availableStock = (variant.batches || []).reduce((sum, batch) => {
        if (batch.expiryDate && new Date(batch.expiryDate) > now && batch.quantity > 0) {
          return sum + batch.quantity;
        }
        return sum;
      }, 0);

      if (availableStock <= variant.reorderLevel) {
        items.push({
          productId: product._id,
          productName: product.name,
          category: product.category,
          variantId: variant._id,
          sku: variant.sku,
          sizeMl: variant.sizeMl,
          availableStock,
          reorderLevel: variant.reorderLevel,
          severity: availableStock === 0 ? 'outOfStock' : 'lowStock',
        });
      }
    }
  }

  items.sort((a, b) => a.availableStock - b.availableStock);

  return {
    count: items.length,
    outOfStockCount: items.filter((item) => item.severity === 'outOfStock').length,
    lowStockCount: items.filter((item) => item.severity === 'lowStock').length,
    items,
  };
}

async function computeSalesTrendData(days, includeRevenue) {
  const { startDate, endDate, dateKeys } = getIstDayRange(days);

  const grouped = await Order.aggregate([
    {
      $match: {
        status: { $ne: 'Cancelled' },
        createdAt: { $gte: startDate, $lt: endDate },
      },
    },
    {
      $group: {
        _id: {
          $dateToString: {
            format: '%Y-%m-%d',
            date: '$createdAt',
            timezone: IST_TIMEZONE,
          },
        },
        orders: { $sum: 1 },
        revenue: { $sum: '$total' },
      },
    },
  ]);

  const byDate = new Map(grouped.map((row) => [row._id, row]));

  let totalOrders = 0;
  let totalRevenue = 0;

  const series = dateKeys.map((date) => {
    const row = byDate.get(date);
    const orders = row?.orders || 0;
    const revenue = row?.revenue || 0;

    totalOrders += orders;
    totalRevenue += revenue;

    return includeRevenue ? { date, orders, revenue } : { date, orders };
  });

  const totals = includeRevenue
    ? {
        orders: totalOrders,
        revenue: totalRevenue,
        averageOrderValue: totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0,
      }
    : {
        orders: totalOrders,
      };

  return { days, timezone: IST_TIMEZONE, series, totals };
}

export async function getSalesTrend(req, res, next) {
  try {
    const days = parseDaysQuery(req.query.days, 30);
    const includeRevenue = canViewRevenue(req.user);
    const data = await computeSalesTrendData(days, includeRevenue);
    return res.status(200).json(data);
  } catch (error) {
    return next(error);
  }
}

export async function getCategoryShare(req, res, next) {
  try {
    const days = parseDaysQuery(req.query.days, 30);
    const includeRevenue = canViewRevenue(req.user);
    const { startDate, endDate } = getIstDayRange(days);

    // Uses Order.items snapshots so historical sales of soft-deleted products remain included
    const grouped = await Order.aggregate([
      {
        $match: {
          status: { $ne: 'Cancelled' },
          createdAt: { $gte: startDate, $lt: endDate },
        },
      },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.category',
          units: { $sum: '$items.quantity' },
          revenue: { $sum: '$items.lineTotal' },
          orderIds: { $addToSet: '$_id' },
        },
      },
      {
        $project: {
          _id: 0,
          category: '$_id',
          units: 1,
          revenue: 1,
          orders: { $size: '$orderIds' },
        },
      },
      {
        $sort: includeRevenue ? { revenue: -1, units: -1 } : { units: -1 },
      },
    ]);

    const denominator = grouped.reduce(
      (sum, row) => sum + (includeRevenue ? row.revenue : row.units),
      0
    );

    const categories = grouped.map((row) => {
      const shareBasis = includeRevenue ? row.revenue : row.units;
      const sharePct =
        denominator > 0 ? Math.round((shareBasis / denominator) * 10000) / 100 : 0;

      return includeRevenue
        ? {
            category: row.category,
            units: row.units,
            orders: row.orders,
            revenue: row.revenue,
            sharePct,
          }
        : {
            category: row.category,
            units: row.units,
            orders: row.orders,
            sharePct,
          };
    });

    return res.status(200).json({ days, categories });
  } catch (error) {
    return next(error);
  }
}

export async function getTopProducts(req, res, next) {
  try {
    const days = parseDaysQuery(req.query.days, 30);
    const includeRevenue = canViewRevenue(req.user);

    let limit = 10;
    if (req.query.limit !== undefined && req.query.limit !== '') {
      if (
        typeof req.query.limit !== 'string' ||
        !/^\d+$/.test(req.query.limit) ||
        Number(req.query.limit) < 1
      ) {
        throw new ApiError(400, 'limit must be a positive integer');
      }
      limit = Math.min(Number(req.query.limit), 50);
    }

    const { startDate, endDate } = getIstDayRange(days);

    // Keeps historical sales of soft-deleted products via Order.items snapshot fields
    const grouped = await Order.aggregate([
      {
        $match: {
          status: { $ne: 'Cancelled' },
          createdAt: { $gte: startDate, $lt: endDate },
        },
      },
      { $unwind: '$items' },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$items.product',
          productName: { $first: '$items.productName' },
          category: { $first: '$items.category' },
          units: { $sum: '$items.quantity' },
          revenue: { $sum: '$items.lineTotal' },
          orderIds: { $addToSet: '$_id' },
        },
      },
      {
        $project: {
          _id: 0,
          productId: '$_id',
          productName: 1,
          category: 1,
          units: 1,
          revenue: 1,
          orders: { $size: '$orderIds' },
        },
      },
      {
        $sort: includeRevenue ? { revenue: -1, units: -1 } : { units: -1, orders: -1 },
      },
      { $limit: limit },
    ]);

    const products = grouped.map((row) =>
      includeRevenue
        ? {
            productId: row.productId,
            productName: row.productName,
            category: row.category,
            units: row.units,
            orders: row.orders,
            revenue: row.revenue,
          }
        : {
            productId: row.productId,
            productName: row.productName,
            category: row.category,
            units: row.units,
            orders: row.orders,
          }
    );

    return res.status(200).json({ days, products });
  } catch (error) {
    return next(error);
  }
}

export async function getOrdersBySkinType(req, res, next) {
  try {
    const days = parseDaysQuery(req.query.days, 30);
    const includeRevenue = canViewRevenue(req.user);
    const { startDate, endDate } = getIstDayRange(days);

    const grouped = await Order.aggregate([
      {
        $match: {
          status: { $ne: 'Cancelled' },
          createdAt: { $gte: startDate, $lt: endDate },
        },
      },
      {
        $group: {
          _id: '$customerSkinType',
          orders: { $sum: 1 },
          revenue: { $sum: '$total' },
        },
      },
    ]);

    const bySkin = new Map(grouped.map((row) => [row._id, row]));
    const totalOrders = grouped.reduce((sum, row) => sum + row.orders, 0);
    const totalRevenue = grouped.reduce((sum, row) => sum + row.revenue, 0);

    const skinTypes = SKIN_TYPES.map((skinType) => {
      const row = bySkin.get(skinType);
      const orders = row?.orders || 0;
      const revenue = row?.revenue || 0;
      const denom = includeRevenue ? totalRevenue : totalOrders;
      const basis = includeRevenue ? revenue : orders;
      const sharePct = denom > 0 ? Math.round((basis / denom) * 10000) / 100 : 0;

      return includeRevenue
        ? { skinType, orders, revenue, sharePct }
        : { skinType, orders, sharePct };
    });

    return res.status(200).json({ days, skinTypes });
  } catch (error) {
    return next(error);
  }
}

export async function getExpiryTimeline(req, res, next) {
  try {
    const data = await computeExpiryData();
    return res.status(200).json(data);
  } catch (error) {
    return next(error);
  }
}

export async function getLowStock(req, res, next) {
  try {
    const data = await computeLowStockData();
    return res.status(200).json(data);
  } catch (error) {
    return next(error);
  }
}

export async function getActionCenter(req, res, next) {
  try {
    const days = parseDaysQuery(req.query.days, 30);
    const includeRevenue = canViewRevenue(req.user);
    const { startDate, endDate } = getIstDayRange(days);

    const [
      pendingOrdersCount,
      processingOrdersCount,
      cancelledOrdersCount,
      salesAgg,
      expiryData,
      lowStockData,
    ] = await Promise.all([
      Order.countDocuments({ status: 'Pending' }),
      Order.countDocuments({ status: 'Processing' }),
      Order.countDocuments({
        status: 'Cancelled',
        createdAt: { $gte: startDate, $lt: endDate },
      }),
      Order.aggregate([
        {
          $match: {
            status: { $ne: 'Cancelled' },
            createdAt: { $gte: startDate, $lt: endDate },
          },
        },
        {
          $group: {
            _id: null,
            orders: { $sum: 1 },
            revenue: { $sum: '$total' },
          },
        },
      ]),
      computeExpiryData(),
      computeLowStockData(),
    ]);

    const activeStats = salesAgg[0] || { orders: 0, revenue: 0 };

    const periodSummary = includeRevenue
      ? {
          days,
          orders: activeStats.orders,
          revenue: activeStats.revenue,
          cancelledOrders: cancelledOrdersCount,
        }
      : {
          days,
          orders: activeStats.orders,
          cancelledOrders: cancelledOrdersCount,
        };

    const alerts = [];
    if (expiryData.buckets.expired > 0) {
      alerts.push({
        type: 'expired_batches',
        severity: 'high',
        count: expiryData.buckets.expired,
        message: `${expiryData.buckets.expired} active batch(es) have expired`,
      });
    }
    if (lowStockData.outOfStockCount > 0) {
      alerts.push({
        type: 'out_of_stock',
        severity: 'high',
        count: lowStockData.outOfStockCount,
        message: `${lowStockData.outOfStockCount} variant(s) are out of stock`,
      });
    }
    if (expiryData.buckets.within30Days > 0) {
      alerts.push({
        type: 'expiring_soon',
        severity: 'medium',
        count: expiryData.buckets.within30Days,
        message: `${expiryData.buckets.within30Days} batch(es) expire within 30 days`,
      });
    }
    if (lowStockData.lowStockCount > 0) {
      alerts.push({
        type: 'low_stock',
        severity: 'medium',
        count: lowStockData.lowStockCount,
        message: `${lowStockData.lowStockCount} variant(s) are at or below reorder level`,
      });
    }
    if (pendingOrdersCount > 0) {
      alerts.push({
        type: 'pending_orders',
        severity: 'info',
        count: pendingOrdersCount,
        message: `${pendingOrdersCount} order(s) are awaiting processing`,
      });
    }

    return res.status(200).json({
      pendingOrdersCount,
      processingOrdersCount,
      outOfStockVariantsCount: lowStockData.outOfStockCount,
      lowStockVariantsCount: lowStockData.lowStockCount,
      expiredBatchesCount: expiryData.buckets.expired,
      expiringWithin30DaysCount: expiryData.buckets.within30Days,
      periodSummary,
      alerts,
    });
  } catch (error) {
    return next(error);
  }
}

export async function exportAnalyticsCsv(req, res, next) {
  try {
    const type = req.query.type;
    if (typeof type !== 'string' || !EXPORT_TYPES.includes(type)) {
      throw new ApiError(400, `type must be one of: ${EXPORT_TYPES.join(', ')}`);
    }

    const days = parseDaysQuery(req.query.days, 30);
    const { startDate, endDate, todayStr } = getIstDayRange(days);

    let csvContent;

    if (type === 'sales-trend') {
      const data = await computeSalesTrendData(days, true);
      csvContent = buildCsv(
        ['dateIST', 'orders', 'revenuePaise'],
        data.series.map((row) => [row.date, row.orders, row.revenue])
      );
    } else if (type === 'low-stock') {
      const data = await computeLowStockData();
      csvContent = buildCsv(
        ['sku', 'productName', 'category', 'sizeMl', 'availableStock', 'reorderLevel', 'severity'],
        data.items.map((item) => [
          item.sku,
          item.productName,
          item.category,
          item.sizeMl,
          item.availableStock,
          item.reorderLevel,
          item.severity,
        ])
      );
    } else if (type === 'products') {
      const now = new Date();
      const products = await Product.find({ isDeleted: { $ne: true } }).sort({ name: 1 });
      const rows = [];
      for (const product of products) {
        for (const variant of product.variants || []) {
          const nonExpiredStock = (variant.batches || []).reduce((sum, batch) => {
            if (batch.expiryDate && new Date(batch.expiryDate) > now && batch.quantity > 0) {
              return sum + batch.quantity;
            }
            return sum;
          }, 0);
          rows.push([
            variant.sku,
            product.name,
            product.category,
            variant.sizeMl,
            variant.price,
            nonExpiredStock,
            variant.reorderLevel,
            product.isActive,
          ]);
        }
      }
      csvContent = buildCsv(
        ['sku', 'productName', 'category', 'sizeMl', 'pricePaise', 'nonExpiredStock', 'reorderLevel', 'isActive'],
        rows
      );
    } else {
      const orders = await Order.find({
        createdAt: { $gte: startDate, $lt: endDate },
      })
        .populate('customer', 'name')
        .sort({ createdAt: -1 });
      csvContent = buildCsv(
        [
          'orderNumber',
          'dateIST',
          'customerName',
          'customerSkinType',
          'status',
          'paymentStatus',
          'itemCount',
          'subtotalPaise',
          'discountPaise',
          'shippingFeePaise',
          'totalPaise',
        ],
        orders.map((order) => [
          order.orderNumber,
          formatIstDate(order.createdAt),
          order.customer?.name || 'Deleted Customer',
          order.customerSkinType,
          order.status,
          order.paymentStatus,
          order.items.reduce((sum, item) => sum + item.quantity, 0),
          order.subtotal,
          order.discount,
          order.shippingFee,
          order.total,
        ])
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="velora-${type}-${todayStr}.csv"`);
    return res.status(200).send(csvContent);
  } catch (error) {
    return next(error);
  }
}
