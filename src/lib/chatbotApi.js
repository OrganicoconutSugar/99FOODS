let csrfToken = null

async function ensureCsrf(force = false) {
  if (csrfToken && !force) return csrfToken
  const response = await fetch('/api/csrf', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('Gagal menyiapkan sesi chat')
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
    const msg = result.message || Object.values(result.errors || {})[0]?.[0] || 'Chatbot sedang sibuk, coba sebentar lagi.'
    throw new Error(msg)
  }
  return result
}

export async function fetchChatbotMeta() {
  const res = await requestJson('/public/chatbot/meta')
  if (res.csrf_token) csrfToken = res.csrf_token
  return res
}

export async function sendChatbotMessage(message, history = []) {
  return requestJson('/public/chatbot/message', {
    method: 'POST',
    body: {
      message,
      history: history.slice(-6).map(item => ({
        role: item.role === 'assistant' ? 'assistant' : 'user',
        content: String(item.content || '').slice(0, 600),
      })),
    },
  })
}

export async function fetchChatbotSettings() {
  return requestJson('/preorder/chatbot-settings')
}

export async function updateChatbotSettings(payload) {
  return requestJson('/preorder/chatbot-settings', {
    method: 'POST',
    body: payload,
  })
}
