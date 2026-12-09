import test from 'node:test'
import assert from 'node:assert/strict'
import {
  archivePreorderBatch,
  buildGoogleMapsDirectionsUrl,
  calculateDistanceKm,
  computeBatchAutoPurgeAt,
  fetchActivePreorder,
  formatAutoPurgeLabel,
  formatDistance,
  formatWhatsAppHref,
  listPreorderHistories,
  parseGoogleMapsCoords,
} from '../src/lib/preorderApi.js'

test('formatWhatsAppHref menormalkan awalan 0 menjadi 62', () => {
  assert.equal(formatWhatsAppHref('0812-3456-7890'), 'https://wa.me/6281234567890')
  assert.equal(formatWhatsAppHref('+62 812 3456'), 'https://wa.me/628123456')
})

test('fetchActivePreorder selalu mengambil data langsung dari API backend tanpa fallback demo', async () => {
  const originalFetch = globalThis.fetch
  const urls = []
  globalThis.fetch = async (url) => {
    urls.push(url)
    return {
      ok: true,
      status: 200,
      json: async () => ({
        batch: { id: 'b-1', judul: 'PO Kloter 1', aktif: true },
        is_open: true,
        menus: [{ id: 'm-1', nama: 'Dimsum Mentai', harga_jual: 25000 }],
        csrf_token: 'csrf-po-1',
      }),
    }
  }
  try {
    const res = await fetchActivePreorder()
    assert.deepEqual(urls, ['/api/public/preorder/active'])
    assert.equal(res.is_open, true)
    assert.equal(res.batch.judul, 'PO Kloter 1')
    assert.equal(res.menus.length, 1)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('listPreorderHistories & archivePreorderBatch memanggil endpoint live backend', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET' })
    if (url === '/api/csrf') {
      return { ok: true, status: 200, json: async () => ({ token: 'tok-po' }) }
    }
    if (url === '/api/preorder/histories') {
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: 'h-1', judul: 'PO 1', total_omset: 495000 }] }),
      }
    }
    if (url === '/api/preorder/batches/batch-1/archive') {
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { id: 'h-2', judul: 'PO 2', total_omset: 675000 } }),
      }
    }
    throw new Error(`Unexpected url: ${url}`)
  }
  try {
    const hist = await listPreorderHistories()
    assert.equal(hist.data.length, 1)
    assert.equal(hist.data[0].total_omset, 495000)

    const archived = await archivePreorderBatch('batch-1')
    assert.equal(archived.data.judul, 'PO 2')
    assert.ok(calls.some(c => c.url === '/api/preorder/batches/batch-1/archive' && c.method === 'POST'))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('helper Google Maps & perhitungan jarak terdekat (Haversine) akurat', () => {
  assert.equal(
    buildGoogleMapsDirectionsUrl(-2.976074, 104.775431),
    'https://www.google.com/maps/dir/?api=1&destination=-2.9760740,104.7754310'
  )
  assert.deepEqual(
    parseGoogleMapsCoords('https://www.google.com/maps/@-2.976074,104.775431,17z'),
    { lat: -2.976074, lng: 104.775431 }
  )
  assert.deepEqual(
    parseGoogleMapsCoords('-2.976074, 104.775431'),
    { lat: -2.976074, lng: 104.775431 }
  )

  const nearKm = calculateDistanceKm(-2.976074, 104.775431, -2.980000, 104.775431)
  const farKm = calculateDistanceKm(-2.976074, 104.775431, -3.010000, 104.775431)
  assert.ok(nearKm < 1 && nearKm > 0.3)
  assert.ok(farKm > 3)
  assert.match(formatDistance(nearKm), /m$/)
  assert.match(formatDistance(farKm), /km$/)
})

test('computeBatchAutoPurgeAt menetapkan batas hapus otomatis pada 23.59 WIB di tanggal selesai PO', () => {
  const batch = {
    ready_mulai: '2026-12-08T10:00:00+07:00',
    ready_selesai: '2026-12-08T18:00:00+07:00',
    tutup_order_at: '2026-12-08T16:00:00+07:00',
  }
  assert.equal(computeBatchAutoPurgeAt(batch), '2026-12-08T23:59:00+07:00')
  assert.match(formatAutoPurgeLabel(batch), /23\.59 WIB$/)
})
