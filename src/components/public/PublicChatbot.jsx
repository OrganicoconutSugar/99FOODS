import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowUpRight, MessageSquareText, RotateCcw, Send, X } from 'lucide-react'
import { fetchChatbotMeta, sendChatbotMessage } from '../../lib/chatbotApi'
import logo from '../../assets/element/logo.png'
import './PublicChatbot.css'

const DEFAULT_TOPICS = [
  { id: 'cara_pesan', label: 'Cara pesan', prompt: 'Kak, gimana cara pesan di 99Foods?' },
  { id: 'jadwal_po', label: 'Kapan PO dibuka?', prompt: 'PO 99Foods buka kapan lagi kak? Ready-nya kapan?' },
  { id: 'promo_po', label: 'Promo pas PO dibuka', prompt: 'Ada promo apa aja kak pas PO dibuka?' },
  { id: 'free_ongkir', label: 'Free ongkir 1,5 km', prompt: 'Syarat free ongkir maksimal 1,5 km gimana kak?' },
  { id: 'semua_promo', label: 'Semua promo 99Foods', prompt: 'Lagi ada promo apa aja nih di 99Foods?' },
]

const DEFAULT_GREETING = 'Hai Kak! 👋 Ada yang mau ditanyain soal 99Foods? Mulai dari jadwal PO, menu, promo, sampai free ongkir maks. 1,5 km, langsung chat Mimin aja ya!'

function isSafeExternalUrl(url) {
  return typeof url === 'string' && /^https:\/\/[^\s]+$/i.test(url.trim())
}

function renderFormattedText(text) {
  const lines = String(text || '').split('\n')
  const tokenRegex = /(\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^)\s]+\)|https:\/\/[^\s),]+)/g

  return lines.map((line, lineIdx) => {
    const parts = line.split(tokenRegex)
    return (
      <span key={lineIdx} className="foods-chat-line">
        {parts.map((part, idx) => {
          if (!part) return null
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return <strong key={idx}>{part.slice(2, -2)}</strong>
          }
          const mdLink = part.match(/^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/)
          if (mdLink) {
            return (
              <a
                key={idx}
                href={mdLink[2]}
                target="_blank"
                rel="noreferrer"
                className="foods-chat-link"
              >
                {mdLink[1]}
              </a>
            )
          }
          if (/^https:\/\/[^\s),]+$/i.test(part)) {
            const cleanUrl = part.replace(/[.;!?]+$/, '')
            const trailing = part.slice(cleanUrl.length)
            return (
              <span key={idx}>
                <a
                  href={cleanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="foods-chat-link"
                >
                  {cleanUrl}
                </a>
                {trailing}
              </span>
            )
          }
          return <span key={idx}>{part}</span>
        })}
      </span>
    )
  })
}

export default function PublicChatbot({ variant = 'landing', lifted = false }) {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [metaLoaded, setMetaLoaded] = useState(false)
  const [isOpenPo, setIsOpenPo] = useState(false)
  const [batchJudul, setBatchJudul] = useState('')
  const [greetingText, setGreetingText] = useState(DEFAULT_GREETING)
  const [topics, setTopics] = useState(DEFAULT_TOPICS)
  const [messages, setMessages] = useState([
    { id: 'welcome', role: 'assistant', content: DEFAULT_GREETING, cta: null },
  ])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const bodyRef = useRef(null)
  const inputRef = useRef(null)

  const onPreorderPage = pathname.startsWith('/preorder')

  useEffect(() => {
    if (!open || metaLoaded) return
    let active = true
    fetchChatbotMeta()
      .then(res => {
        if (!active) return
        setMetaLoaded(true)
        setIsOpenPo(Boolean(res.is_open))
        setBatchJudul(res.batch_judul || '')
        if (Array.isArray(res.quick_topics) && res.quick_topics.length > 0) {
          setTopics(res.quick_topics)
        }
        if (res.greeting) {
          setGreetingText(res.greeting)
          setMessages(prev => (
            prev.length === 1 && prev[0].id === 'welcome'
              ? [{ ...prev[0], content: res.greeting }]
              : prev
          ))
        }
      })
      .catch(() => {
        if (active) setMetaLoaded(true)
      })
    return () => { active = false }
  }, [open, metaLoaded])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  useEffect(() => {
    if (!open) return
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight
    }
  }, [messages, sending, open])

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 60)
    }
  }, [open])

  const sendText = async (rawText) => {
    const text = String(rawText || '').trim()
    if (!text || sending) return

    const userMsg = { id: `u-${Date.now()}`, role: 'user', content: text }
    const historySnapshot = messages
      .filter(m => m.id !== 'welcome')
      .map(m => ({ role: m.role, content: m.content }))

    setMessages(prev => [...prev, userMsg])
    setInput('')
    setSending(true)

    try {
      const res = await sendChatbotMessage(text, historySnapshot)
      setMessages(prev => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply || 'Maaf, saya belum bisa memproses pesanmu saat ini.',
          cta: res.cta || null,
        },
      ])
    } catch (err) {
      setMessages(prev => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: err.message || 'Koneksi sedang terganggu. Coba kirim ulang pertanyaanmu sebentar lagi ya.',
          cta: null,
        },
      ])
    } finally {
      setSending(false)
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    sendText(input)
  }

  const handleReset = () => {
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: greetingText || (
          isOpenPo && batchJudul
            ? `Hai Kak! 👋 Kloter **${batchJudul}** lagi buka nih. Mau tanya menu, cara pesan, promo, atau free ongkir? Langsung chat Mimin aja ya!`
            : DEFAULT_GREETING
        ),
        cta: null,
      },
    ])
  }

  const rootClass = [
    'foods-chat-root',
    `foods-chat-root--${variant}`,
    lifted ? 'is-lifted' : '',
  ].filter(Boolean).join(' ')

  return (
    <div
      className={rootClass}
      onWheel={e => e.stopPropagation()}
      onPointerDown={e => e.stopPropagation()}
      onPointerUp={e => e.stopPropagation()}
    >
      {open && (
        <section
          className="foods-chat-panel"
          role="dialog"
          aria-label="Asisten Pelanggan 99Foods"
        >
          <header className="foods-chat-header">
            <div className="foods-chat-header-brand">
              <img src={logo} alt="99Foods" className="foods-chat-logo" />
              <div className="foods-chat-header-copy">
                <h2>TANYA 99FOODS</h2>
                <p>
                  <span className={`foods-chat-status-dot${isOpenPo ? ' is-open' : ''}`} aria-hidden="true" />
                  {isOpenPo ? 'PO sedang buka' : 'Info PO & Promo'}
                </p>
              </div>
            </div>
            <div className="foods-chat-header-actions">
              <button
                type="button"
                onClick={handleReset}
                className="foods-chat-icon-btn"
                title="Mulai ulang percakapan"
                aria-label="Mulai ulang percakapan"
              >
                <RotateCcw size={14} />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="foods-chat-icon-btn"
                title="Tutup chat"
                aria-label="Tutup chat"
              >
                <X size={16} />
              </button>
            </div>
          </header>

          <div className="foods-chat-body" ref={bodyRef}>
            {messages.map(msg => (
              <div key={msg.id} className={`foods-chat-msg foods-chat-msg--${msg.role}`}>
                <div className="foods-chat-bubble">
                  {renderFormattedText(msg.content)}
                  {msg.role === 'assistant' && isSafeExternalUrl(msg.cta?.href) && (
                    <a
                      href={msg.cta.href}
                      target="_blank"
                      rel="noreferrer"
                      className="foods-chat-cta"
                    >
                      {msg.cta.label || 'Chat WhatsApp Admin'} <ArrowUpRight size={13} />
                    </a>
                  )}
                  {msg.role === 'assistant' && !isSafeExternalUrl(msg.cta?.href) && msg.cta?.to && !onPreorderPage && (
                    <Link
                      to={msg.cta.to}
                      onClick={() => setOpen(false)}
                      className="foods-chat-cta"
                    >
                      {msg.cta.label || 'Buka Halaman Pre-Order'} <ArrowUpRight size={13} />
                    </Link>
                  )}
                </div>
              </div>
            ))}

            {sending && (
              <div className="foods-chat-msg foods-chat-msg--assistant">
                <div className="foods-chat-bubble foods-chat-typing" aria-live="polite">
                  <span /><span /><span />
                </div>
              </div>
            )}
          </div>

          <div className="foods-chat-topics" aria-label="Pertanyaan cepat">
            {topics.map(topic => (
              <button
                key={topic.id}
                type="button"
                disabled={sending}
                onClick={() => sendText(topic.prompt)}
                className="foods-chat-topic-btn"
              >
                {topic.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="foods-chat-form">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              maxLength={400}
              placeholder="Tanya Mimin soal menu, PO, promo..."
              className="foods-chat-input"
              aria-label="Ketik pertanyaan untuk 99Foods"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="foods-chat-send"
              aria-label="Kirim pesan"
            >
              <Send size={15} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className={`foods-chat-launcher${open ? ' is-open' : ''}`}
        aria-expanded={open}
        aria-label={open ? 'Tutup asisten chat 99Foods' : 'Buka asisten chat 99Foods'}
      >
        <span className="foods-chat-launcher-badge" aria-hidden="true">
          {open ? <X size={17} /> : <MessageSquareText size={17} />}
        </span>
        <span className="foods-chat-launcher-label">
          {open ? 'Tutup Chat' : 'Tanya 99Foods'}
        </span>
      </button>
    </div>
  )
}
