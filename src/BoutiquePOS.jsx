import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowDownToLine, ArrowUpRight, Boxes, ChartNoAxesColumn, Check, ChevronDown, CircleDollarSign,
  ClipboardList, CreditCard, Ellipsis, LayoutDashboard, LogOut, Menu, Plus, Search, ShoppingBag,
  Sparkles, Trash2, Truck, X,
} from 'lucide-react'
import {
  calculateTotal, formatMmk, getOrderMetrics, nextOrderId, ordersToCsv, ORDER_FIELDS,
} from './pos'
import {
  createOrder, deleteAllOrders, deleteOrder as deleteOrderFromDatabase, getSession, importOrders,
  listOrders, login, logout, signUp, updateOrder as updateOrderInDatabase,
} from './posApi'
import './BoutiquePOS.css'

const LEGACY_STORAGE_KEY = 'muse-boutique-orders-v1'
const NAV_ITEMS = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Orders', icon: ClipboardList },
  { label: 'Summary', icon: ChartNoAxesColumn },
]

function localDate() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function readLegacyOrders() {
  try {
    const saved = window.localStorage.getItem(LEGACY_STORAGE_KEY)
    if (!saved) return { orders: [], error: '' }
    const parsed = JSON.parse(saved)
    if (!Array.isArray(parsed)) throw new Error('The saved browser data is not an order list.')
    if (!parsed.every((order) => order && typeof order === 'object' && !Array.isArray(order))) {
      throw new Error('Some saved browser entries are not order records.')
    }
    return {
      orders: parsed.filter((order) => !('id' in order)),
      error: '',
    }
  } catch (error) {
    return { orders: [], error: `Legacy browser orders could not be read: ${error.message}` }
  }
}

function EmptyState({ children }) {
  return <div className="pos-empty"><span><ShoppingBag size={21} /></span><p>{children}</p></div>
}

function StatusBadge({ value }) {
  const style = value.toLowerCase().replace(/\s+/g, '-')
  return <span className={`pos-badge badge-${style}`}>{value}</span>
}

function SelectField({ label, value, options, onChange, compact = false }) {
  return (
    <label className={compact ? 'pos-select pos-select-compact' : 'pos-field'}>
      {!compact && <span>{label}</span>}
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
      {compact && <ChevronDown size={12} aria-hidden="true" />}
    </label>
  )
}

function MetricCard({ label, value, icon: Icon, tone, helper }) {
  return (
    <article className="pos-metric">
      <div className="pos-metric-top">
        <span>{label}</span><span className={`pos-metric-icon ${tone}`}><Icon size={18} /></span>
      </div>
      <strong>{value}</strong>
      <small>{helper}</small>
    </article>
  )
}

function RevenueBars({ entries }) {
  const max = Math.max(...entries.map((entry) => entry.revenue), 1)
  return (
    <div className="pos-bar-chart" role="img" aria-label="Revenue by category">
      {entries.map(({ category, revenue }) => (
        <div className="pos-bar-item" key={category}>
          <div className="pos-bar-value">{formatMmk(revenue)}</div>
          <div className="pos-bar-track"><div className={`pos-bar-fill ${category.toLowerCase()}`} style={{ height: `${revenue ? Math.max(8, revenue / max * 100) : 0}%` }} /></div>
          <span>{category}</span>
        </div>
      ))}
    </div>
  )
}

function PaymentDonut({ entries }) {
  const total = entries.reduce((sum, entry) => sum + entry.revenue, 0)
  const prepaid = entries.find((entry) => entry.paymentType === 'Prepaid')?.revenue || 0
  const prepaidShare = total ? prepaid / total * 100 : 0
  return (
    <div className="pos-donut-layout">
      <div className="pos-donut-wrap">
        <div className="pos-donut" role="img" aria-label={`Revenue share: ${prepaidShare.toFixed(0)}% Prepaid, ${(100 - prepaidShare).toFixed(0)}% COD`} style={{ background: total ? `conic-gradient(#8e6c88 0 ${prepaidShare}%, #e8dfeb ${prepaidShare}% 100%)` : '#eeeaf0' }}>
          <div><strong>{total ? `${Math.round(prepaidShare)}%` : '—'}</strong><span>Prepaid</span></div>
        </div>
      </div>
      <div className="pos-legend">
        {entries.map(({ paymentType, revenue }, index) => (
          <div key={paymentType}>
            <span className={`pos-legend-dot dot-${index}`} />
            <span>{paymentType}</span>
            <strong>{formatMmk(revenue)}</strong>
            <small>{total ? `${Math.round(revenue / total * 100)}%` : '0%'}</small>
          </div>
        ))}
      </div>
    </div>
  )
}

function OrderForm({ orders, initialOrder, onSave, onCancel }) {
  const [form, setForm] = useState(() => initialOrder || {
    orderId: nextOrderId(orders),
    orderDate: localDate(),
    customerName: '',
    phone: '',
    address: '',
    itemName: '',
    category: 'Bag',
    qty: 1,
    unitPrice: '',
    paymentType: 'Prepaid',
    paymentStatus: 'Unpaid',
    deliveryStatus: 'Pending',
    notes: '',
  })
  const [formError, setFormError] = useState('')
  const total = calculateTotal(form.qty, form.unitPrice)
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))

  function submit(event) {
    event.preventDefault()
    if (!form.orderId.trim() || !form.orderDate || !form.customerName.trim() || !form.itemName.trim()) {
      setFormError('Add an order ID, date, customer name, and item name to continue.')
      return
    }
    if (!Number.isFinite(Number(form.qty)) || Number(form.qty) < 1 || !Number.isFinite(Number(form.unitPrice)) || Number(form.unitPrice) < 0) {
      setFormError('Quantity must be at least 1 and unit price cannot be negative.')
      return
    }
    onSave({ ...form, orderId: form.orderId.trim(), customerName: form.customerName.trim(), itemName: form.itemName.trim(), qty: Number(form.qty), unitPrice: Number(form.unitPrice), totalAmount: total })
  }

  return (
    <form className="pos-form-card" onSubmit={submit}>
      <div className="pos-form-heading">
        <div><span className="pos-eyebrow">{initialOrder ? 'UPDATE ORDER' : 'POINT OF SALE'}</span><h2>{initialOrder ? 'Edit order' : 'New order'}</h2><p>Enter customer and item details to create a sale.</p></div>
        <button type="button" className="pos-icon-button" aria-label="Close form" onClick={onCancel}><X size={18} /></button>
      </div>
      <div className="pos-form-grid">
        <label className="pos-field"><span>Order ID</span><input value={form.orderId} onChange={(event) => update('orderId', event.target.value)} required /></label>
        <label className="pos-field"><span>Order Date</span><input type="date" value={form.orderDate} onChange={(event) => update('orderDate', event.target.value)} required /></label>
        <label className="pos-field"><span>Customer Name</span><input value={form.customerName} onChange={(event) => update('customerName', event.target.value)} placeholder="Customer name" required /></label>
        <label className="pos-field"><span>Phone</span><input type="tel" value={form.phone} onChange={(event) => update('phone', event.target.value)} placeholder="09 000 000 000" /></label>
        <label className="pos-field"><span>Township / Address</span><input value={form.address} onChange={(event) => update('address', event.target.value)} placeholder="Township or delivery address" /></label>
        <label className="pos-field"><span>Item Name</span><input value={form.itemName} onChange={(event) => update('itemName', event.target.value)} placeholder="What did they order?" required /></label>
        <SelectField label="Category" value={form.category} options={['Bag', 'Cosmetics']} onChange={(value) => update('category', value)} />
        <label className="pos-field"><span>Qty</span><input type="number" min="1" step="1" value={form.qty} onChange={(event) => update('qty', event.target.value)} required /></label>
        <label className="pos-field"><span>Unit Price (MMK)</span><input type="number" min="0" step="1" value={form.unitPrice} onChange={(event) => update('unitPrice', event.target.value)} placeholder="0" required /></label>
        <label className="pos-field"><span>Total Amount (MMK)</span><input className="pos-total-input" value={formatMmk(total)} readOnly /></label>
        <SelectField label="Payment Type" value={form.paymentType} options={['Prepaid', 'COD']} onChange={(value) => update('paymentType', value)} />
        <SelectField label="Payment Status" value={form.paymentStatus} options={['Paid', 'Unpaid', 'Refunded']} onChange={(value) => update('paymentStatus', value)} />
        <SelectField label="Delivery Status" value={form.deliveryStatus} options={['Pending', 'Shipped', 'Delivered', 'Cancelled']} onChange={(value) => update('deliveryStatus', value)} />
        <label className="pos-field pos-notes-field"><span>Notes</span><textarea rows="2" value={form.notes} onChange={(event) => update('notes', event.target.value)} placeholder="Optional order notes" /></label>
      </div>
      <div className="pos-form-footer">
        <div className="pos-form-total"><span>Order total</span><strong>{formatMmk(total)}</strong></div>
        <div className="pos-form-actions">{formError && <p role="alert">{formError}</p>}<button type="button" className="pos-button pos-button-light" onClick={onCancel}>Cancel</button><button type="submit" className="pos-button pos-button-primary"><Check size={16} />{initialOrder ? 'Save changes' : 'Save order'}</button></div>
      </div>
    </form>
  )
}

function AccessScreen({ mode, authMode, error, email, password, busy, onEmail, onPassword, onSubmit, onAuthMode, onRetry }) {
  const isLoading = mode === 'checking' || mode === 'loading-orders'
  return (
    <main className="pos-access-screen">
      <section className="pos-access-card">
        <span className="pos-brand-mark"><ShoppingBag size={19} /></span>
        <div className="pos-access-brand">muse<span>.</span><small>ATELIER & GOODS</small></div>
        {isLoading ? <>
          <div className="pos-access-spinner" />
          <h1>{mode === 'checking' ? 'Connecting to your shop' : 'Loading your orders'}</h1>
          <p>Checking your secure database connection.</p>
        </> : mode === 'unavailable' ? <>
          <div className="pos-access-symbol">!</div>
          <h1>Database setup needed</h1>
          <p>{error || 'The POS database is not available yet.'}</p>
          <button type="button" className="pos-button pos-button-primary" onClick={onRetry}>Try connection again</button>
          <small className="pos-access-help">Add your Supabase project URL and public anon key to <code>.env.local</code>, then restart the app.</small>
        </> : <>
          <h1>{authMode === 'signUp' ? 'Create your shop account' : 'Welcome back'}</h1>
          <p>{authMode === 'signUp' ? 'Create an account to start managing your boutique.' : 'Sign in to manage your boutique orders.'}</p>
          <form className="pos-login-form" onSubmit={onSubmit}>
            <label className="pos-field"><span>Email</span><input type="email" autoComplete="email" value={email} onChange={(event) => onEmail(event.target.value)} required /></label>
            <label className="pos-field"><span>Password</span><input type="password" minLength="8" autoComplete={authMode === 'signUp' ? 'new-password' : 'current-password'} value={password} onChange={(event) => onPassword(event.target.value)} required /></label>
            {error && <p className="pos-login-error" role="alert">{error}</p>}
            <button type="submit" className="pos-button pos-button-primary" disabled={busy}>{busy ? 'Please wait…' : authMode === 'signUp' ? 'Create account' : 'Sign in securely'}</button>
          </form>
          <button type="button" className="pos-auth-switch" onClick={() => onAuthMode(authMode === 'signUp' ? 'signIn' : 'signUp')}>{authMode === 'signUp' ? 'Already have an account? Sign in' : 'New to Muse? Create an account'}</button>
          <small className="pos-access-help">Order data is stored securely in your Supabase database.</small>
        </>}
      </section>
    </main>
  )
}

function OrdersTable({ orders, onEdit, onDelete, onUpdate }) {
  return (
    <div className="pos-table-wrap">
      <table className="pos-table">
        <thead><tr>{ORDER_FIELDS.map(([, label]) => <th key={label}>{label}</th>)}<th>Actions</th></tr></thead>
        <tbody>
          {orders.map((order, index) => (
            <tr key={`${order.orderId}-${index}`}>
              <td><strong className="pos-order-id">{order.orderId}</strong></td>
              <td>{order.orderDate}</td>
              <td><strong>{order.customerName}</strong></td>
              <td>{order.phone || '—'}</td>
              <td>{order.address || '—'}</td>
              <td><span className="pos-item-name">{order.itemName}</span></td>
              <td><span className="pos-category"><span className={order.category === 'Bag' ? 'category-bag' : 'category-cosmetics'} />{order.category}</span></td>
              <td>{order.qty}</td>
              <td>{formatMmk(order.unitPrice)}</td>
              <td><strong>{formatMmk(order.totalAmount)}</strong></td>
              <td><SelectField compact label={`Payment type for ${order.orderId}`} value={order.paymentType} options={['Prepaid', 'COD']} onChange={(value) => onUpdate(index, 'paymentType', value)} /></td>
              <td><SelectField compact label={`Payment status for ${order.orderId}`} value={order.paymentStatus} options={['Paid', 'Unpaid', 'Refunded']} onChange={(value) => onUpdate(index, 'paymentStatus', value)} /></td>
              <td><SelectField compact label={`Delivery status for ${order.orderId}`} value={order.deliveryStatus} options={['Pending', 'Shipped', 'Delivered', 'Cancelled']} onChange={(value) => onUpdate(index, 'deliveryStatus', value)} /></td>
              <td className="pos-notes-cell" title={order.notes}>{order.notes || '—'}</td>
              <td><div className="pos-row-actions"><button type="button" aria-label={`Edit ${order.orderId}`} onClick={() => onEdit(index)}><Ellipsis size={17} /></button><button type="button" aria-label={`Delete ${order.orderId}`} onClick={() => onDelete(index)}><Trash2 size={15} /></button></div></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!orders.length && <EmptyState>No orders match these filters. Add your first order when you’re ready.</EmptyState>}
    </div>
  )
}

export default function BoutiquePOS() {
  const [orders, setOrders] = useState([])
  const [authState, setAuthState] = useState('checking')
  const [userId, setUserId] = useState('')
  const [apiError, setApiError] = useState('')
  const [cacheWarning, setCacheWarning] = useState('')
  const [legacyOrders, setLegacyOrders] = useState([])
  const [migrationDismissed, setMigrationDismissed] = useState(false)
  const [importBusy, setImportBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authMode, setAuthMode] = useState('signIn')
  const [page, setPage] = useState('Dashboard')
  const [showForm, setShowForm] = useState(false)
  const [editingIndex, setEditingIndex] = useState(null)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState({ paymentType: 'All', paymentStatus: 'All', deliveryStatus: 'All', category: 'All' })
  const [notice, setNotice] = useState('')
  const metrics = useMemo(() => getOrderMetrics(orders), [orders])
  const [currentDate] = useState(() => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(new Date()))
  const visibleOrders = useMemo(() => orders.filter((order) => {
    const searchText = `${order.orderId} ${order.customerName} ${order.phone} ${order.address} ${order.itemName} ${order.notes}`.toLowerCase()
    return searchText.includes(query.trim().toLowerCase())
      && (filters.paymentType === 'All' || order.paymentType === filters.paymentType)
      && (filters.paymentStatus === 'All' || order.paymentStatus === filters.paymentStatus)
      && (filters.deliveryStatus === 'All' || order.deliveryStatus === filters.deliveryStatus)
      && (filters.category === 'All' || order.category === filters.category)
  }), [orders, query, filters])

  const cacheOrders = useCallback((nextOrders, pendingLegacyOrders) => {
    try {
      if (userId) window.localStorage.setItem(`muse-boutique-orders-v2:${userId}`, JSON.stringify([...nextOrders, ...pendingLegacyOrders]))
      setCacheWarning('')
    } catch (error) {
      setCacheWarning(`Database is up to date, but the browser cache could not be saved: ${error.message}`)
    }
  }, [userId])

  useEffect(() => {
    let active = true
    getSession().then((session) => {
      if (!active) return
      setUserId(session.userId)
      setAuthState(session.authenticated ? 'loading-orders' : 'signed-out')
      setApiError('')
    }).catch((error) => {
      if (!active) return
      setApiError(error.message)
      setAuthState(error.code === 'UNAUTHENTICATED' ? 'signed-out' : 'unavailable')
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (authState !== 'loading-orders') return undefined
    let active = true
    listOrders().then((savedOrders) => {
      if (!active) return
      setOrders(savedOrders)
      const localCache = readLegacyOrders()
      const databaseOrdersById = new Map(savedOrders.map((order) => [order.orderId, order]))
      const pendingLegacyOrders = localCache.orders.filter((order) => {
        const existing = databaseOrdersById.get(order.orderId)
        return !existing || !ORDER_FIELDS.every(([field]) => String(order[field] ?? '') === String(existing[field] ?? ''))
      })
      setLegacyOrders(pendingLegacyOrders)
      if (localCache.error) setCacheWarning(localCache.error)
      else cacheOrders(savedOrders, pendingLegacyOrders)
      setApiError('')
      setAuthState('authenticated')
    }).catch((error) => {
      if (!active) return
      setApiError(error.message)
      setAuthState(error.code === 'UNAUTHENTICATED' ? 'signed-out' : 'unavailable')
    })
    return () => { active = false }
  }, [authState, cacheOrders])

  useEffect(() => {
    if (!notice) return undefined
    const timeout = window.setTimeout(() => setNotice(''), 2800)
    return () => window.clearTimeout(timeout)
  }, [notice])

  function reportApiError(error) {
    setApiError(error.message)
    if (error.code === 'UNAUTHENTICATED') {
      setOrders([])
      setUserId('')
      setAuthState('signed-out')
    }
  }

  async function submitAuth(event) {
    event.preventDefault()
    setAuthBusy(true)
    setApiError('')
    try {
      if (authMode === 'signUp') {
        const account = await signUp(email.trim(), password)
        if (account.emailConfirmationRequired) {
          setApiError('Check your email to confirm your account, then come back to sign in.')
          setAuthMode('signIn')
          setPassword('')
          return
        }
        setUserId(account.userId)
      } else {
        const session = await login(email.trim(), password)
        setUserId(session.userId)
      }
      setPassword('')
      setAuthState('loading-orders')
    } catch (error) {
      setApiError(error.message)
      if (error.code === 'SUPABASE_CONFIG_MISSING') setAuthState('unavailable')
    } finally {
      setAuthBusy(false)
    }
  }

  async function retryConnection() {
    setApiError('')
    setAuthState('checking')
    try {
      const session = await getSession()
      setUserId(session.userId)
      setAuthState(session.authenticated ? 'loading-orders' : 'signed-out')
    } catch (error) {
      setApiError(error.message)
      setAuthState(error.code === 'UNAUTHENTICATED' ? 'signed-out' : 'unavailable')
    }
  }

  async function signOut() {
    try {
      await logout()
      setOrders([])
      setUserId('')
      setAuthState('signed-out')
      setNotice('')
    } catch (error) {
      reportApiError(error)
    }
  }

  async function saveOrder(order) {
    try {
      const savedOrder = editingIndex === null
        ? await createOrder(order)
        : await updateOrderInDatabase(orders[editingIndex].id, order)
      const nextOrders = editingIndex === null
        ? [...orders, savedOrder]
        : orders.map((item, index) => index === editingIndex ? savedOrder : item)
      setOrders(nextOrders)
      cacheOrders(nextOrders, legacyOrders)
      setNotice(editingIndex === null ? 'Order saved to database' : 'Order updated')
      setShowForm(false)
      setEditingIndex(null)
    } catch (error) {
      reportApiError(error)
    }
  }

  async function importCachedOrders() {
    setImportBusy(true)
    setApiError('')
    let remaining = [...legacyOrders]
    try {
      while (remaining.length) {
        const batch = remaining.slice(0, 40)
        await importOrders(batch)
        remaining = remaining.slice(batch.length)
        const savedOrders = await listOrders()
        setOrders(savedOrders)
        setLegacyOrders(remaining)
        cacheOrders(savedOrders, remaining)
      }
      setMigrationDismissed(true)
      setNotice('Browser-saved orders imported to database')
    } catch (error) {
      setLegacyOrders(remaining)
      reportApiError(error)
    } finally {
      setImportBusy(false)
    }
  }

  function editOrder(index) {
    setEditingIndex(index)
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function deleteOrder(index) {
    const order = orders[index]
    if (!window.confirm(`Delete order ${order.orderId}? This cannot be undone.`)) return
    try {
      await deleteOrderFromDatabase(order.id)
      const nextOrders = orders.filter((_, currentIndex) => currentIndex !== index)
      setOrders(nextOrders)
      cacheOrders(nextOrders, legacyOrders)
      setNotice('Order deleted')
    } catch (error) {
      reportApiError(error)
    }
  }

  async function updateOrder(index, field, value) {
    const changedOrder = { ...orders[index], [field]: value }
    try {
      const savedOrder = await updateOrderInDatabase(changedOrder.id, changedOrder)
      const nextOrders = orders.map((order, currentIndex) => currentIndex === index ? savedOrder : order)
      setOrders(nextOrders)
      cacheOrders(nextOrders, legacyOrders)
    } catch (error) {
      reportApiError(error)
    }
  }

  function exportCsv() {
    const blob = new Blob([ordersToCsv(orders)], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `muse-orders-${localDate()}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function clearOrders() {
    if (!orders.length && !legacyOrders.length) return
    if (!window.confirm('Clear all orders? This cannot be undone.')) return
    try {
      await deleteAllOrders()
      setOrders([])
      setLegacyOrders([])
      cacheOrders([], [])
      setShowForm(false)
      setEditingIndex(null)
      setNotice('All orders cleared')
    } catch (error) {
      reportApiError(error)
    }
  }

  function openNewOrder() {
    setEditingIndex(null)
    setShowForm(true)
    setPage('Orders')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const summaryRows = ['Prepaid', 'COD'].map((paymentType) => {
    const selected = orders.filter((order) => order.paymentType === paymentType)
    return {
      name: paymentType,
      count: selected.length,
      revenue: selected.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0),
      collected: selected.filter((order) => order.paymentStatus === 'Paid').reduce((sum, order) => sum + Number(order.totalAmount || 0), 0),
      pending: selected.filter((order) => order.paymentStatus === 'Unpaid').reduce((sum, order) => sum + Number(order.totalAmount || 0), 0),
    }
  })
  const categoryRows = ['Bag', 'Cosmetics'].map((category) => {
    const selected = orders.filter((order) => order.category === category)
    return {
      name: category,
      count: selected.length,
      units: selected.reduce((sum, order) => sum + Number(order.qty || 0), 0),
      revenue: selected.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0),
    }
  })

  if (authState !== 'authenticated') {
    return <AccessScreen
      mode={authState}
      authMode={authMode}
      error={apiError}
      email={email}
      password={password}
      busy={authBusy}
      onEmail={setEmail}
      onPassword={setPassword}
      onSubmit={submitAuth}
      onAuthMode={setAuthMode}
      onRetry={retryConnection}
    />
  }

  return (
    <div className="boutique-app">
      <aside className="pos-sidebar">
        <a className="pos-brand" href="#" onClick={(event) => { event.preventDefault(); setPage('Dashboard') }}>
          <span className="pos-brand-mark"><ShoppingBag size={18} /></span><span>muse<span className="pos-brand-dot">.</span><small>ATELIER & GOODS</small></span>
        </a>
        <div className="pos-store-card"><span className="pos-store-avatar">M</span><div><strong>My boutique</strong><small>Myanmar · MMK</small></div><ChevronDown size={15} /></div>
        <span className="pos-nav-label">WORKSPACE</span>
        <nav className="pos-nav" aria-label="Main navigation">
          {NAV_ITEMS.map(({ label, icon: Icon }) => <button type="button" key={label} className={page === label ? 'active' : ''} aria-current={page === label ? 'page' : undefined} onClick={() => setPage(label)}><Icon size={18} /><span>{label}</span>{label === 'Orders' && orders.length > 0 && <small>{orders.length}</small>}</button>)}
        </nav>
        <div className="pos-sidebar-note"><Sparkles size={16} /><p>A thoughtful little space for your orders.</p><span>Simple selling, beautifully organized.</span></div>
        <div className="pos-sidebar-bottom"><span className="pos-profile-avatar">M</span><div><strong>Shop owner</strong><small>Local workspace</small></div><Ellipsis size={18} /></div>
      </aside>

      <div className="pos-main">
        <header className="pos-header">
          <div className="pos-breadcrumb"><Menu size={17} className="pos-menu-icon" /><span>Workspace</span><span className="pos-breadcrumb-slash">/</span><strong>{page}</strong></div>
          <div className="pos-header-right"><span className="pos-live"><i />Connected to Supabase</span><span className="pos-header-divider" /><span className="pos-header-date tabular-nums">{currentDate}</span><button type="button" className="pos-signout" onClick={signOut} aria-label="Sign out"><LogOut size={15} /></button></div>
        </header>

        <main className="pos-content">
          {apiError && <p className="pos-alert" role="alert">{apiError}</p>}
          {cacheWarning && <p className="pos-alert" role="status">{cacheWarning}</p>}
          {legacyOrders.length > 0 && !migrationDismissed && <section className="pos-import-banner" aria-label="Import browser-saved orders"><div><strong>Orders saved in this browser</strong><p>{legacyOrders.length} earlier order{legacyOrders.length === 1 ? '' : 's'} haven’t been added to the database yet.</p></div><div><button type="button" className="pos-button pos-button-primary" onClick={importCachedOrders} disabled={importBusy}>{importBusy ? 'Importing…' : 'Import orders'}</button><button type="button" className="pos-text-button" onClick={() => setMigrationDismissed(true)} disabled={importBusy}>Later</button></div></section>}
          <section className="pos-page-heading">
            <div><span className="pos-eyebrow">{page === 'Dashboard' ? 'YOUR SHOP AT A GLANCE' : page === 'Orders' ? 'SALES & FULFILLMENT' : 'A CLEARER PICTURE'}</span><h1>{page === 'Dashboard' ? 'Good things are in store.' : page === 'Orders' ? 'Orders' : 'Your shop, in summary.'}</h1><p>{page === 'Dashboard' ? 'A calm little overview of how your boutique is doing.' : page === 'Orders' ? 'Keep every customer order close at hand.' : 'Simple breakdowns to help you see what is selling.'}</p></div>
            <button type="button" className="pos-button pos-button-primary pos-heading-action" onClick={openNewOrder}><Plus size={17} />New order</button>
          </section>

          {page === 'Dashboard' && <>
            <section className="pos-metrics-grid" aria-label="Shop performance">
              <MetricCard label="Total Revenue" value={formatMmk(metrics.revenue)} icon={CircleDollarSign} tone="plum" helper="Across all orders" />
              <MetricCard label="Total Units Sold" value={metrics.units.toLocaleString()} icon={Boxes} tone="sage" helper="Items in your orders" />
              <MetricCard label="Total Orders" value={metrics.orderCount.toLocaleString()} icon={ClipboardList} tone="blue" helper="All-time orders" />
              <MetricCard label="Collected (Paid)" value={formatMmk(metrics.collected)} icon={CreditCard} tone="rose" helper="Marked as paid" />
              <MetricCard label="Pending COD to Collect" value={formatMmk(metrics.pendingCod)} icon={CircleDollarSign} tone="amber" helper="Unpaid cash on delivery" />
              <MetricCard label="Pending / Shipped Orders" value={metrics.pendingDelivery.toLocaleString()} icon={Truck} tone="lavender" helper="Awaiting delivery" />
            </section>
            <section className="pos-charts-grid">
              <article className="pos-card pos-chart-card"><div className="pos-section-heading"><div><h2>Revenue by category</h2><p>Sales across your boutique</p></div><span className="pos-chart-chip">MMK</span></div>{orders.length ? <RevenueBars entries={metrics.revenueByCategory} /> : <EmptyState>Your category revenue will appear here.</EmptyState>}</article>
              <article className="pos-card pos-chart-card"><div className="pos-section-heading"><div><h2>Revenue share</h2><p>Prepaid compared with COD</p></div><span className="pos-chart-chip">MMK</span></div>{orders.length ? <PaymentDonut entries={metrics.revenueByPayment} /> : <EmptyState>Your payment breakdown will appear here.</EmptyState>}</article>
            </section>
            <section className="pos-card pos-recent-card"><div className="pos-section-heading"><div><h2>Recent orders</h2><p>Your latest customer orders</p></div><button type="button" className="pos-text-button" onClick={() => setPage('Orders')}>View all orders <ArrowUpRight size={15} /></button></div>{orders.length ? <OrdersTable orders={orders.slice(-5).reverse()} onEdit={(index) => editOrder(orders.length - 1 - index)} onDelete={(index) => deleteOrder(orders.length - 1 - index)} onUpdate={(index, field, value) => updateOrder(orders.length - 1 - index, field, value)} /> : <EmptyState>Your first order will find its home here.</EmptyState>}</section>
          </>}

          {page === 'Orders' && <>
            {showForm && <OrderForm key={editingIndex === null ? 'new' : `edit-${editingIndex}`} orders={orders} initialOrder={editingIndex === null ? null : orders[editingIndex]} onSave={saveOrder} onCancel={() => { setShowForm(false); setEditingIndex(null) }} />}
            <section className="pos-card pos-orders-card">
              <div className="pos-section-heading pos-orders-heading"><div><h2>All orders <span className="pos-count-chip">{orders.length}</span></h2><p>Customer details, items, and fulfillment at a glance.</p></div><div className="pos-actions"><button type="button" className="pos-button pos-button-light" onClick={exportCsv}><ArrowDownToLine size={16} />Export CSV</button><button type="button" className="pos-button pos-button-danger" onClick={clearOrders} disabled={!orders.length && !legacyOrders.length}><Trash2 size={15} />Clear all orders</button></div></div>
              <div className="pos-filter-bar">
                <label className="pos-search"><Search size={16} /><input type="search" aria-label="Search orders" placeholder="Search customer, item or order ID..." value={query} onChange={(event) => setQuery(event.target.value)} /></label>
                <SelectField label="Payment type filter" value={filters.paymentType} options={['All', 'Prepaid', 'COD']} onChange={(value) => setFilters((current) => ({ ...current, paymentType: value }))} />
                <SelectField label="Payment status filter" value={filters.paymentStatus} options={['All', 'Paid', 'Unpaid', 'Refunded']} onChange={(value) => setFilters((current) => ({ ...current, paymentStatus: value }))} />
                <SelectField label="Delivery status filter" value={filters.deliveryStatus} options={['All', 'Pending', 'Shipped', 'Delivered', 'Cancelled']} onChange={(value) => setFilters((current) => ({ ...current, deliveryStatus: value }))} />
                <SelectField label="Category filter" value={filters.category} options={['All', 'Bag', 'Cosmetics']} onChange={(value) => setFilters((current) => ({ ...current, category: value }))} />
              </div>
              <OrdersTable orders={visibleOrders} onEdit={(index) => editOrder(orders.indexOf(visibleOrders[index]))} onDelete={(index) => deleteOrder(orders.indexOf(visibleOrders[index]))} onUpdate={(index, field, value) => updateOrder(orders.indexOf(visibleOrders[index]), field, value)} />
              {showForm && <span className="pos-form-screen-reader-note">Order entry is open above the order list.</span>}
            </section>
          </>}

          {page === 'Summary' && <>
            <section className="pos-summary-grid">
              <article className="pos-card pos-summary-card"><div className="pos-section-heading"><div><h2>Payment breakdown</h2><p>Orders, revenue, and collection by payment type</p></div><span className="pos-summary-icon plum"><CreditCard size={18} /></span></div><div className="pos-table-wrap"><table className="pos-summary-table"><thead><tr><th>Payment Type</th><th>Orders Count</th><th>Total Revenue</th><th>Collected</th><th>Pending Collection</th></tr></thead><tbody>{summaryRows.map((row) => <tr key={row.name}><td><StatusBadge value={row.name} /></td><td>{row.count}</td><td>{formatMmk(row.revenue)}</td><td>{formatMmk(row.collected)}</td><td>{formatMmk(row.pending)}</td></tr>)}</tbody></table>{!orders.length && <EmptyState>Payment totals will appear after your first sale.</EmptyState>}</div></article>
              <article className="pos-card pos-summary-card"><div className="pos-section-heading"><div><h2>Category breakdown</h2><p>Order volume and revenue by category</p></div><span className="pos-summary-icon sage"><ShoppingBag size={18} /></span></div><div className="pos-table-wrap"><table className="pos-summary-table"><thead><tr><th>Category</th><th>Orders Count</th><th>Units Sold</th><th>Total Revenue</th></tr></thead><tbody>{categoryRows.map((row) => <tr key={row.name}><td><strong>{row.name}</strong></td><td>{row.count}</td><td>{row.units}</td><td>{formatMmk(row.revenue)}</td></tr>)}</tbody></table>{!orders.length && <EmptyState>Category totals will appear after your first sale.</EmptyState>}</div></article>
            </section>
            <div className="pos-summary-footnote"><Sparkles size={15} /><span>Summary figures update automatically as your orders change.</span></div>
          </>}
          <footer className="pos-footer"><span>Made for the little things you love to sell.</span><span><i />Your boutique, beautifully in order</span></footer>
        </main>
      </div>
      {notice && <div className="pos-toast" role="status"><Check size={15} />{notice}</div>}
    </div>
  )
}
