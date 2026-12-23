import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { calculateTotal, getOrderMetrics, nextOrderId, ordersToCsv } from '../src/pos.js'

test('new order IDs increment the highest existing order number', () => {
  assert.equal(nextOrderId([]), 'ORD-1001')
  assert.equal(nextOrderId([{ orderId: 'ORD-1004' }, { orderId: 'other' }]), 'ORD-1005')
})

test('order totals and dashboard metrics aggregate MMK and units correctly', () => {
  const orders = [
    { category: 'Bag', paymentType: 'Prepaid', paymentStatus: 'Paid', deliveryStatus: 'Delivered', qty: 2, unitPrice: 12000, totalAmount: calculateTotal(2, 12000) },
    { category: 'Cosmetics', paymentType: 'COD', paymentStatus: 'Unpaid', deliveryStatus: 'Shipped', qty: 1, unitPrice: 8000, totalAmount: calculateTotal(1, 8000) },
  ]
  const metrics = getOrderMetrics(orders)
  assert.equal(metrics.revenue, 32000)
  assert.equal(metrics.units, 3)
  assert.equal(metrics.collected, 24000)
  assert.equal(metrics.pendingCod, 8000)
  assert.equal(metrics.pendingDelivery, 1)
  assert.deepEqual(metrics.revenueByCategory.map(({ revenue }) => revenue), [24000, 8000])
})

test('CSV export includes the UTF-8 BOM, all order fields, and escaped cells', () => {
  const csv = ordersToCsv([{ orderId: 'ORD-1001', customerName: 'May, "Mimi"' }])
  assert.ok(csv.startsWith('\uFEFF'))
  assert.match(csv, /Order ID,Order Date,Customer Name/)
  assert.match(csv, /"May, ""Mimi"""/)
  assert.equal(csv.split('\r\n')[0].split(',').length, 14)
})

test('Supabase schema protects each owner’s rows with RLS and starts without seeded orders', () => {
  const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8')
  assert.match(schema, /enable row level security/i)
  assert.match(schema, /auth\.uid\(\).*user_id/i)
  assert.match(schema, /total_amount_mmk numeric generated always/i)
  assert.doesNotMatch(schema, /insert\s+into\s+(public\.)?boutique_orders/i)
})
