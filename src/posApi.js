import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
let supabase

const ORDER_COLUMNS = 'id,order_id,order_date,customer_name,phone,township_address,item_name,category,qty,unit_price_mmk,total_amount_mmk,payment_type,payment_status,delivery_status,notes'

function getClient() {
  if (!supabaseUrl || !supabaseAnonKey) {
    const error = new Error('Add your Supabase project URL and anon key to .env.local, then restart Vite.')
    error.code = 'SUPABASE_CONFIG_MISSING'
    throw error
  }
  if (!supabase) {
    try {
      supabase = createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    } catch (cause) {
      const error = new Error(`Supabase configuration is invalid: ${cause.message}`)
      error.code = 'SUPABASE_CONFIG_MISSING'
      throw error
    }
  }
  return supabase
}

function throwSupabaseError(error) {
  if (error?.code === '23505') {
    throw new Error('That order ID already exists. Choose a different ID and try again.')
  }
  if (error?.code === '42P01' || error?.code === 'PGRST205') {
    throw new Error('The orders table is missing. Run the Supabase SQL setup script from supabase/schema.sql.')
  }
  if (error?.code === '42501' || error?.code === 'PGRST301') {
    throw new Error('Your session expired or access was denied. Sign in again and retry.')
  }
  if (error?.code === '23514' || error?.code === '22003') {
    throw new Error('One or more order values are outside the allowed range. Check the quantity and MMK amount.')
  }
  throw new Error(error?.message || 'Supabase request failed.')
}

function unwrap(result) {
  if (result.error) throwSupabaseError(result.error)
  return result.data
}

function toOrder(row) {
  return {
    id: row.id,
    orderId: row.order_id,
    orderDate: row.order_date,
    customerName: row.customer_name,
    phone: row.phone || '',
    address: row.township_address || '',
    itemName: row.item_name,
    category: row.category,
    qty: Number(row.qty),
    unitPrice: Number(row.unit_price_mmk),
    totalAmount: Number(row.total_amount_mmk),
    paymentType: row.payment_type,
    paymentStatus: row.payment_status,
    deliveryStatus: row.delivery_status,
    notes: row.notes || '',
  }
}

function toRow(order, userId) {
  return {
    user_id: userId,
    order_id: order.orderId,
    order_date: order.orderDate,
    customer_name: order.customerName,
    phone: order.phone || null,
    township_address: order.address || null,
    item_name: order.itemName,
    category: order.category,
    qty: Number(order.qty),
    unit_price_mmk: Number(order.unitPrice),
    payment_type: order.paymentType,
    payment_status: order.paymentStatus,
    delivery_status: order.deliveryStatus,
    notes: order.notes || null,
  }
}

async function currentUserId() {
  const { data, error } = await getClient().auth.getUser()
  if (error) throwSupabaseError(error)
  if (!data.user) {
    const authError = new Error('Your session has expired. Sign in again.')
    authError.code = 'UNAUTHENTICATED'
    throw authError
  }
  return data.user.id
}

export async function getSession() {
  const { data, error } = await getClient().auth.getSession()
  if (error) throwSupabaseError(error)
  return {
    authenticated: Boolean(data.session),
    userId: data.session?.user.id || '',
  }
}

export async function login(email, password) {
  const { data, error } = await getClient().auth.signInWithPassword({ email, password })
  if (error) throwSupabaseError(error)
  return { authenticated: Boolean(data.session), userId: data.user.id }
}

export async function signUp(email, password) {
  const { data, error } = await getClient().auth.signUp({
    email,
    password,
    options: { emailRedirectTo: globalThis.location.origin },
  })
  if (error) throwSupabaseError(error)
  return {
    authenticated: Boolean(data.session),
    emailConfirmationRequired: !data.session,
    userId: data.session?.user.id || '',
  }
}

export async function logout() {
  const { error } = await getClient().auth.signOut()
  if (error) throwSupabaseError(error)
}

export async function listOrders() {
  const result = await getClient()
    .from('boutique_orders')
    .select(ORDER_COLUMNS)
    .order('order_date', { ascending: false })
    .order('created_at', { ascending: false })
  return unwrap(result).map(toOrder)
}

export async function createOrder(order) {
  const result = await getClient()
    .from('boutique_orders')
    .insert(toRow(order, await currentUserId()))
    .select(ORDER_COLUMNS)
    .single()
  return toOrder(unwrap(result))
}

export async function importOrders(orders) {
  const userId = await currentUserId()
  const result = await getClient()
    .from('boutique_orders')
    .insert(orders.map((order) => toRow(order, userId)))
    .select(ORDER_COLUMNS)
  return unwrap(result).map(toOrder)
}

export async function updateOrder(id, order) {
  const result = await getClient()
    .from('boutique_orders')
    .update(toRow(order, await currentUserId()))
    .eq('id', id)
    .select(ORDER_COLUMNS)
    .single()
  return toOrder(unwrap(result))
}

export async function deleteOrder(id) {
  const { error } = await getClient().from('boutique_orders').delete().eq('id', id)
  if (error) throwSupabaseError(error)
}

export async function deleteAllOrders() {
  const userId = await currentUserId()
  const { error } = await getClient().from('boutique_orders').delete().eq('user_id', userId)
  if (error) throwSupabaseError(error)
}
