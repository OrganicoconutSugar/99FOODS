import { demoSupabase, isDemoSession } from './demoSupabase.js'

let csrfToken = null
const authListeners = new Set()
const POLL_INTERVAL_MS = 20000
const numericFields = new Set(['harga_jual', 'hpp', 'stok_menu', 'stok', 'stok_minimum', 'harga_per_satuan', 'jumlah', 'total', 'total_omset', 'total_modal', 'total_untung', 'jumlah_porsi', 'subtotal_omset', 'subtotal_modal'])

function emitAuth(event, session) {
  authListeners.forEach(callback => {
    try { callback(event, session) } catch {}
  })
}

function normalize(value) {
  if (Array.isArray(value)) return value.map(normalize)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    if (numericFields.has(key) && item !== null && item !== '') return [key, Number(item)]
    if ((key === 'created_at' || key === 'updated_at' || key.endsWith('_at')) && typeof item === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(item)) {
      return [key, `${item.replace(' ', 'T')}+07:00`]
    }
    return [key, normalize(item)]
  }))
}

async function ensureCsrf(force = false) {
  if (csrfToken && !force) return csrfToken
  const response = await fetch('/api/csrf', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('Gagal menyiapkan sesi')
  const payload = await response.json().catch(() => ({}))
  if (!payload.token) throw new Error('Token sesi tidak valid')
  csrfToken = payload.token
  return csrfToken
}

async function api(path, body, retried = false) {
  if (path !== '/csrf' && path !== '/me' && body !== undefined) {
    await ensureCsrf()
  }
  const response = await fetch(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrfToken }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  if (response.status === 419 && !retried && body !== undefined) {
    csrfToken = null
    await ensureCsrf(true)
    return api(path, body, true)
  }
  const result = await response.json().catch(() => ({}))
  if (response.status === 401 && path !== '/me' && path !== '/login') {
    csrfToken = null
    emitAuth('SIGNED_OUT', null)
  }
  if (!response.ok) throw new Error(result.message || Object.values(result.errors || {})[0]?.[0] || 'Permintaan gagal')
  if ('data' in result) result.data = normalize(result.data)
  return result
}

class Query {
  constructor(table) { this.table = table; this.action = 'select'; this.filters = []; this.orders = []; this.columns = '*'; this.offset = 0; this.limitRows = 1000 }
  select(columns = '*', options = {}) { this.columns = columns; this.count = options.count === 'exact'; return this }
  eq(key, value) { this.filters.push({ type: 'eq', key, value }); return this }
  in(key, value) { this.filters.push({ type: 'in', key, value }); return this }
  gte(key, value) { this.filters.push({ type: 'gte', key, value }); return this }
  lte(key, value) { this.filters.push({ type: 'lte', key, value }); return this }
  lt(key, value) { this.filters.push({ type: 'lt', key, value }); return this }
  not(key, op, value) { if (op === 'is' && value === null) this.filters.push({ type: 'not-null', key }); return this }
  or(value) { this.filters.push({ type: 'or', value }); return this }
  order(key, options = {}) { this.orders.push({ key, ascending: options.ascending !== false }); return this }
  limit(value) { this.limitRows = value; return this }
  range(from, through) { this.offset = from; this.limitRows = through - from + 1; return this }
  single() { this.wantSingle = true; return this }
  insert(value) { this.action = 'insert'; this.payload = value; return this }
  update(value) { this.action = 'update'; this.payload = value; return this }
  delete() { this.action = 'delete'; return this }
  then(resolve, reject) { return this.execute().then(resolve, reject) }
  async execute() {
    try { return await api('/query', { table: this.table, action: this.action, columns: this.columns,
      filters: this.filters, orders: this.orders, offset: this.offset, limit: this.limitRows,
      count: this.count, single: this.wantSingle, payload: this.payload }) }
    catch (error) { return { data: null, count: null, error } }
  }
}

const live = {
  from(table) { return new Query(table) },
  async rpc(name, args) {
    try { return await api(`/rpc/${encodeURIComponent(name)}`, { args }) }
    catch (error) { return { data: null, error } }
  },
  channel() {
    const callbacks = new Set()
    let timer = null
    let running = false
    let active = false

    const runCallbacks = async () => {
      if (!active || running) return
      if (typeof document !== 'undefined' && document.hidden) return
      running = true
      try {
        await Promise.allSettled([...callbacks].map(callback => Promise.resolve().then(() => callback())))
      } finally {
        running = false
      }
    }

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) runCallbacks()
    }

    return {
      on(_type, _filter, callback) { callbacks.add(callback); return this },
      subscribe() {
        if (active) return this
        active = true
        timer = setInterval(runCallbacks, POLL_INTERVAL_MS)
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange)
        return this
      },
      unsubscribe() {
        active = false
        clearInterval(timer)
        timer = null
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange)
      },
    }
  },
  removeChannel(channel) { channel?.unsubscribe?.(); return Promise.resolve('ok') },
  storage: { from() { return {
    async upload(_path, blob) {
      const sendUpload = async (retried = false) => {
        await ensureCsrf(retried)
        const form = new FormData()
        form.append('file', blob, 'image.jpg')
        const response = await fetch('/api/upload', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { Accept: 'application/json', 'X-CSRF-TOKEN': csrfToken },
          body: form,
        })
        if (response.status === 419 && !retried) {
          csrfToken = null
          return sendUpload(true)
        }
        const result = await response.json().catch(() => ({}))
        if (response.status === 401) {
          csrfToken = null
          emitAuth('SIGNED_OUT', null)
        }
        if (!response.ok) {
          const msg = response.status === 413
            ? 'Ukuran gambar terlalu besar (maksimal 2 MB)'
            : result.message || Object.values(result.errors || {})[0]?.[0] || 'Upload gagal'
          throw new Error(msg)
        }
        return result
      }
      try {
        return { data: await sendUpload(), error: null }
      } catch (error) {
        return { data: null, error }
      }
    },
    getPublicUrl(path) { return { data: { publicUrl: `/storage/${path}` } } },
    async remove() { return { data: [], error: null } },
  } } },
  auth: {
    async getSession() { const result = await api('/me'); return { data: { session: result.user ? { user: result.user } : null } } },
    onAuthStateChange(callback) {
      authListeners.add(callback)
      return { data: { subscription: { unsubscribe() { authListeners.delete(callback) } } } }
    },
    async signInWithPassword(credentials) {
      try {
        const result = await api('/login', credentials)
        csrfToken = result.csrf_token || null
        return { data: result, error: null }
      } catch (error) {
        return { data: null, error }
      }
    },
    async signOut() {
      try {
        await api('/logout', {})
        csrfToken = null
        return { error: null }
      } catch (error) {
        return { error }
      }
    },
    async updateUser({ data }) {
      try {
        const result = await api('/avatar', { avatar_url: data.avatar_url })
        return { data: result, error: null }
      } catch (error) {
        return { data: null, error }
      }
    },
  },
}

export const supabase = new Proxy(live, {
  get(target, key) { return isDemoSession() && key in demoSupabase ? demoSupabase[key] : target[key] },
})
