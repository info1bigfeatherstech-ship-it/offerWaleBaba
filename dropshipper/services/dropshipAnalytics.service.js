'use strict';

/**
 * Admin dropship partner analytics — orders & sales per dropshipper.
 * Read-only aggregations over storefront=dropship orders.
 */

const mongoose = require('mongoose');
const Order = require('../../models/Order');
const Dropshipper = require('../models/Dropshipper');
const { DROPSHIP_STOREFRONT } = require('./dropshipOrder.service');

const GMV_EXCLUDED_ORDER_STATUSES = ['cancelled', 'payment_failed'];

function roundMoney(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function parseDateBound(value, endOfDay) {
  if (value == null || String(value).trim() === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  if (endOfDay) {
    d.setHours(23, 59, 59, 999);
  } else {
    d.setHours(0, 0, 0, 0);
  }
  return d;
}

/**
 * @param {{ from?: string, to?: string, q?: string, limit?: number }} [opts]
 */
async function getDropshipPartnerAnalytics(opts = {}) {
  const from = parseDateBound(opts.from, false);
  const to = parseDateBound(opts.to, true);
  const q = String(opts.q || '').trim();
  const limit = Math.min(500, Math.max(1, Number(opts.limit) || 200));

  const match = { storefront: DROPSHIP_STOREFRONT };
  if (from || to) {
    match.createdAt = {};
    if (from) match.createdAt.$gte = from;
    if (to) match.createdAt.$lte = to;
  }

  let partnerIdFilter = null;
  if (q) {
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const digits = q.replace(/\D/g, '');
    const partnerQuery = {
      $or: [
        { fullName: { $regex: safe, $options: 'i' } },
        { businessName: { $regex: safe, $options: 'i' } },
        { email: { $regex: safe, $options: 'i' } }
      ]
    };
    if (digits.length >= 4) {
      const digitsSafe = digits.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      partnerQuery.$or.push(
        { phone: { $regex: digitsSafe, $options: 'i' } },
        { whatsappNumber: { $regex: digitsSafe, $options: 'i' } }
      );
    }
    const matched = await Dropshipper.find(partnerQuery, '_id').limit(100).lean();
    partnerIdFilter = matched.map((p) => p._id);
    if (!partnerIdFilter.length) {
      return {
        dateRange: {
          from: from ? from.toISOString() : null,
          to: to ? to.toISOString() : null
        },
        summary: {
          partnerCount: 0,
          totalOrders: 0,
          pendingOrders: 0,
          deliveredOrders: 0,
          cancelledOrders: 0,
          totalSalesInr: 0
        },
        partners: []
      };
    }
    match['dropshipMeta.dropshipperId'] = { $in: partnerIdFilter };
  }

  const rows = await Order.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$dropshipMeta.dropshipperId',
        totalOrders: { $sum: 1 },
        pendingOrders: {
          $sum: { $cond: [{ $eq: ['$orderStatus', 'pending'] }, 1, 0] }
        },
        deliveredOrders: {
          $sum: { $cond: [{ $eq: ['$orderStatus', 'delivered'] }, 1, 0] }
        },
        cancelledOrders: {
          $sum: {
            $cond: [{ $in: ['$orderStatus', GMV_EXCLUDED_ORDER_STATUSES] }, 1, 0]
          }
        },
        totalSalesInr: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $ne: ['$paymentStatus', 'failed'] },
                  { $not: { $in: ['$orderStatus', GMV_EXCLUDED_ORDER_STATUSES] } }
                ]
              },
              '$totalAmount',
              0
            ]
          }
        },
        lastOrderAt: { $max: '$createdAt' }
      }
    },
    { $sort: { totalSalesInr: -1, totalOrders: -1 } },
    { $limit: limit }
  ]);

  const ids = rows
    .map((r) => r._id)
    .filter((id) => id && mongoose.Types.ObjectId.isValid(String(id)));

  const partnersById = new Map();
  if (ids.length) {
    const partners = await Dropshipper.find(
      { _id: { $in: ids } },
      'fullName businessName email phone status'
    ).lean();
    for (const p of partners) {
      partnersById.set(String(p._id), p);
    }
  }

  const partners = rows.map((r) => {
    const id = r._id ? String(r._id) : null;
    const p = id ? partnersById.get(id) : null;
    const businessName = String(p?.businessName || '').trim();
    const fullName = String(p?.fullName || '').trim();
    return {
      dropshipperId: id,
      businessName: businessName || null,
      fullName: fullName || null,
      displayName: businessName || fullName || (id ? `Partner ${id.slice(-6)}` : 'Unknown'),
      email: p?.email || null,
      phone: p?.phone || null,
      status: p?.status || null,
      totalOrders: Number(r.totalOrders) || 0,
      pendingOrders: Number(r.pendingOrders) || 0,
      deliveredOrders: Number(r.deliveredOrders) || 0,
      cancelledOrders: Number(r.cancelledOrders) || 0,
      totalSalesInr: roundMoney(r.totalSalesInr),
      lastOrderAt: r.lastOrderAt || null
    };
  });

  const summary = partners.reduce(
    (acc, row) => {
      acc.partnerCount += 1;
      acc.totalOrders += row.totalOrders;
      acc.pendingOrders += row.pendingOrders;
      acc.deliveredOrders += row.deliveredOrders;
      acc.cancelledOrders += row.cancelledOrders;
      acc.totalSalesInr = roundMoney(acc.totalSalesInr + row.totalSalesInr);
      return acc;
    },
    {
      partnerCount: 0,
      totalOrders: 0,
      pendingOrders: 0,
      deliveredOrders: 0,
      cancelledOrders: 0,
      totalSalesInr: 0
    }
  );

  return {
    dateRange: {
      from: from ? from.toISOString() : null,
      to: to ? to.toISOString() : null
    },
    summary,
    partners
  };
}

module.exports = {
  getDropshipPartnerAnalytics
};
