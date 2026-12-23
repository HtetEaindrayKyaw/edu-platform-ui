export const ORDER_FIELDS = [
  ['orderId', 'Order ID'],
  ['orderDate', 'Order Date'],
  ['customerName', 'Customer Name'],
  ['phone', 'Phone'],
  ['address', 'Township / Address'],
  ['itemName', 'Item Name'],
  ['category', 'Category'],
  ['qty', 'Qty'],
  ['unitPrice', 'Unit Price (MMK)'],
  ['totalAmount', 'Total Amount (MMK)'],
  ['paymentType', 'Payment Type'],
  ['paymentStatus', 'Payment Status'],
  ['deliveryStatus', 'Delivery Status'],
  ['notes', 'Notes'],
]

export function nextOrderId(orders) {
  const highestId = orders.reduce((highest, order) => {
    const match = /^ORD-(\d+)$/i.exec(order.orderId || '')
    return match ? Math.max(highest, Number(match[1])) : highest
  }, 1000)
  return `ORD-${highestId + 1}`
}

export function calculateTotal(qty, unitPrice) {
  return (Number(qty) || 0) * (Number(unitPrice) || 0)
}

export function getOrderMetrics(orders) {
  const sum = (items) => items.reduce((total, order) => total + Number(order.totalAmount || 0), 0)
  const revenueByCategory = ['Bag', 'Cosmetics'].map((category) => ({
    category,
    revenue: sum(orders.filter((order) => order.category === category)),
  }))
  const revenueByPayment = ['Prepaid', 'COD'].map((paymentType) => ({
    paymentType,
    revenue: sum(orders.filter((order) => order.paymentType === paymentType)),
  }))

  return {
    revenue: sum(orders),
    units: orders.reduce((total, order) => total + Number(order.qty || 0), 0),
    orderCount: orders.length,
    collected: sum(orders.filter((order) => order.paymentStatus === 'Paid')),
    pendingCod: sum(orders.filter((order) => order.paymentType === 'COD' && order.paymentStatus === 'Unpaid')),
    pendingDelivery: orders.filter((order) => ['Pending', 'Shipped'].includes(order.deliveryStatus)).length,
    revenueByCategory,
    revenueByPayment,
  }
}

function csvCell(value) {
  const text = String(value ?? '')
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function ordersToCsv(orders) {
  const header = ORDER_FIELDS.map(([, label]) => csvCell(label)).join(',')
  const rows = orders.map((order) => ORDER_FIELDS.map(([key]) => csvCell(order[key])).join(','))
  return `\uFEFF${[header, ...rows].join('\r\n')}`
}

export function formatMmk(value) {
  return `${Number(value || 0).toLocaleString('en-US')} MMK`
}
