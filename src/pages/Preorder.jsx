import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  CalendarClock, Clock, Search, Plus, Minus, ShoppingCart, Truck, Store,
  Banknote, Smartphone, Upload, CheckCircle2, Copy, Download, RefreshCw,
  ArrowLeft, Receipt, AlertTriangle, X, ChefHat, Phone, FileImage,
  MapPin, LocateFixed, ExternalLink, Trash2,
} from 'lucide-react'
import toast from 'react-hot-toast'
import {
  buildGoogleMapsDirectionsUrl,
  computeBatchAutoPurgeAt,
  createPublicPreorder,
  deletePreorderProof,
  fetchActivePreorder,
  fetchPublicPreorderOrder,
  formatDeliveryDay,
  formatReadyWindow,
  isSafeHttpUrl,
  parseGoogleMapsCoords,
  uploadPreorderProof,
} from '../lib/preorderApi'
import { formatRupiah } from '../utils/format'
import { createRequestId } from '../utils/requestId'
import logo from '../assets/element/logo.png'
import qrisStaticImage from '../assets/qris-99foods-static.jpg'
import PublicChatbot from '../components/public/PublicChatbot'
import './Preorder.css'

const LAST_PO_KEY = '99foods-last-preorder'
const PO_HISTORY_KEY = '99foods-preorder-history'
const MAX_HISTORY_ITEMS = 15

function endOfJakartaDayMs(timestampMs) {
  const day = new Date(timestampMs || Date.now()).toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' })
  return new Date(`${day}T23:59:00+07:00`).getTime()
}

function resolveOrderExpiryMs(order) {
  const autoPurgeIso = computeBatchAutoPurgeAt(order?.batch)
  if (autoPurgeIso) {
    const ms = new Date(autoPurgeIso).getTime()
    if (!Number.isNaN(ms)) return ms
  }
  return endOfJakartaDayMs(Date.now())
}

function readPoHistory() {
  try {
    const now = Date.now()
    const list = JSON.parse(localStorage.getItem(PO_HISTORY_KEY) || '[]')
    const normalized = Array.isArray(list) ? list : []
    // Migrasi otomatis dari format lama 1 pesanan jika ada
    const legacy = JSON.parse(localStorage.getItem(LAST_PO_KEY) || 'null')
    if (legacy?.trackingToken && !normalized.some(item => item.trackingToken === legacy.trackingToken)) {
      normalized.unshift(legacy)
    }
    const active = normalized
      .filter(item => {
        if (!item?.trackingToken) return false
        const expiresAt = Number(item.expiresAt) || endOfJakartaDayMs(Number(item.savedAt || 0))
        return now < expiresAt
      })
      .slice(0, MAX_HISTORY_ITEMS)
    if (active.length !== normalized.length) {
      localStorage.setItem(PO_HISTORY_KEY, JSON.stringify(active))
      if (legacy) localStorage.removeItem(LAST_PO_KEY)
    }
    return active
  } catch {
    return []
  }
}

function savePoToHistory(order) {
  try {
    const entry = {
      trackingToken: order.tracking_token,
      batchId: order.batch_id || order.batch?.id || null,
      kodeSingkat: order.kode_singkat,
      batchJudul: order.batch?.judul || 'Pre-Order 99Foods',
      totalOmset: Number(order.total_omset || 0),
      metodePembayaran: order.metode_pembayaran,
      savedAt: Date.now(),
      expiresAt: resolveOrderExpiryMs(order),
    }
    const existing = readPoHistory().filter(item => item.trackingToken !== entry.trackingToken)
    const next = [entry, ...existing].slice(0, MAX_HISTORY_ITEMS)
    localStorage.setItem(PO_HISTORY_KEY, JSON.stringify(next))
    return next
  } catch {
    return readPoHistory()
  }
}

function formatDateTimeShort(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
  }).format(new Date(iso)) + ' WIB'
}

function getProgressSteps(metodePengambilan) {
  const isPickup = metodePengambilan === 'pickup'
  return [
    { key: 'terkonfirmasi', label: 'Pesanan Diterima', desc: 'Terdaftar di daftar masak kloter PO' },
    { key: 'diproses', label: 'Sedang Dimasak', desc: 'Dapur 99Foods sedang menyiapkan pesananmu' },
    {
      key: 'siap',
      label: isPickup ? 'Siap Diambil' : 'Siap Diantar',
      desc: isPickup
        ? 'Makanan sudah ready, silakan diambil sesuai jadwal.'
        : 'Estimasi tiba ±10 menit, menyesuaikan jarak.',
    },
    { key: 'selesai', label: 'Selesai', desc: 'Pesanan diterima & transaksi selesai' },
  ]
}

function orderRank(status) {
  if (status === 'terkonfirmasi') return 1
  if (status === 'diproses') return 2
  if (status === 'siap') return 3
  if (status === 'selesai') return 4
  return 0
}

export default function Preorder() {
  const { trackingToken: routeTrackingToken } = useParams()
  const navigate = useNavigate()

  // Active batch & menu state
  const [batch, setBatch] = useState(null)
  const [isOpen, setIsOpen] = useState(false)
  const [menus, setMenus] = useState([])
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState('')

  // Catalog & cart state
  const [kategori, setKategori] = useState('Semua')
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState({})
  const [checkoutOpen, setCheckoutOpen] = useState(false)

  // Checkout form state
  const [namaCustomer, setNamaCustomer] = useState('')
  const [noWhatsapp, setNoWhatsapp] = useState('')
  const [metodePengambilan, setMetodePengambilan] = useState('delivery')
  const [metodePembayaran, setMetodePembayaran] = useState('QRIS')
  const [catatan, setCatatan] = useState('')
  const [lokasiLat, setLokasiLat] = useState(null)
  const [lokasiLng, setLokasiLng] = useState(null)
  const [lokasiMapsUrl, setLokasiMapsUrl] = useState('')
  const [lokasiPatokan, setLokasiPatokan] = useState('')
  const [locatingGps, setLocatingGps] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const requestIdRef = useRef(createRequestId())

  // Order status & proof upload state
  const [activeOrder, setActiveOrder] = useState(null)
  const [uploadingProof, setUploadingProof] = useState(false)
  const [deletingProof, setDeletingProof] = useState(false)
  const [poHistory, setPoHistory] = useState(() => readPoHistory())
  const [historyOpen, setHistoryOpen] = useState(false)
  const proofInputRef = useRef(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setPageError('')

    if (routeTrackingToken) {
      fetchPublicPreorderOrder(routeTrackingToken)
        .then(res => {
          if (!active) return
          setActiveOrder(res.data)
        })
        .catch(err => { if (active) setPageError(err.message || 'Pesanan Pre-Order tidak ditemukan.') })
        .finally(() => { if (active) setLoading(false) })
      return () => { active = false }
    }

    fetchActivePreorder()
      .then(res => {
        if (!active) return
        setBatch(res.batch || null)
        setIsOpen(Boolean(res.is_open))
        setMenus(res.menus || [])
      })
      .catch(err => { if (active) setPageError(err.message || 'Gagal memuat halaman Pre-Order.') })
      .finally(() => { if (active) setLoading(false) })

    return () => { active = false }
  }, [routeTrackingToken])

  // Auto-poll active order status every 8s
  useEffect(() => {
    if (!activeOrder?.tracking_token) return
    if (['selesai', 'dibatalkan'].includes(activeOrder.order_status)) return
    const timer = setInterval(async () => {
      if (document.hidden) return
      try {
        const res = await fetchPublicPreorderOrder(activeOrder.tracking_token)
        if (res?.data) {
          setActiveOrder(prev => {
            if (prev && prev.payment_status !== 'lunas' && res.data.payment_status === 'lunas') {
              toast.success('Pembayaran kamu sudah dikonfirmasi lunas!')
            }
            return res.data
          })
        }
      } catch {}
    }, 8000)
    return () => clearInterval(timer)
  }, [activeOrder?.tracking_token, activeOrder?.order_status])

  const categories = useMemo(() => {
    const unique = [...new Set(menus.map(m => m.kategori || 'Lainnya'))]
    return ['Semua', ...unique]
  }, [menus])

  const filteredMenus = useMemo(() => {
    const q = search.trim().toLowerCase()
    return menus.filter(m => {
      if (kategori !== 'Semua' && (m.kategori || 'Lainnya') !== kategori) return false
      if (q && !m.nama.toLowerCase().includes(q)) return false
      return true
    })
  }, [menus, kategori, search])

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([menuId, qty]) => {
        const menu = menus.find(m => m.id === menuId)
        if (!menu) return null
        return { menu, qty, subtotal: menu.harga_jual * qty }
      })
      .filter(Boolean)
  }, [cart, menus])

  const cartCount = useMemo(() => cartItems.reduce((s, i) => s + i.qty, 0), [cartItems])
  const cartTotal = useMemo(() => cartItems.reduce((s, i) => s + i.subtotal, 0), [cartItems])

  const updateQty = (menuId, delta) => {
    setCart(prev => {
      const next = (prev[menuId] || 0) + delta
      if (next <= 0) {
        const copy = { ...prev }
        delete copy[menuId]
        return copy
      }
      if (next > 99) return prev
      return { ...prev, [menuId]: next }
    })
  }

  const handleCaptureGps = () => {
    if (!navigator?.geolocation) {
      return toast.error('Browser tidak mendukung GPS. Kamu bisa tempel link Google Maps di kolom bawah.')
    }
    setLocatingGps(true)
    navigator.geolocation.getCurrentPosition(
      pos => {
        const lat = Number(pos.coords.latitude.toFixed(7))
        const lng = Number(pos.coords.longitude.toFixed(7))
        setLokasiLat(lat)
        setLokasiLng(lng)
        setLokasiMapsUrl(buildGoogleMapsDirectionsUrl(lat, lng))
        setLocatingGps(false)
        toast.success('Lokasi GPS berhasil diambil!')
      },
      err => {
        setLocatingGps(false)
        if (err?.code === 1) {
          toast.error('Izin lokasi ditolak. Aktifkan izin lokasi browser atau tempel link Google Maps.')
        } else {
          toast.error('Gagal membaca GPS. Coba lagi atau tempel link Google Maps di kolom bawah.')
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    )
  }

  const handleMapsLinkChange = (value) => {
    setLokasiMapsUrl(value)
    const parsed = parseGoogleMapsCoords(value)
    if (parsed) {
      setLokasiLat(parsed.lat)
      setLokasiLng(parsed.lng)
    } else if (!value.trim()) {
      setLokasiLat(null)
      setLokasiLng(null)
    }
  }

  const handleCheckout = async (e) => {
    e.preventDefault()
    if (submitting) return
    if (!namaCustomer.trim()) return toast.error('Nama pemesan wajib diisi')
    if (noWhatsapp.replace(/\D/g, '').length < 8) return toast.error('Masukkan nomor WhatsApp yang valid (minimal 8 digit)')
    if (!cartItems.length) return toast.error('Pilih minimal 1 menu')

    setSubmitting(true)
    try {
      const res = await createPublicPreorder({
        request_id: requestIdRef.current,
        batch_id: batch?.id,
        nama_customer: namaCustomer.trim(),
        no_whatsapp: noWhatsapp.trim(),
        metode_pengambilan: metodePengambilan,
        lokasi_lat: metodePengambilan === 'delivery' ? lokasiLat : null,
        lokasi_lng: metodePengambilan === 'delivery' ? lokasiLng : null,
        lokasi_maps_url: metodePengambilan === 'delivery' ? (lokasiMapsUrl.trim() || null) : null,
        lokasi_patokan: metodePengambilan === 'delivery' ? (lokasiPatokan.trim() || null) : null,
        metode_pembayaran: metodePembayaran,
        catatan: catatan.trim() || null,
        items: cartItems.map(i => ({ menu_id: i.menu.id, qty: i.qty })),
      })

      const created = res.data
      setActiveOrder(created)
      setCheckoutOpen(false)
      setCart({})
      setCatatan('')
      setLokasiLat(null)
      setLokasiLng(null)
      setLokasiMapsUrl('')
      setLokasiPatokan('')
      requestIdRef.current = createRequestId()
      setPoHistory(savePoToHistory(created))
      navigate(`/preorder/status/${encodeURIComponent(created.tracking_token)}`, { replace: true })
      toast.success(
        metodePembayaran === 'QRIS'
          ? `Pre-Order ${created.kode_singkat} dibuat! Silakan bayar via QRIS & unggah bukti.`
          : `Pre-Order ${created.kode_singkat} diterima! Pembayaran dilakukan saat COD.`
      )
    } catch (err) {
      toast.error(err.message || 'Gagal mengirim Pre-Order')
    } finally {
      setSubmitting(false)
    }
  }

  const handleProofFileChange = async (e) => {
    const file = e.target.files?.[0]
    if (!file || !activeOrder?.tracking_token) return
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      return toast.error('Format file harus JPG, PNG, atau WEBP')
    }
    if (file.size > 2 * 1024 * 1024) {
      return toast.error('Ukuran foto maksimal 2 MB')
    }

    setUploadingProof(true)
    try {
      const res = await uploadPreorderProof(activeOrder.tracking_token, file)
      setActiveOrder(res.data)
      toast.success('Bukti transfer berhasil diunggah! Menunggu verifikasi kasir.')
    } catch (err) {
      toast.error(err.message || 'Gagal mengunggah bukti transfer')
    } finally {
      setUploadingProof(false)
      if (proofInputRef.current) proofInputRef.current.value = ''
    }
  }

  const handleDeleteProof = async () => {
    if (!activeOrder?.tracking_token || !activeOrder?.bukti_bayar_url || deletingProof) return
    if (!window.confirm('Hapus foto bukti pembayaran ini agar kamu bisa mengunggah foto yang benar?')) return
    setDeletingProof(true)
    try {
      const res = await deletePreorderProof(activeOrder.tracking_token)
      setActiveOrder(res.data)
      toast.success('Foto bukti pembayaran dihapus. Silakan unggah foto yang benar.')
    } catch (err) {
      toast.error(err.message || 'Gagal menghapus foto bukti pembayaran')
    } finally {
      setDeletingProof(false)
    }
  }

  const handleManualRefresh = async () => {
    if (!activeOrder?.tracking_token) return
    try {
      const res = await fetchPublicPreorderOrder(activeOrder.tracking_token)
      setActiveOrder(res.data)
      toast.success('Status pesanan diperbarui')
    } catch (err) {
      toast.error(err.message || 'Gagal memperbarui status')
    }
  }

  // Hanya tampilkan riwayat pesanan milik batch yang sedang aktif (agar tidak bercampur dengan kloter lama)
  const currentBatchId = activeOrder?.batch_id || activeOrder?.batch?.id || batch?.id || null
  const visibleHistory = useMemo(() => {
    if (!currentBatchId) return []
    return poHistory.filter(item => item.batchId && item.batchId === currentBatchId)
  }, [poHistory, currentBatchId])

  const openSavedOrder = (item) => {
    setHistoryOpen(false)
    navigate(`/preorder/status/${encodeURIComponent(item.trackingToken)}`)
  }

  const handleHistoryButtonClick = () => {
    if (visibleHistory.length === 1) {
      openSavedOrder(visibleHistory[0])
    } else if (visibleHistory.length > 1) {
      setHistoryOpen(true)
    }
  }

  const renderHistoryModal = () => historyOpen && (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="w-full max-w-md bg-white border border-gray-200 border-t-4 border-t-sage-500 max-h-[85dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between border-b border-gray-200 pb-3">
          <div>
            <p className="preorder-eyebrow text-sage-600">Riwayat Di Kloter Ini</p>
            <h2 className="preorder-display-sm text-gray-900 mt-1">Pesanan Saya ({visibleHistory.length})</h2>
          </div>
          <button
            type="button"
            onClick={() => setHistoryOpen(false)}
            className="p-1.5 border border-gray-200 hover:bg-gray-100 text-gray-500"
          >
            <X size={16} />
          </button>
        </div>

        <div className="divide-y divide-gray-100 border border-gray-200">
          {visibleHistory.map(item => (
            <button
              key={item.trackingToken}
              type="button"
              onClick={() => openSavedOrder(item)}
              className="w-full p-3.5 text-left hover:bg-sage-50 transition-colors flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="font-bold text-gray-900 text-sm">
                  {item.kodeSingkat || 'Pre-Order'}
                  {item.metodePembayaran && (
                    <span className="ml-2 px-1.5 py-0.5 text-[10px] border border-sage-200 bg-sage-50 text-sage-700 preorder-mono uppercase">
                      {item.metodePembayaran}
                    </span>
                  )}
                </p>
                {item.batchJudul && <p className="text-xs text-gray-500 truncate mt-0.5">{item.batchJudul}</p>}
                {item.savedAt && (
                  <p className="text-[11px] text-gray-400 preorder-mono mt-0.5">
                    {formatDateTimeShort(new Date(item.savedAt).toISOString())}
                  </p>
                )}
              </div>
              <div className="text-right flex-shrink-0">
                {item.totalOmset > 0 && <p className="text-sm font-bold text-sage-700">{formatRupiah(item.totalOmset)}</p>}
                <p className="text-[11px] text-gray-500 preorder-mono">Buka →</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  )

  // ===================== LOADING =====================
  if (loading) {
    return (
      <div className="preorder-page flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <img src={logo} alt="99Foods" className="w-16 h-16 object-contain mx-auto" />
          <p className="preorder-eyebrow text-gray-500">Memuat halaman Pre-Order...</p>
        </div>
      </div>
    )
  }

  // ===================== ERROR =====================
  if (pageError) {
    return (
      <div className="preorder-page flex items-center justify-center p-6">
        <div className="preorder-card preorder-card--accent max-w-md w-full p-6 space-y-4">
          <p className="preorder-eyebrow text-red-600 flex items-center gap-1.5">
            <AlertTriangle size={14} /> Halaman Tidak Tersedia
          </p>
          <p className="text-sm text-gray-600 preorder-mono">{pageError}</p>
          <Link to="/preorder" className="preorder-btn preorder-btn--primary w-full">
            Kembali ke Pre-Order
          </Link>
        </div>
      </div>
    )
  }

  // ===================== VIEW B: STATUS & UPLOAD BUKTI QRIS =====================
  if (activeOrder) {
    const isQris = activeOrder.metode_pembayaran === 'QRIS'
    const isCod = activeOrder.metode_pembayaran === 'COD'
    const isCanceled = activeOrder.order_status === 'dibatalkan'
    const isPaid = activeOrder.payment_status === 'lunas'
    const isWaitingVerify = activeOrder.payment_status === 'menunggu_verifikasi'
    const rank = orderRank(activeOrder.order_status)

    return (
      <div className="preorder-page">
        <header className="preorder-header">
          <div className="preorder-header-inner">
            <Link to="/preorder" onClick={() => setActiveOrder(null)} className="preorder-brand">
              <img src={logo} alt="99Foods" />
              <span>99Foods<span className="preorder-brand-tagline"><b>|</b> Pre-Order</span></span>
            </Link>
            <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
              {visibleHistory.length > 1 && (
                <button type="button" onClick={() => setHistoryOpen(true)} className="preorder-btn preorder-btn--outline preorder-btn--sm">
                  Pesanan ({visibleHistory.length})
                </button>
              )}
              <button type="button" onClick={handleManualRefresh} className="preorder-btn preorder-btn--outline preorder-btn--sm">
                <RefreshCw size={12} /> Cek Status
              </button>
            </div>
          </div>
        </header>

        <main className="preorder-main preorder-main--narrow">
          {/* Batch Ready & Delivery Info */}
          {activeOrder.batch && (
            <section className="preorder-card preorder-card--accent p-4 sm:p-5 flex flex-col gap-1.5">
              <p className="preorder-eyebrow text-sage-600">{activeOrder.batch.judul}</p>
              <p className="text-sm font-semibold text-gray-800 flex items-start gap-2">
                <CalendarClock size={16} className="text-sage-600 flex-shrink-0 mt-0.5" />
                <span>Pengantaran & Ready: {formatReadyWindow(activeOrder.batch.ready_mulai, activeOrder.batch.ready_selesai)}</span>
              </p>
              {activeOrder.metode_pengambilan === 'delivery' && (
                <p className="text-xs text-gray-500 preorder-mono leading-relaxed">
                  Pengantaran dilakukan serentak pada {formatDeliveryDay(activeOrder.batch.ready_mulai)}, berurutan mulai dari lokasi terdekat terlebih dahulu.
                </p>
              )}
            </section>
          )}

          {/* 1. CANCELED */}
          {isCanceled && (
            <section className="preorder-card p-4 sm:p-6 border-l-4 border-l-red-500 space-y-2">
              <p className="preorder-eyebrow text-red-600">Status Pesanan</p>
              <h1 className="preorder-display-sm text-gray-900">Pesanan Dibatalkan</h1>
              <p className="text-sm text-gray-600 preorder-mono">
                {activeOrder.cancel_reason || 'Pesanan Pre-Order ini dibatalkan.'}
              </p>
            </section>
          )}

          {/* 2. QRIS UNPAID / WAITING VERIFICATION */}
          {!isCanceled && isQris && !isPaid && (
            <section className="preorder-card p-4 sm:p-6 border-t-2 border-t-sage-500 space-y-4 sm:space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-gray-100 pb-4">
                <div className="min-w-0">
                  <p className="preorder-eyebrow text-sage-600">
                    {isWaitingVerify ? 'Bukti Terkirim • Menunggu Verifikasi Kasir' : 'Pembayaran QRIS • 99 FOODS QR'}
                  </p>
                  <h1 className="preorder-display-sm text-gray-900 mt-1">{activeOrder.kode_singkat}</h1>
                </div>
                <div className="text-left sm:text-right flex-shrink-0">
                  <p className="preorder-eyebrow text-gray-400">Nominal Persis</p>
                  <p className="preorder-display-sm text-sage-700">{formatRupiah(activeOrder.total_omset)}</p>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(String(Math.round(activeOrder.total_omset)))
                      toast.success('Nominal pembayaran disalin')
                    }}
                    className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-sage-700 hover:underline preorder-mono"
                  >
                    <Copy size={12} /> Salin Nominal
                  </button>
                </div>
              </div>

              {/* Official Static QRIS 99 FOODS QR */}
              <div className="border border-gray-200 bg-stone-50 p-3.5 sm:p-4 text-center space-y-3">
                <img
                  src={qrisStaticImage}
                  alt="QRIS Statis 99 FOODS QR (BNI Merchant)"
                  className="mx-auto w-full max-w-[280px] sm:max-w-[320px] max-h-80 bg-white p-2 border border-gray-100 object-contain"
                />
                <a
                  href={qrisStaticImage}
                  download={`QRIS-99Foods-${activeOrder.kode_singkat}.jpg`}
                  className="preorder-btn preorder-btn--dark preorder-btn--wrap"
                >
                  <Download size={13} /> Simpan Gambar QRIS
                </a>
              </div>

              {/* Proof Upload */}
              <div className="border border-sage-200 bg-sage-50 p-3.5 sm:p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <FileImage size={18} className="text-sage-700 mt-0.5 flex-shrink-0" />
                  <div className="min-w-0">
                    <p className="preorder-eyebrow text-sage-800">
                      {activeOrder.bukti_bayar_url ? 'Bukti Transfer Sudah Diunggah' : 'Unggah Bukti Transfer QRIS'}
                    </p>
                    <p className="text-xs text-gray-600 mt-1 preorder-mono leading-relaxed">
                      {activeOrder.bukti_bayar_url
                        ? 'Kasir 99Foods akan mengecek notifikasi BNI Merchant dan mengonfirmasi pesananmu.'
                        : 'Setelah transfer nominal persis via m-banking / e-wallet, unggah screenshot bukti bayar (JPG/PNG/WEBP, maks. 2 MB).'}
                    </p>
                  </div>
                </div>

                {activeOrder.bukti_bayar_url && (
                  <div className="bg-white p-2 border border-sage-200">
                    <img
                      src={activeOrder.bukti_bayar_url}
                      alt="Bukti pembayaran QRIS"
                      className="mx-auto max-h-60 max-w-full object-contain"
                    />
                  </div>
                )}

                <input
                  ref={proofInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleProofFileChange}
                  className="hidden"
                />
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={uploadingProof || deletingProof}
                    onClick={() => proofInputRef.current?.click()}
                    className="preorder-btn preorder-btn--primary preorder-btn--wrap flex-1"
                  >
                    <Upload size={14} className="flex-shrink-0" />
                    {uploadingProof
                      ? 'Mengunggah Bukti...'
                      : activeOrder.bukti_bayar_url
                        ? 'Ganti Foto Bukti'
                        : 'Pilih & Unggah Bukti Transfer'}
                  </button>
                  {activeOrder.bukti_bayar_url && (
                    <button
                      type="button"
                      disabled={uploadingProof || deletingProof}
                      onClick={handleDeleteProof}
                      className="preorder-btn preorder-btn--outline preorder-btn--wrap text-red-600 border-red-300 hover:bg-red-50 sm:w-auto"
                    >
                      <Trash2 size={14} className="flex-shrink-0" />
                      {deletingProof ? 'Menghapus...' : 'Hapus Foto'}
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 3. COD CONFIRMED OR QRIS PAID — PROGRESS TRACKER */}
          {!isCanceled && (isCod || isPaid) && (
            <section className="preorder-card p-4 sm:p-6 border-t-2 border-t-sage-500 space-y-4 sm:space-y-5">
              <div className="space-y-1.5">
                <p className="preorder-eyebrow text-sage-600 flex items-center gap-1.5">
                  {activeOrder.order_status === 'selesai' ? <CheckCircle2 size={14} /> : <ChefHat size={14} />}
                  {activeOrder.kode_singkat} • {isPaid ? `Pembayaran Lunas (${activeOrder.metode_pembayaran})` : 'Terkonfirmasi (COD)'}
                </p>
                <h1 className="preorder-display-sm text-gray-900">
                  {activeOrder.order_status === 'terkonfirmasi' && 'Pesanan Pre-Order Diterima'}
                  {activeOrder.order_status === 'diproses' && 'Pesanan Sedang Dimasak'}
                  {activeOrder.order_status === 'siap' && (activeOrder.metode_pengambilan === 'pickup' ? 'Pesanan Siap Diambil' : 'Pesanan Siap Diantar')}
                  {activeOrder.order_status === 'selesai' && 'Pesanan Selesai — Terima Kasih'}
                </h1>
                {isCod && !isPaid && (
                  <p className="text-xs text-gray-600 bg-sage-50 border border-sage-200 p-3 mt-2 preorder-mono leading-relaxed">
                    Siapkan tunai <strong>{formatRupiah(activeOrder.total_omset)}</strong> saat makanan {activeOrder.metode_pengambilan === 'pickup' ? 'diambil' : 'diantar'}. Tim 99Foods akan menghubungi WhatsApp kamu ({activeOrder.no_whatsapp}) untuk koordinasi lebih lanjut.
                  </p>
                )}
              </div>

              <div className="space-y-3 pt-2 border-t border-gray-100">
                {getProgressSteps(activeOrder.metode_pengambilan).map((step, idx) => {
                  const done = rank >= idx + 1
                  return (
                    <div key={step.key} className="flex items-start gap-3">
                      <div className={`w-6 h-6 flex items-center justify-center flex-shrink-0 text-xs font-bold preorder-mono border ${
                        done ? 'bg-sage-500 border-sage-500 text-white' : 'bg-white border-gray-300 text-gray-400'
                      }`}>
                        {done ? '✓' : idx + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-semibold ${done ? 'text-gray-900' : 'text-gray-400'}`}>{step.label}</p>
                        <p className="text-xs text-gray-500 preorder-mono">{step.desc}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {/* Receipt Summary */}
          <section className="preorder-card p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
              <h2 className="preorder-eyebrow text-gray-700 flex items-center gap-1.5">
                <Receipt size={14} className="text-sage-600 flex-shrink-0" /> Ringkasan Pre-Order
              </h2>
              <span className="text-[11px] sm:text-xs preorder-mono text-gray-400 break-all">{activeOrder.kode}</span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-stone-50 border border-gray-100 p-3 sm:p-3.5">
              <div className="min-w-0">
                <p className="preorder-eyebrow text-gray-400">Nama</p>
                <p className="font-semibold text-gray-800 text-sm mt-0.5 break-words">{activeOrder.nama_customer}</p>
              </div>
              <div className="min-w-0">
                <p className="preorder-eyebrow text-gray-400">WhatsApp</p>
                <p className="font-semibold text-gray-800 text-sm mt-0.5 break-all">{activeOrder.no_whatsapp}</p>
              </div>
              <div className="min-w-0">
                <p className="preorder-eyebrow text-gray-400">Pengambilan</p>
                <p className="font-semibold text-gray-800 text-sm mt-0.5">
                  {activeOrder.metode_pengambilan === 'pickup' ? 'Pickup Sendiri' : 'Diantar (Delivery)'}
                </p>
              </div>
              <div className="min-w-0">
                <p className="preorder-eyebrow text-gray-400">Pembayaran</p>
                <p className="font-semibold text-gray-800 text-sm mt-0.5">{activeOrder.metode_pembayaran}</p>
              </div>
            </div>

            <ul className="divide-y divide-gray-100 text-sm">
              {(activeOrder.items || []).map(item => (
                <li key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                  <span className="text-gray-700 min-w-0 break-words">
                    <strong className="text-gray-900">{item.jumlah_porsi}×</strong> {item.nama_menu}
                  </span>
                  <span className="font-semibold text-gray-800 flex-shrink-0">{formatRupiah(item.subtotal_omset)}</span>
                </li>
              ))}
            </ul>

            {activeOrder.catatan && (
              <p className="border-l-4 border-sage-500 bg-sage-50 px-3 py-2 text-xs text-gray-700 preorder-mono break-words">
                Tambahan / Catatan: {activeOrder.catatan}
              </p>
            )}

            {(activeOrder.lokasi_maps_url || activeOrder.lokasi_patokan) && (
              <div className="border border-sage-200 bg-sage-50 p-3 space-y-1.5 text-xs">
                <p className="preorder-eyebrow text-sage-700 flex items-center gap-1.5">
                  <MapPin size={13} /> Lokasi Pengantaran
                </p>
                {activeOrder.lokasi_patokan && (
                  <p className="text-gray-700 break-words">Patokan: <strong>{activeOrder.lokasi_patokan}</strong></p>
                )}
                {isSafeHttpUrl(activeOrder.lokasi_maps_url) && (
                  <a
                    href={activeOrder.lokasi_maps_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-sage-700 hover:underline preorder-mono"
                  >
                    <ExternalLink size={12} /> Buka Titik di Google Maps
                  </a>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-gray-200">
              <span className="preorder-eyebrow text-gray-600">Total Pembayaran</span>
              <span className="preorder-display-sm text-sage-700">{formatRupiah(activeOrder.total_omset)}</span>
            </div>
          </section>

          <Link to="/preorder" onClick={() => setActiveOrder(null)} className="preorder-btn preorder-btn--outline preorder-btn--wrap w-full">
            <ArrowLeft size={14} className="flex-shrink-0" /> Kembali ke Katalog Pre-Order
          </Link>
        </main>
        {renderHistoryModal()}
        <PublicChatbot variant="preorder" />
      </div>
    )
  }

  // ===================== VIEW A: PUBLIC PRE-ORDER CATALOG =====================
  return (
    <div className="preorder-page">
      {/* Header — identik dengan brand 99Foods tanpa shadow di belakang logo */}
      <header className="preorder-header">
        <div className="preorder-header-inner">
          <Link to="/" className="preorder-brand">
            <img src={logo} alt="99Foods" />
            <span>99Foods<span className="preorder-brand-tagline"><b>|</b> One Bite At A Time</span></span>
          </Link>

          <div className="flex items-center gap-2 flex-shrink-0">
            {visibleHistory.length > 0 && (
              <button
                type="button"
                onClick={handleHistoryButtonClick}
                className="preorder-btn preorder-btn--outline preorder-btn--sm"
              >
                Pesanan Saya {visibleHistory.length === 1 && visibleHistory[0].kodeSingkat ? `(${visibleHistory[0].kodeSingkat})` : `(${visibleHistory.length})`}
              </button>
            )}
            <Link to="/" className="preorder-btn preorder-btn--dark preorder-btn--sm preorder-btn--desktop-only">
              Beranda
            </Link>
          </div>
        </div>
      </header>

      <main className="preorder-main">
        {/* Hero Split Card — mengikuti gaya Dashboard.css (kiri putih, kanan sage solid #5c835c) */}
        {batch && isOpen ? (
          <section className="preorder-hero">
            <div className="preorder-hero-copy">
              <div>
                <p className="preorder-eyebrow text-sage-600">PRE-ORDER RESMI • OPEN ORDER</p>
                <h1 className="preorder-display text-gray-900 mt-3">{batch.judul}</h1>
              </div>
              <p className="text-sm text-gray-500 preorder-mono leading-relaxed">
                {batch.catatan || 'Pilih makanan & minuman favoritmu sesuai kloter Pre-Order ini. Pembayaran tersedia via QRIS (99 FOODS QR) atau COD.'}
              </p>
            </div>

            <div className="preorder-hero-side">
              <span className="preorder-hero-number" aria-hidden="true">99</span>
              <p className="preorder-eyebrow text-sage-100 flex items-center gap-1.5">
                <CalendarClock size={14} /> Hari Pengantaran & Ready
              </p>
              <p className="text-lg font-bold leading-snug text-white">
                {formatReadyWindow(batch.ready_mulai, batch.ready_selesai)}
              </p>
              <p className="text-xs text-sage-50 preorder-mono leading-relaxed">
                Pengantaran dilakukan serentak pada hari tersebut, berurutan mulai dari lokasi terdekat terlebih dahulu.
              </p>
              {batch.tutup_order_at && (
                <p className="text-xs text-sage-100 preorder-mono flex items-start gap-1.5 pt-2 border-t border-white/25">
                  <Clock size={12} className="mt-0.5 flex-shrink-0" />
                  <span>Batas tutup order: <span className="whitespace-nowrap">{formatDateTimeShort(batch.tutup_order_at)}</span></span>
                </p>
              )}
            </div>
          </section>
        ) : (
          <section className="preorder-card preorder-card--accent p-6 space-y-2">
            <p className="preorder-eyebrow text-sage-600">PRE-ORDER 99FOODS</p>
            <h1 className="preorder-display-sm text-gray-900">Pre-Order Sedang Tutup</h1>
            <p className="text-sm text-gray-500 preorder-mono">
              {batch
                ? `Sesi "${batch.judul}" sudah melewati batas pemesanan.`
                : 'Saat ini belum ada kloter Pre-Order yang dibuka. Pantau terus jadwal kloter berikutnya dari 99Foods.'}
            </p>
          </section>
        )}

        {/* Filter & Pencarian Menu */}
        <section className="preorder-card p-3 sm:p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="preorder-cat-tabs">
              {categories.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setKategori(cat)}
                  className={`preorder-cat-btn ${kategori === cat ? 'is-active' : ''}`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="preorder-search-wrap">
              <Search size={14} className="preorder-input-icon" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Cari menu makanan / minuman..."
                className="preorder-input preorder-input--with-icon"
              />
            </div>
          </div>
        </section>

        {/* Menu Grid */}
        {filteredMenus.length === 0 ? (
          <div className="preorder-card p-10 text-center text-sm text-gray-400 preorder-mono">
            Menu tidak ditemukan.
          </div>
        ) : (
          <div className="preorder-menu-grid">
            {filteredMenus.map(menu => {
              const qty = cart[menu.id] || 0
              return (
                <article key={menu.id} className="preorder-menu-card">
                  <div className="preorder-menu-card-body">
                    {menu.gambar_url ? (
                      <img
                        src={menu.gambar_url}
                        alt={menu.nama}
                        className="preorder-menu-thumb"
                      />
                    ) : (
                      <div className="preorder-menu-placeholder">
                        {menu.nama.slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <p className="preorder-eyebrow text-sage-600">{menu.kategori}</p>
                      <h3 className="text-base font-semibold text-gray-900 leading-snug mt-0.5">{menu.nama}</h3>
                      {menu.deskripsi && (
                        <p className="text-xs text-gray-500 mt-1 leading-relaxed">{menu.deskripsi}</p>
                      )}
                    </div>
                  </div>

                  <div className="preorder-menu-card-footer">
                    <p className="text-base font-bold text-gray-900">{formatRupiah(menu.harga_jual)}</p>

                    <div className="flex-shrink-0">
                      {!isOpen ? (
                        <span className="px-2.5 py-1.5 border border-gray-200 bg-gray-50 text-gray-400 text-[11px] preorder-mono uppercase">
                          Tutup
                        </span>
                      ) : qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => updateQty(menu.id, 1)}
                          className="preorder-btn preorder-btn--primary preorder-btn--sm"
                        >
                          <Plus size={13} /> Pesan
                        </button>
                      ) : (
                        <div className="flex items-center border border-sage-500 bg-sage-50">
                          <button
                            type="button"
                            onClick={() => updateQty(menu.id, -1)}
                            className="w-8 h-8 bg-white text-sage-700 flex items-center justify-center hover:bg-sage-100"
                            aria-label={`Kurangi ${menu.nama}`}
                          >
                            <Minus size={13} />
                          </button>
                          <span className="w-8 text-center text-sm font-bold text-gray-900 preorder-mono">{qty}</span>
                          <button
                            type="button"
                            onClick={() => updateQty(menu.id, 1)}
                            className="w-8 h-8 bg-sage-500 text-white flex items-center justify-center hover:bg-sage-600"
                            aria-label={`Tambah ${menu.nama}`}
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </main>

      {/* Sticky Bottom Cart Bar */}
      {isOpen && cartCount > 0 && (
        <div className="preorder-sticky-bar">
          <div className="preorder-sticky-inner">
            <div className="min-w-0">
              <p className="preorder-eyebrow text-gray-500">{cartCount} Porsi Dipilih</p>
              <p className="text-base sm:text-lg font-bold text-gray-900 truncate">{formatRupiah(cartTotal)}</p>
            </div>
            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="preorder-btn preorder-btn--primary preorder-btn--lg flex-shrink-0"
            >
              <ShoppingCart size={15} /> Lanjut Pre-Order
            </button>
          </div>
        </div>
      )}

      {/* Checkout Modal */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full max-w-lg bg-white border border-gray-200 border-t-4 border-t-sage-500 max-h-[92dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4 sm:space-y-5">
            <div className="flex items-start justify-between border-b border-gray-200 pb-3">
              <div className="min-w-0">
                <p className="preorder-eyebrow text-sage-600">{batch?.judul}</p>
                <h2 className="preorder-display-sm text-gray-900 mt-1">Form Pre-Order</h2>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="p-1.5 border border-gray-200 hover:bg-gray-100 text-gray-500 flex-shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCheckout} className="space-y-4">
              {/* Items */}
              <div className="space-y-2 max-h-40 overflow-y-auto pr-1 border-b border-gray-100 pb-3">
                {cartItems.map(({ menu, qty, subtotal }) => (
                  <div key={menu.id} className="flex items-center justify-between gap-2 text-sm py-1">
                    <div className="min-w-0">
                      <p className="font-medium text-gray-800 truncate">{menu.nama}</p>
                      <p className="text-xs text-gray-400 preorder-mono">{qty} × {formatRupiah(menu.harga_jual)}</p>
                    </div>
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
                      <span className="font-semibold text-gray-800 text-xs sm:text-sm">{formatRupiah(subtotal)}</span>
                      <button type="button" onClick={() => updateQty(menu.id, -1)} className="w-6 h-6 border border-gray-200 text-gray-600 flex items-center justify-center">
                        <Minus size={12} />
                      </button>
                      <button type="button" onClick={() => updateQty(menu.id, 1)} className="w-6 h-6 bg-sage-500 text-white flex items-center justify-center">
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Delivery / Pickup */}
              <div className="space-y-1.5">
                <label className="block preorder-eyebrow text-gray-600">Metode Pengambilan</label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMetodePengambilan('delivery')}
                    className={`preorder-choice ${metodePengambilan === 'delivery' ? 'is-active' : ''}`}
                  >
                    <Truck size={16} className={metodePengambilan === 'delivery' ? 'text-sage-600' : 'text-gray-400'} />
                    <p className="text-sm font-bold text-gray-900 mt-1">Diantar (Delivery)</p>
                    <p className="text-[11px] text-gray-500 preorder-mono">Share lokasi Maps + serentak dari terdekat</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetodePengambilan('pickup')}
                    className={`preorder-choice ${metodePengambilan === 'pickup' ? 'is-active' : ''}`}
                  >
                    <Store size={16} className={metodePengambilan === 'pickup' ? 'text-sage-600' : 'text-gray-400'} />
                    <p className="text-sm font-bold text-gray-900 mt-1">Pickup Sendiri</p>
                    <p className="text-[11px] text-gray-500 preorder-mono">Ambil saat jadwal ready</p>
                  </button>
                </div>
              </div>

              {/* Delivery Schedule Notice & Share Location (GPS / Google Maps) */}
              {metodePengambilan === 'delivery' && (
                <div className="border border-sage-200 bg-sage-50 p-3.5 space-y-3">
                  <div className="space-y-1">
                    <p className="preorder-eyebrow text-sage-800 flex items-center gap-1.5">
                      <Truck size={13} /> Pengantaran Serentak: {formatDeliveryDay(batch?.ready_mulai)}
                    </p>
                    <p className="text-xs text-gray-600 preorder-mono leading-relaxed">
                      Pesanan diantar serentak berurutan mulai dari lokasi terdekat terlebih dahulu. Bagikan titik lokasimu agar kurir langsung mengarahkan Google Maps ke tempatmu.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={locatingGps}
                      onClick={handleCaptureGps}
                      className="preorder-btn preorder-btn--primary preorder-btn--sm"
                    >
                      <LocateFixed size={13} />
                      {locatingGps ? 'Mencari GPS...' : lokasiLat != null ? 'Ambil Ulang Lokasi GPS' : 'Bagikan Lokasi GPS Saya'}
                    </button>
                    {isSafeHttpUrl(lokasiMapsUrl) && (
                      <a
                        href={lokasiMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="preorder-btn preorder-btn--outline preorder-btn--sm"
                      >
                        <ExternalLink size={12} /> Cek Maps
                      </a>
                    )}
                    {(lokasiLat != null || lokasiMapsUrl) && (
                      <button
                        type="button"
                        onClick={() => { setLokasiLat(null); setLokasiLng(null); setLokasiMapsUrl('') }}
                        className="text-xs text-gray-500 hover:text-red-600 underline preorder-mono ml-auto"
                      >
                        Hapus titik
                      </button>
                    )}
                  </div>

                  {lokasiLat != null && lokasiLng != null && (
                    <p className="text-xs text-sage-800 font-semibold flex items-center gap-1.5 preorder-mono">
                      <CheckCircle2 size={13} className="text-sage-600 flex-shrink-0" />
                      Titik GPS tersimpan ({lokasiLat.toFixed(5)}, {lokasiLng.toFixed(5)})
                    </p>
                  )}

                  <div>
                    <label className="block preorder-eyebrow text-gray-600 mb-1">
                      Atau Tempel Link Google Maps (Opsional)
                    </label>
                    <div className="preorder-input-wrap">
                      <MapPin size={14} className="preorder-input-icon" />
                      <input
                        type="url"
                        value={lokasiMapsUrl}
                        onChange={e => handleMapsLinkChange(e.target.value)}
                        placeholder="https://maps.app.goo.gl/..."
                        className="preorder-input preorder-input--with-icon"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block preorder-eyebrow text-gray-600 mb-1">
                      Patokan Rumah / Lokasi (Opsional)
                    </label>
                    <input
                      type="text"
                      maxLength={255}
                      value={lokasiPatokan}
                      onChange={e => setLokasiPatokan(e.target.value)}
                      placeholder="Misal: Pagar hitam sebelah masjid"
                      className="preorder-input"
                    />
                  </div>
                </div>
              )}

              {/* Nama & WhatsApp */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block preorder-eyebrow text-gray-600 mb-1">
                    Nama Pemesan <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={namaCustomer}
                    onChange={e => setNamaCustomer(e.target.value)}
                    placeholder="Contoh: Rina"
                    className="preorder-input"
                  />
                </div>
                <div>
                  <label className="block preorder-eyebrow text-gray-600 mb-1">
                    Nomor WhatsApp <span className="text-red-500">*</span>
                  </label>
                  <div className="preorder-input-wrap">
                    <Phone size={14} className="preorder-input-icon" />
                    <input
                      type="tel"
                      required
                      maxLength={20}
                      value={noWhatsapp}
                      onChange={e => setNoWhatsapp(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      className="preorder-input preorder-input--with-icon"
                    />
                  </div>
                </div>
              </div>

              {/* Tambahan / Catatan */}
              <div>
                <label className="block preorder-eyebrow text-gray-600 mb-1">
                  Tambahan / Catatan (Opsional)
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={catatan}
                  onChange={e => setCatatan(e.target.value)}
                  placeholder="Misal: Sambal pisah, pedas sedang..."
                  className="preorder-input"
                />
              </div>

              {/* Payment Method */}
              <div className="space-y-1.5">
                <label className="block preorder-eyebrow text-gray-600">Metode Pembayaran</label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMetodePembayaran('QRIS')}
                    className={`preorder-choice ${metodePembayaran === 'QRIS' ? 'is-active' : ''}`}
                  >
                    <Smartphone size={16} className={metodePembayaran === 'QRIS' ? 'text-sage-600' : 'text-gray-400'} />
                    <p className="text-sm font-bold text-gray-900 mt-1">QRIS (99 FOODS QR)</p>
                    <p className="text-[11px] text-gray-500 preorder-mono">Bayar QRIS & unggah bukti</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetodePembayaran('COD')}
                    className={`preorder-choice ${metodePembayaran === 'COD' ? 'is-active' : ''}`}
                  >
                    <Banknote size={16} className={metodePembayaran === 'COD' ? 'text-sage-600' : 'text-gray-400'} />
                    <p className="text-sm font-bold text-gray-900 mt-1">COD</p>
                    <p className="text-[11px] text-gray-500 preorder-mono">Bayar tunai saat diterima</p>
                  </button>
                </div>
              </div>

              {/* Total & Submit */}
              <div className="bg-stone-50 border border-gray-200 p-3.5 flex items-center justify-between">
                <span className="preorder-eyebrow text-gray-600">Total Pre-Order</span>
                <span className="text-lg font-bold text-gray-900">{formatRupiah(cartTotal)}</span>
              </div>

              <button type="submit" disabled={submitting || !cartItems.length} className="preorder-btn preorder-btn--primary preorder-btn--lg preorder-btn--wrap w-full">
                {submitting
                  ? 'Mengirim Pre-Order...'
                  : metodePembayaran === 'QRIS'
                    ? `Pesan & Bayar QRIS · ${formatRupiah(cartTotal)}`
                    : `Pesan COD · ${formatRupiah(cartTotal)}`}
              </button>
            </form>
          </div>
        </div>
      )}
      {renderHistoryModal()}
      <PublicChatbot variant="preorder" lifted={isOpen && cartCount > 0} />
    </div>
  )
}
