import test from 'node:test'
import assert from 'node:assert/strict'
import { supabase } from '../src/lib/arenhostClient.js'

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return body },
  }
}

test('arenhostClient menyegarkan token CSRF dan mengulang sekali saat HTTP 419', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  let csrfCount = 0
  let queryCount = 0

  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, token: init.headers?.['X-CSRF-TOKEN'] })
    if (url === '/api/csrf') {
      csrfCount += 1
      return jsonResponse({ token: `token-${csrfCount}` }, 200)
    }
    if (url === '/api/query') {
      queryCount += 1
      if (queryCount === 1) return jsonResponse({ message: 'CSRF token mismatch.' }, 419)
      return jsonResponse({ data: [{ id: '1', harga_jual: '25000.00' }], count: null }, 200)
    }
    throw new Error(`Unexpected url: ${url}`)
  }

  try {
    const res = await supabase.from('menu').select('*')
    assert.equal(res.error, undefined)
    assert.equal(res.data[0].harga_jual, 25000)
    assert.equal(csrfCount, 2)
    assert.equal(queryCount, 2)
    assert.equal(calls.filter(c => c.url === '/api/query')[1].token, 'token-2')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('arenhostClient memancarkan SIGNED_OUT saat API mengembalikan 401', async () => {
  const originalFetch = globalThis.fetch
  const events = []
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    events.push({ event, session })
  })

  globalThis.fetch = async (url) => {
    if (url === '/api/csrf') return jsonResponse({ token: 'tok-auth' }, 200)
    if (url === '/api/query') return jsonResponse({ message: 'Unauthenticated.' }, 401)
    throw new Error(`Unexpected url: ${url}`)
  }

  try {
    const res = await supabase.from('menu').select('*')
    assert.ok(res.error instanceof Error)
    assert.equal(events.length, 1)
    assert.equal(events[0].event, 'SIGNED_OUT')
    assert.equal(events[0].session, null)
  } finally {
    subscription.unsubscribe()
    globalThis.fetch = originalFetch
  }
})

test('upload menangani respons HTML 413 tanpa SyntaxError', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    if (url === '/api/csrf') return jsonResponse({ token: 'tok-up' }, 200)
    if (url === '/api/upload') {
      return {
        ok: false,
        status: 413,
        async json() { throw new SyntaxError('Unexpected token <') },
      }
    }
    throw new Error(`Unexpected url: ${url}`)
  }

  try {
    const blob = new Blob(['fake'], { type: 'image/jpeg' })
    const { data, error } = await supabase.storage.from('menu-images').upload('x.jpg', blob)
    assert.equal(data, null)
    assert.match(error.message, /maksimal 2 MB/i)
  } finally {
    globalThis.fetch = originalFetch
  }
})
