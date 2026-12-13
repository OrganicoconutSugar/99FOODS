let csrfToken = null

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

async function requestJson(path, { method = 'GET', body } = {}, retried = false) {
  const needsCsrf = method !== 'GET'
  if (needsCsrf) await ensureCsrf(retried)

  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(needsCsrf ? { 'X-CSRF-TOKEN': csrfToken } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })

  if (response.status === 419 && needsCsrf && !retried) {
    csrfToken = null
    return requestJson(path, { method, body }, true)
  }

  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    const msg = result.message || Object.values(result.errors || {})[0]?.[0] || 'Permintaan gagal diproses'
    throw new Error(msg)
  }
  return result
}

async function requestMultipart(path, formData, retried = false) {
  await ensureCsrf(retried)
  const response = await fetch(`/api${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'X-CSRF-TOKEN': csrfToken,
    },
    body: formData,
  })
  if (response.status === 419 && !retried) {
    csrfToken = null
    return requestMultipart(path, formData, true)
  }
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    const msg = response.status === 413
      ? 'Ukuran foto bukti terlalu besar (maksimal 2 MB)'
      : result.message || Object.values(result.errors || {})[0]?.[0] || 'Gagal mengunggah bukti pembayaran'
    throw new Error(msg)
  }
  return result
}

// ==================== PUBLIC API ====================

export async function fetchActivePreorder() {
  const res = await requestJson('/public/preorder/active')
  if (res.csrf_token) csrfToken = res.csrf_token
  return res
}

export async function createPublicPreorder(payload) {
  return requestJson('/public/preorder/orders', { method: 'POST', body: payload })
}

export async function fetchPublicPreorderOrder(trackingToken) {
  return requestJson(`/public/preorder/orders/${encodeURIComponent(trackingToken)}`)
}

export async function uploadPreorderProof(trackingToken, file) {
  const form = new FormData()
  form.append('file', file)
  return requestMultipart(`/public/preorder/orders/${encodeURIComponent(trackingToken)}/proof`, form)
}

export async function deletePreorderProof(trackingToken) {
  return requestJson(`/public/preorder/orders/${encodeURIComponent(trackingToken)}/proof`, { method: 'DELETE' })
}

// ==================== ADMIN API ====================

export async function listPreorderBatches() {
  return requestJson('/preorder/batches')
}

export async function createPreorderBatch(payload) {
  return requestJson('/preorder/batches', { method: 'POST', body: payload })
}

export async function updatePreorderBatch(id, payload) {
  return requestJson(`/preorder/batches/${encodeURIComponent(id)}`, { method: 'POST', body: payload })
}

export async function deletePreorderBatch(id) {
  return requestJson(`/preorder/batches/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function archivePreorderBatch(id) {
  return requestJson(`/preorder/batches/${encodeURIComponent(id)}/archive`, { method: 'POST', body: {} })
}

export async function listPreorderHistories() {
  return requestJson('/preorder/histories')
}

export async function deletePreorderHistory(id) {
  return requestJson(`/preorder/histories/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function listPreorderOrders(batchId = 'semua') {
  const q = batchId && batchId !== 'semua' ? `?batch_id=${encodeURIComponent(batchId)}` : ''
  return requestJson(`/preorder/orders${q}`)
}

export async function confirmPreorderPayment(orderId, reference = '') {
  return requestJson(`/preorder/orders/${encodeURIComponent(orderId)}/confirm-payment`, {
    method: 'POST',
    body: { reference: reference?.trim() || null },
  })
}

export async function advancePreorderStatus(orderId, nextStatus) {
  return requestJson(`/preorder/orders/${encodeURIComponent(orderId)}/status`, {
    method: 'POST',
    body: { next_status: nextStatus },
  })
}

export async function cancelPreorderOrder(orderId, reason) {
  return requestJson(`/preorder/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    body: { reason: reason.trim() },
  })
}

export async function listPreorderMenus() {
  return requestJson('/preorder/menus')
}

export async function createPreorderMenu(payload) {
  return requestJson('/preorder/menus', { method: 'POST', body: payload })
}

export async function updatePreorderMenu(id, payload) {
  return requestJson(`/preorder/menus/${encodeURIComponent(id)}`, { method: 'POST', body: payload })
}

export async function deletePreorderMenu(id) {
  return requestJson(`/preorder/menus/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function uploadPreorderMenuImage(file) {
  const form = new FormData()
  form.append('file', file)
  return requestMultipart('/preorder/menus/upload', form)
}

export async function importPreorderMenusFromPos(menuIds) {
  return requestJson('/preorder/menus/import', {
    method: 'POST',
    body: { menu_ids: menuIds },
  })
}

export function formatWhatsAppHref(rawPhone, text = '') {
  const digits = String(rawPhone || '').replace(/\D/g, '')
  if (!digits) return '#'
  const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits.startsWith('62') ? digits : `62${digits}`
  const query = text ? `?text=${encodeURIComponent(text)}` : ''
  return `https://wa.me/${normalized}${query}`
}

export function formatReadyWindow(readyMulai, readySelesai) {
  if (!readyMulai || !readySelesai) return '-'
  const start = new Date(readyMulai)
  const end = new Date(readySelesai)
  const sameDay = start.toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' }) === end.toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' })
  const dateFmt = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })
  const timeFmt = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
  if (sameDay) {
    return `${dateFmt.format(start)}, ${timeFmt.format(start)} – ${timeFmt.format(end)} WIB`
  }
  return `${dateFmt.format(start)} (${timeFmt.format(start)}) – ${dateFmt.format(end)} (${timeFmt.format(end)}) WIB`
}

export function formatDeliveryDay(readyMulai) {
  if (!readyMulai) return '-'
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta',
  }).format(new Date(readyMulai))
}

export function buildGoogleMapsDirectionsUrl(lat, lng) {
  if (lat == null || lng == null || Number.isNaN(Number(lat)) || Number.isNaN(Number(lng))) return ''
  return `https://www.google.com/maps/dir/?api=1&destination=${Number(lat).toFixed(7)},${Number(lng).toFixed(7)}`
}

export function isSafeHttpUrl(url) {
  try {
    const parsed = new URL(String(url || '').trim())
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

export function parseGoogleMapsCoords(input) {
  const text = String(input || '').trim()
  if (!text) return null
  const direct = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/)
  const atMatch = text.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  const queryMatch = text.match(/[?&](?:q|query|destination|ll)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  const m = direct || atMatch || queryMatch
  if (!m) return null
  const lat = Number(m[1])
  const lng = Number(m[2])
  if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  return { lat: Number(lat.toFixed(7)), lng: Number(lng.toFixed(7)) }
}

export function calculateDistanceKm(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some(v => v == null || Number.isNaN(Number(v)))) return null
  const toRad = deg => (Number(deg) * Math.PI) / 180
  const R = 6371
  const dLat = toRad(Number(lat2) - Number(lat1))
  const dLng = toRad(Number(lng2) - Number(lng1))
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  const km = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(km * 100) / 100
}

export function formatDistance(km) {
  if (km == null || Number.isNaN(Number(km))) return ''
  if (km < 1) return `${Math.round(km * 1000)} m`
  return `${km.toFixed(1).replace('.', ',')} km`
}

function jakartaDateString(dateInput) {
  const date = new Date(dateInput)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' })
}

export function computeBatchAutoPurgeAt(batch) {
  if (!batch) return null
  if (batch.auto_purge_at) return batch.auto_purge_at
  const dates = [batch.ready_selesai, batch.tutup_order_at]
    .filter(Boolean)
    .map(v => new Date(v))
    .filter(d => !Number.isNaN(d.getTime()))
  if (!dates.length) return null
  const latest = dates.reduce((a, b) => (b.getTime() > a.getTime() ? b : a))
  const day = jakartaDateString(latest)
  return day ? `${day}T23:59:00+07:00` : null
}

export function formatAutoPurgeLabel(batch) {
  const iso = computeBatchAutoPurgeAt(batch)
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const datePart = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta',
  }).format(date)
  return `${datePart}, 23.59 WIB`
}
