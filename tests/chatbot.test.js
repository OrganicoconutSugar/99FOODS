import test from 'node:test'
import assert from 'node:assert/strict'
import {
  fetchChatbotMeta,
  sendChatbotMessage,
  fetchChatbotSettings,
  updateChatbotSettings,
} from '../src/lib/chatbotApi.js'

test('chatbotApi mengambil meta + menyimpan CSRF dan mengirim pesan dengan retry 419', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  let msgAttempts = 0

  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', csrf: init.headers?.['X-CSRF-TOKEN'] })
    if (url === '/api/public/chatbot/meta') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          greeting: 'Halo 99Foods',
          is_open: true,
          quick_topics: [{ id: 'cara_pesan', label: 'Cara pesan', prompt: 'Cara pesan?' }],
          csrf_token: 'tok-meta-1',
        }),
      }
    }
    if (url === '/api/csrf') {
      return { ok: true, status: 200, json: async () => ({ token: 'tok-fresh-2' }) }
    }
    if (url === '/api/public/chatbot/message') {
      msgAttempts += 1
      if (msgAttempts === 1) {
        return { ok: false, status: 419, json: async () => ({ message: 'CSRF token mismatch.' }) }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ reply: 'Free ongkir maks. 1,5 km.', engine: 'laravel-ai-sdk' }),
      }
    }
    if (url === '/api/preorder/chatbot-settings' && (init.method || 'GET') === 'GET') {
      return { ok: true, status: 200, json: async () => ({ data: { free_ongkir_max_km: 1.5 } }) }
    }
    if (url === '/api/preorder/chatbot-settings' && init.method === 'POST') {
      return { ok: true, status: 200, json: async () => ({ data: { free_ongkir_max_km: 2.0 } }) }
    }
    throw new Error(`Unexpected url: ${url}`)
  }

  try {
    const meta = await fetchChatbotMeta()
    assert.equal(meta.is_open, true)

    const res = await sendChatbotMessage('Free ongkir berapa km?', [
      { role: 'user', content: 'Halo' },
    ])
    assert.equal(res.engine, 'laravel-ai-sdk')
    assert.equal(msgAttempts, 2)
    assert.equal(calls.filter(c => c.url === '/api/public/chatbot/message')[1].csrf, 'tok-fresh-2')

    const settings = await fetchChatbotSettings()
    assert.equal(settings.data.free_ongkir_max_km, 1.5)

    const updated = await updateChatbotSettings({ free_ongkir_max_km: 2.0 })
    assert.equal(updated.data.free_ongkir_max_km, 2.0)
  } finally {
    globalThis.fetch = originalFetch
  }
})
