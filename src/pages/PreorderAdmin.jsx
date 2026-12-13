import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Archive, CalendarClock, Plus, Copy, ExternalLink, RefreshCw, Search, CheckCircle2,
  ChefHat, Truck, Store, Banknote, MessageCircle, Eye, Trash2,
  Edit3, XCircle, ClipboardList, Clock, FileImage, UtensilsCrossed, Download, Upload,
  MapPin, Navigation, LocateFixed, ArrowUpDown, MessageSquareText,
} from 'lucide-react'
import toast from 'react-hot-toast'
import {
  advancePreorderStatus,
  archivePreorderBatch,
  buildGoogleMapsDirectionsUrl,
  calculateDistanceKm,
  cancelPreorderOrder,
  confirmPreorderPayment,
  createPreorderBatch,
  createPreorderMenu,
  deletePreorderBatch,
  deletePreorderMenu,
  formatDistance,
  formatAutoPurgeLabel,
  formatReadyWindow,
  formatWhatsAppHref,
  importPreorderMenusFromPos,
  isSafeHttpUrl,
  listPreorderBatches,
  listPreorderMenus,
  listPreorderOrders,
  parseGoogleMapsCoords,
  updatePreorderBatch,
  updatePreorderMenu,
  uploadPreorderMenuImage,
} from '../lib/preorderApi'
import { formatRupiah } from '../utils/format'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import Input from '../components/ui/Input'
import Modal from '../components/ui/Modal'
import Badge from '../components/ui/Badge'
import ChatbotSettingsPanel from '../components/preorder/ChatbotSettingsPanel'

const STATUS_FILTERS = [
  { key: 'semua', label: 'Semua' },
  { key: 'verifikasi_qris', label: 'Perlu Verifikasi QRIS' },
  { key: 'cod_aktif', label: 'Terkonfirmasi COD' },
  { key: 'proses', label: 'Diproses / Siap' },
  { key: 'selesai', label: 'Selesai' },
  { key: 'dibatalkan', label: 'Dibatalkan' },
]

const ORDER_STATUS_META = {
  menunggu_pembayaran: { label: 'Menunggu Bayar', variant: 'yellow' },
  terkonfirmasi: { label: 'Terkonfirmasi', variant: 'blue' },
  diproses: { label: 'Sedang Dimasak', variant: 'orange' },
  siap: { label: 'Siap Antar/Ambil', variant: 'green' },
  selesai: { label: 'Selesai', variant: 'gray' },
  dibatalkan: { label: 'Dibatalkan', variant: 'red' },
}

function toDatetimeLocal(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function defaultBatchForm() {
  const start = new Date(Date.now() + 24 * 60 * 60 * 1000)
  start.setHours(10, 0, 0, 0)
  const end = new Date(start.getTime() + 5 * 60 * 60 * 1000)
  const close = new Date(start.getTime() - 12 * 60 * 60 * 1000)
  return {
    judul: '',
    ready_mulai: toDatetimeLocal(start.toISOString()),
    ready_selesai: toDatetimeLocal(end.toISOString()),
    tutup_order_at: toDatetimeLocal(close.toISOString()),
    catatan: '',
    aktif: true,
  }
}

const KITCHEN_LOC_KEY = '99foods-kitchen-location'

function readKitchenLocation() {
  try {
    const raw = JSON.parse(localStorage.getItem(KITCHEN_LOC_KEY) || 'null')
    if (raw && typeof raw.lat === 'number' && typeof raw.lng === 'number') return raw
    return null
  } catch {
    return null
  }
}

function defaultMenuForm() {
  return {
    nama: '',
    kategori: 'Pre-Order',
    harga_jual: '',
    hpp: '',
    deskripsi: '',
    gambar_url: '',
    aktif: true,
  }
}

export default function PreorderAdmin() {
  const [activeTab, setActiveTab] = useState('orders') // 'orders' | 'recap' | 'menus' | 'batches'

  // Batches & Orders
  const [batches, setBatches] = useState([])
  const [selectedBatchId, setSelectedBatchId] = useState('')
  const [orders, setOrders] = useState([])
  const [recap, setRecap] = useState(null)
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('semua')
  const [search, setSearch] = useState('')
  const [sortByNearest, setSortByNearest] = useState(false)
  const [kitchenLoc, setKitchenLoc] = useState(() => readKitchenLocation())
  const [kitchenModal, setKitchenModal] = useState(false)
  const [kitchenInput, setKitchenInput] = useState('')
  const [locatingKitchen, setLocatingKitchen] = useState(false)

  // Menu PO state
  const [poMenus, setPoMenus] = useState([])
  const [posMenus, setPosMenus] = useState([])
  const [menuSearch, setMenuSearch] = useState('')
  const [menuModal, setMenuModal] = useState(false)
  const [editingMenu, setEditingMenu] = useState(null)
  const [menuForm, setMenuForm] = useState(defaultMenuForm)
  const [savingMenu, setSavingMenu] = useState(false)
  const [uploadingMenuImg, setUploadingMenuImg] = useState(false)
  const menuImgInputRef = useRef(null)

  const [importModal, setImportModal] = useState(false)
  const [importSearch, setImportSearch] = useState('')
  const [selectedImportIds, setSelectedImportIds] = useState([])
  const [importingMenus, setImportingMenus] = useState(false)

  // Modals & busy state
  const [busyId, setBusyId] = useState(null)
  const [batchModal, setBatchModal] = useState(false)
  const [editingBatch, setEditingBatch] = useState(null)
  const [batchForm, setBatchForm] = useState(defaultBatchForm)
  const [savingBatch, setSavingBatch] = useState(false)

  const [confirmModalOrder, setConfirmModalOrder] = useState(null)
  const [paymentRef, setPaymentRef] = useState('')
  const [qrisVerified, setQrisVerified] = useState(false)

  const [proofZoomUrl, setProofZoomUrl] = useState('')
  const [cancelModalOrder, setCancelModalOrder] = useState(null)
  const [cancelReason, setCancelReason] = useState('')

  const preorderPublicPath = '/preorder'
  const preorderPublicUrl = `${window.location.origin}${preorderPublicPath}`

  const loadBatchesAndOrders = async ({ silent = false, targetBatchId } = {}) => {
    if (!silent) setLoading(true)
    try {
      const bRes = await listPreorderBatches()
      const list = bRes.data || []
      setBatches(list)

      let nextBatch = targetBatchId ?? selectedBatchId
      if (!nextBatch) {
        const active = list.find(b => b.aktif) || list[0]
        nextBatch = active ? active.id : 'semua'
        setSelectedBatchId(nextBatch)
      }

      const oRes = await listPreorderOrders(nextBatch || 'semua')
      setOrders(oRes.data || [])
      setRecap(oRes.recap || null)
    } catch (err) {
      if (!silent) toast.error(err.message || 'Gagal memuat data Pre-Order')
    } finally {
      if (!silent) setLoading(false)
    }
  }

  const loadPoMenus = async ({ silent = false } = {}) => {
    try {
      const res = await listPreorderMenus()
      setPoMenus(res.data || [])
      setPosMenus(res.pos_menus || [])
    } catch (err) {
      if (!silent) toast.error(err.message || 'Gagal memuat daftar menu PO')
    }
  }

  useEffect(() => {
    loadBatchesAndOrders()
    loadPoMenus({ silent: true })
  }, [])

  useEffect(() => {
    if (!selectedBatchId) return
    listPreorderOrders(selectedBatchId)
      .then(res => {
        setOrders(res.data || [])
        setRecap(res.recap || null)
      })
      .catch(err => toast.error(err.message || 'Gagal memuat pesanan batch'))
  }, [selectedBatchId])

  const qrisVerifyCount = useMemo(
    () => orders.filter(o => o.metode_pembayaran === 'QRIS' && o.payment_status !== 'lunas' && o.order_status !== 'dibatalkan').length,
    [orders]
  )

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = orders.filter(o => {
      if (statusFilter === 'verifikasi_qris' && !(o.metode_pembayaran === 'QRIS' && o.payment_status !== 'lunas' && o.order_status !== 'dibatalkan')) return false
      if (statusFilter === 'cod_aktif' && !(o.metode_pembayaran === 'COD' && o.payment_status !== 'lunas' && o.order_status !== 'dibatalkan')) return false
      if (statusFilter === 'proses' && !['diproses', 'siap'].includes(o.order_status)) return false
      if (statusFilter === 'selesai' && o.order_status !== 'selesai') return false
      if (statusFilter === 'dibatalkan' && o.order_status !== 'dibatalkan') return false
      if (q) {
        const hay = `${o.kode_singkat || ''} ${o.kode || ''} ${o.nama_customer || ''} ${o.no_whatsapp || ''} ${o.lokasi_patokan || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    }).map(o => {
      const distanceKm = (kitchenLoc && o.metode_pengambilan === 'delivery' && o.lokasi_lat != null && o.lokasi_lng != null)
        ? calculateDistanceKm(kitchenLoc.lat, kitchenLoc.lng, o.lokasi_lat, o.lokasi_lng)
        : null
      return { ...o, _distanceKm: distanceKm }
    })

    if (sortByNearest && kitchenLoc) {
      list.sort((a, b) => {
        const da = a._distanceKm ?? Number.POSITIVE_INFINITY
        const db = b._distanceKm ?? Number.POSITIVE_INFINITY
        if (da !== db) return da - db
        return String(a.kode_singkat || '').localeCompare(String(b.kode_singkat || ''))
      })
    }
    return list
  }, [orders, statusFilter, search, sortByNearest, kitchenLoc])

  const saveKitchenCoords = (lat, lng) => {
    const next = { lat: Number(lat.toFixed(7)), lng: Number(lng.toFixed(7)) }
    setKitchenLoc(next)
    try { localStorage.setItem(KITCHEN_LOC_KEY, JSON.stringify(next)) } catch {}
    toast.success('Lokasi Dapur 99Foods disimpan! Estimasi jarak & urutan terdekat aktif.')
  }

  const handleDetectKitchenGps = () => {
    if (!navigator?.geolocation) return toast.error('Browser tidak mendukung GPS')
    setLocatingKitchen(true)
    navigator.geolocation.getCurrentPosition(
      pos => {
        saveKitchenCoords(pos.coords.latitude, pos.coords.longitude)
        setLocatingKitchen(false)
        setKitchenModal(false)
      },
      () => {
        setLocatingKitchen(false)
        toast.error('Gagal mengambil GPS. Kamu bisa tempel koordinat atau link Google Maps dapur.')
      },
      { enableHighAccuracy: true, timeout: 12000 }
    )
  }

  const handleSaveKitchenManual = (e) => {
    e.preventDefault()
    const parsed = parseGoogleMapsCoords(kitchenInput)
    if (!parsed) {
      return toast.error('Format tidak dikenali. Tempel link Google Maps yang berisi koordinat atau ketik lat,lng (misal: -2.976074, 104.775431)')
    }
    saveKitchenCoords(parsed.lat, parsed.lng)
    setKitchenInput('')
    setKitchenModal(false)
  }

  const selectedBatchObj = useMemo(
    () => batches.find(b => b.id === selectedBatchId) || null,
    [batches, selectedBatchId]
  )

  const filteredPoMenus = useMemo(() => {
    const q = menuSearch.trim().toLowerCase()
    if (!q) return poMenus
    return poMenus.filter(m =>
      `${m.nama || ''} ${m.kategori || ''} ${m.deskripsi || ''}`.toLowerCase().includes(q)
    )
  }, [poMenus, menuSearch])

  const importedSourceIds = useMemo(
    () => new Set(poMenus.map(m => m.source_menu_id).filter(Boolean)),
    [poMenus]
  )

  const filteredPosMenusForImport = useMemo(() => {
    const q = importSearch.trim().toLowerCase()
    return posMenus.filter(m => !q || `${m.nama} ${m.kategori}`.toLowerCase().includes(q))
  }, [posMenus, importSearch])

  // Menu PO CRUD
  const openCreateMenu = () => {
    setEditingMenu(null)
    setMenuForm(defaultMenuForm())
    setMenuModal(true)
  }

  const openEditMenu = (menu) => {
    setEditingMenu(menu)
    setMenuForm({
      nama: menu.nama || '',
      kategori: menu.kategori || 'Pre-Order',
      harga_jual: menu.harga_jual ?? '',
      hpp: menu.hpp ?? '',
      deskripsi: menu.deskripsi || '',
      gambar_url: menu.gambar_url || '',
      aktif: Boolean(menu.aktif),
    })
    setMenuModal(true)
  }

  const handleMenuImageUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      return toast.error('Format foto harus JPG, PNG, atau WEBP')
    }
    if (file.size > 2 * 1024 * 1024) {
      return toast.error('Ukuran foto maksimal 2 MB')
    }
    setUploadingMenuImg(true)
    try {
      const res = await uploadPreorderMenuImage(file)
      setMenuForm(f => ({ ...f, gambar_url: res.url }))
      toast.success('Foto menu PO diunggah')
    } catch (err) {
      toast.error(err.message || 'Gagal mengunggah foto menu')
    } finally {
      setUploadingMenuImg(false)
      if (menuImgInputRef.current) menuImgInputRef.current.value = ''
    }
  }

  const handleSaveMenu = async (e) => {
    e.preventDefault()
    if (!menuForm.nama.trim()) return toast.error('Nama menu PO wajib diisi')
    if (menuForm.harga_jual === '' || Number(menuForm.harga_jual) < 0) return toast.error('Harga jual wajib diisi')

    setSavingMenu(true)
    try {
      const payload = {
        nama: menuForm.nama.trim(),
        kategori: (menuForm.kategori || 'Pre-Order').trim(),
        harga_jual: Number(menuForm.harga_jual),
        hpp: menuForm.hpp === '' ? 0 : Number(menuForm.hpp),
        deskripsi: menuForm.deskripsi.trim() || null,
        gambar_url: menuForm.gambar_url || null,
        aktif: Boolean(menuForm.aktif),
      }
      if (editingMenu) {
        await updatePreorderMenu(editingMenu.id, payload)
        toast.success(`Menu PO "${payload.nama}" diperbarui`)
      } else {
        await createPreorderMenu(payload)
        toast.success(`Menu PO "${payload.nama}" ditambahkan`)
      }
      setMenuModal(false)
      await loadPoMenus({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan menu PO')
    } finally {
      setSavingMenu(false)
    }
  }

  const handleToggleMenuActive = async (menu) => {
    setBusyId(menu.id)
    try {
      await updatePreorderMenu(menu.id, { aktif: !menu.aktif })
      toast.success(!menu.aktif ? `"${menu.nama}" tampil di /preorder` : `"${menu.nama}" disembunyikan dari /preorder`)
      await loadPoMenus({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Gagal mengubah status menu')
    } finally {
      setBusyId(null)
    }
  }

  const handleDeleteMenu = async (menu) => {
    if (!window.confirm(`Hapus "${menu.nama}" dari daftar Menu PO?`)) return
    setBusyId(menu.id)
    try {
      await deletePreorderMenu(menu.id)
      toast.success(`"${menu.nama}" dihapus dari Menu PO`)
      await loadPoMenus({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Gagal menghapus menu PO')
    } finally {
      setBusyId(null)
    }
  }

  const openImportModal = async () => {
    setImportSearch('')
    setSelectedImportIds([])
    setImportModal(true)
    await loadPoMenus({ silent: true })
  }

  const toggleImportSelection = (id) => {
    setSelectedImportIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const handleImportMenus = async () => {
    if (!selectedImportIds.length || importingMenus) return
    setImportingMenus(true)
    try {
      const res = await importPreorderMenusFromPos(selectedImportIds)
      toast.success(`${res.imported_count || selectedImportIds.length} menu berhasil diimpor ke Daftar Menu PO`)
      setImportModal(false)
      await loadPoMenus({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Gagal mengimpor menu')
    } finally {
      setImportingMenus(false)
    }
  }

  // Batch CRUD
  const openCreateBatch = () => {
    setEditingBatch(null)
    setBatchForm(defaultBatchForm())
    setBatchModal(true)
  }

  const openEditBatch = (batch) => {
    setEditingBatch(batch)
    setBatchForm({
      judul: batch.judul || '',
      ready_mulai: toDatetimeLocal(batch.ready_mulai),
      ready_selesai: toDatetimeLocal(batch.ready_selesai),
      tutup_order_at: toDatetimeLocal(batch.tutup_order_at),
      catatan: batch.catatan || '',
      aktif: Boolean(batch.aktif),
    })
    setBatchModal(true)
  }

  const handleSaveBatch = async (e) => {
    e.preventDefault()
    if (!batchForm.judul.trim()) return toast.error('Judul batch wajib diisi')
    if (!batchForm.ready_mulai || !batchForm.ready_selesai) return toast.error('Jadwal ready mulai dan selesai wajib diisi')
    if (new Date(batchForm.ready_selesai) <= new Date(batchForm.ready_mulai)) {
      return toast.error('Waktu ready selesai harus setelah waktu ready mulai')
    }

    setSavingBatch(true)
    try {
      const payload = {
        judul: batchForm.judul.trim(),
        ready_mulai: batchForm.ready_mulai,
        ready_selesai: batchForm.ready_selesai,
        tutup_order_at: batchForm.tutup_order_at || null,
        catatan: batchForm.catatan.trim() || null,
        aktif: Boolean(batchForm.aktif),
      }
      let saved
      if (editingBatch) {
        saved = (await updatePreorderBatch(editingBatch.id, payload)).data
        toast.success(`Batch "${saved.judul}" diperbarui`)
      } else {
        saved = (await createPreorderBatch(payload)).data
        toast.success(`Batch "${saved.judul}" berhasil dibuat`)
      }
      setBatchModal(false)
      await loadBatchesAndOrders({ silent: true, targetBatchId: saved?.id })
      if (saved?.id) setSelectedBatchId(saved.id)
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan batch')
    } finally {
      setSavingBatch(false)
    }
  }

  const handleToggleBatchActive = async (batch) => {
    setBusyId(batch.id)
    try {
      await updatePreorderBatch(batch.id, { aktif: !batch.aktif })
      toast.success(!batch.aktif ? `Batch "${batch.judul}" sekarang AKTIF di /preorder` : `Batch "${batch.judul}" ditutup`)
      await loadBatchesAndOrders({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Gagal mengubah status batch')
    } finally {
      setBusyId(null)
    }
  }

  const handleArchiveBatch = async (batch) => {
    if (!window.confirm(`Selesaikan & arsipkan "${batch.judul}" ke History PO sekarang? Rekap omset & menu terlaris akan disimpan selama 1 bulan, sedangkan antrean pesanan & foto bukti bayar kloter ini akan dibersihkan.`)) return
    setBusyId(batch.id)
    try {
      await archivePreorderBatch(batch.id)
      toast.success(`"${batch.judul}" diarsipkan ke History PO (tersimpan 1 bulan)`)
      await loadBatchesAndOrders({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Gagal mengarsipkan batch')
    } finally {
      setBusyId(null)
    }
  }

  const handleDeleteBatch = async (batch) => {
    if (!window.confirm(`Hapus batch "${batch.judul}"?`)) return
    setBusyId(batch.id)
    try {
      await deletePreorderBatch(batch.id)
      toast.success(`Batch "${batch.judul}" dihapus`)
      const nextTarget = selectedBatchId === batch.id ? '' : selectedBatchId
      await loadBatchesAndOrders({ silent: true, targetBatchId: nextTarget })
    } catch (err) {
      toast.error(err.message || 'Gagal menghapus batch')
    } finally {
      setBusyId(null)
    }
  }

  // Order actions
  const openConfirmPayment = (order) => {
    setConfirmModalOrder(order)
    setPaymentRef('')
    setQrisVerified(false)
  }

  const handleConfirmPayment = async () => {
    if (!confirmModalOrder || busyId) return
    setBusyId(confirmModalOrder.id)
    try {
      await confirmPreorderPayment(confirmModalOrder.id, paymentRef)
      toast.success(`${confirmModalOrder.kode_singkat} lunas & otomatis tercatat di Laporan Keuangan!`)
      setConfirmModalOrder(null)
      await loadBatchesAndOrders({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Gagal mengonfirmasi pembayaran')
    } finally {
      setBusyId(null)
    }
  }

  const handleAdvanceStatus = async (order, nextStatus) => {
    if (busyId) return
    setBusyId(order.id)
    try {
      await advancePreorderStatus(order.id, nextStatus)
      toast.success(`Status ${order.kode_singkat} diperbarui`)
      await loadBatchesAndOrders({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Gagal memperbarui status')
    } finally {
      setBusyId(null)
    }
  }

  const handleCancelOrder = async () => {
    if (!cancelModalOrder || busyId) return
    if (cancelReason.trim().length < 3) return toast.error('Alasan minimal 3 karakter')
    setBusyId(cancelModalOrder.id)
    try {
      await cancelPreorderOrder(cancelModalOrder.id, cancelReason)
      toast.success(`Pesanan ${cancelModalOrder.kode_singkat} dibatalkan`)
      setCancelModalOrder(null)
      setCancelReason('')
      await loadBatchesAndOrders({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Gagal membatalkan pesanan')
    } finally {
      setBusyId(null)
    }
  }

  const copyRecapText = () => {
    if (!recap || !selectedBatchObj) return
    const lines = [
      `REKAP MASAK PRE-ORDER — ${selectedBatchObj.judul}`,
      `Jadwal Ready: ${formatReadyWindow(selectedBatchObj.ready_mulai, selectedBatchObj.ready_selesai)}`,
      `Pesanan Valid: ${recap.valid_orders} (Delivery: ${recap.delivery_count}, Pickup: ${recap.pickup_count})`,
      `Total Porsi: ${recap.total_portions}`,
      '--------------------------------',
      ...(recap.menus || []).map(m => `- ${m.nama_menu}: ${m.total_porsi} porsi`),
    ]
    navigator.clipboard?.writeText(lines.join('\n'))
    toast.success('Rekap masak disalin ke clipboard')
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">
            Pre-Order (PO)
          </h1>
          <p className="text-sm text-gray-400">
            Kelola jadwal kloter ready, verifikasi bukti QRIS, pesanan COD, dan rekap masak per batch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              navigator.clipboard?.writeText(preorderPublicUrl)
              toast.success('Link halaman Pre-Order disalin!')
            }}
          >
            <Copy size={13} /> Salin Link /preorder
          </Button>
          <a
            href={preorderPublicPath}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-medium text-gray-700"
          >
            <ExternalLink size={13} /> Buka Laman PO
          </a>
          <Link
            to="/preorder-history"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-medium text-gray-700"
          >
            <Archive size={13} /> History PO
          </Link>
          <Button size="sm" onClick={openCreateBatch}>
            <Plus size={14} /> Buat Batch PO
          </Button>
        </div>
      </div>

      {/* Main Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-gray-200 bg-gray-100 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`px-3.5 py-1.5 text-sm font-medium transition-colors flex items-center gap-2 ${
              activeTab === 'orders' ? 'bg-white text-gray-900 border border-gray-200' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Pesanan Masuk
            {qrisVerifyCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 bg-sage-600 text-white text-xs font-bold">
                {qrisVerifyCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('recap')}
            className={`px-3.5 py-1.5 text-sm font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'recap' ? 'bg-white text-gray-900 border border-gray-200' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <ClipboardList size={15} /> Rekap Masak
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('menus')}
            className={`px-3.5 py-1.5 text-sm font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'menus' ? 'bg-white text-gray-900 border border-gray-200' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <UtensilsCrossed size={15} /> Menu PO ({poMenus.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('batches')}
            className={`px-3.5 py-1.5 text-sm font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'batches' ? 'bg-white text-gray-900 border border-gray-200' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <CalendarClock size={15} /> Kelola Batch ({batches.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('chatbot')}
            className={`px-3.5 py-1.5 text-sm font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'chatbot' ? 'bg-white text-gray-900 border border-gray-200' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <MessageSquareText size={15} /> Promo &amp; Chatbot
          </button>
        </div>

        {(activeTab === 'orders' || activeTab === 'recap') && (
          <div className="flex items-center gap-2">
            <select
              value={selectedBatchId}
              onChange={e => setSelectedBatchId(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-sm text-gray-700 focus:outline-none focus:border-sage-500"
            >
              {activeTab === 'orders' && <option value="semua">Semua Batch</option>}
              {batches.map(b => (
                <option key={b.id} value={b.id}>
                  {b.judul} {b.aktif ? '(Aktif)' : ''}
                </option>
              ))}
            </select>
            <Button size="sm" variant="outline" onClick={() => loadBatchesAndOrders()}>
              <RefreshCw size={13} />
            </Button>
          </div>
        )}
      </div>

      {/* ===================== TAB 1: PESANAN MASUK ===================== */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {STATUS_FILTERS.map(f => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setStatusFilter(f.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      statusFilter === f.key
                        ? 'bg-sage-500 text-white'
                        : 'bg-gray-50 text-gray-600 hover:bg-sage-50 hover:text-sage-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 md:w-56">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Cari PO-001, nama, WA..."
                    className="w-full pl-8 pr-3 py-1.5 border border-gray-200 text-sm focus:outline-none focus:border-sage-400"
                  />
                </div>
                <Button
                  size="sm"
                  variant={sortByNearest ? 'primary' : 'outline'}
                  onClick={() => {
                    if (!kitchenLoc) {
                      setKitchenModal(true)
                      toast('Set titik Lokasi Dapur dulu agar jarak terdekat bisa dihitung')
                      return
                    }
                    setSortByNearest(v => !v)
                  }}
                >
                  <ArrowUpDown size={13} /> {sortByNearest ? 'Urut: Terdekat' : 'Urutkan Terdekat'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setKitchenModal(true)} title="Atur Titik Lokasi Dapur 99Foods">
                  <MapPin size={13} /> {kitchenLoc ? 'Lokasi Dapur ✓' : 'Set Lokasi Dapur'}
                </Button>
              </div>
            </div>
          </Card>

          {loading ? (
            <Card className="text-center py-10 text-sm text-gray-400">Memuat pesanan Pre-Order...</Card>
          ) : filteredOrders.length === 0 ? (
            <Card className="text-center py-12 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-sage-50 text-sage-600 flex items-center justify-center mx-auto">
                <CalendarClock size={22} />
              </div>
              <div>
                <p className="font-medium text-gray-700">Belum ada pesanan Pre-Order di filter ini</p>
                <p className="text-xs text-gray-400 mt-1">
                  Bagikan link <code className="bg-gray-100 px-1.5 py-0.5 rounded">/preorder</code> agar pelanggan bisa mulai memesan.
                </p>
              </div>
              {batches.length === 0 && (
                <Button size="sm" onClick={openCreateBatch}>Buat Batch PO Pertama</Button>
              )}
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredOrders.map(order => {
                const statusMeta = ORDER_STATUS_META[order.order_status] || { label: order.order_status, variant: 'gray' }
                const isQris = order.metode_pembayaran === 'QRIS'
                const isPaid = order.payment_status === 'lunas'
                const isCanceled = order.order_status === 'dibatalkan'
                const nextStep = {
                  terkonfirmasi: { next: 'diproses', label: 'Mulai Masak' },
                  diproses: { next: 'siap', label: 'Tandai Siap' },
                  siap: isPaid ? { next: 'selesai', label: 'Selesai' } : null,
                }[order.order_status]

                return (
                  <Card key={order.id} className="flex flex-col justify-between gap-4 border border-gray-100">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-lg font-bold text-gray-900">{order.kode_singkat}</span>
                            <Badge variant={isQris ? 'blue' : 'green'}>{order.metode_pembayaran}</Badge>
                            {isPaid && <Badge variant="green">Lunas</Badge>}
                          </div>
                          <p className="text-xs text-gray-400 mt-0.5">
                            {new Date(order.created_at).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                            {order.batch_judul ? ` · ${order.batch_judul}` : ''}
                          </p>
                        </div>
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      </div>

                      {/* Customer + WA + Pickup/Delivery */}
                      <div className="rounded-xl bg-stone-50 p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-gray-800 text-sm">{order.nama_customer}</p>
                            <p className="text-gray-500">{order.no_whatsapp}</p>
                          </div>
                          <a
                            href={formatWhatsAppHref(order.no_whatsapp, `Halo Kak ${order.nama_customer}, terkait Pre-Order 99Foods (${order.kode_singkat})...`)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-sage-600 hover:bg-sage-700 text-white font-semibold transition-colors"
                          >
                            <MessageCircle size={12} /> Chat WA
                          </a>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-gray-200 text-gray-700 font-medium">
                            {order.metode_pengambilan === 'pickup' ? <Store size={11} /> : <Truck size={11} />}
                            {order.metode_pengambilan === 'pickup' ? 'Pickup Sendiri' : 'Diantar (Delivery)'}
                          </span>
                          {isQris && !isPaid && !isCanceled && (
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium ${
                              order.bukti_bayar_url ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-500'
                            }`}>
                              <FileImage size={11} />
                              {order.bukti_bayar_url ? 'Bukti sudah diunggah' : 'Belum unggah bukti'}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Proof thumbnail for QRIS */}
                      {order.metode_pengambilan === 'delivery' && (order.lokasi_maps_url || order.lokasi_lat != null || order.lokasi_patokan) && (
                        <div className="border border-sage-200 bg-sage-50/70 p-2.5 space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sage-800 flex items-center gap-1">
                              <MapPin size={12} /> Lokasi Pengantaran
                            </span>
                            {order._distanceKm != null && (
                              <Badge variant="green">{formatDistance(order._distanceKm)} dari dapur</Badge>
                            )}
                          </div>
                          {order.lokasi_patokan && (
                            <p className="text-gray-700">Patokan: <strong>{order.lokasi_patokan}</strong></p>
                          )}
                          {(() => {
                            const mapsHref = isSafeHttpUrl(order.lokasi_maps_url)
                              ? order.lokasi_maps_url
                              : buildGoogleMapsDirectionsUrl(order.lokasi_lat, order.lokasi_lng)
                            return mapsHref ? (
                              <a
                                href={mapsHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold transition-colors"
                              >
                                <Navigation size={12} /> Buka Rute Google Maps
                              </a>
                            ) : null
                          })()}
                        </div>
                      )}

                      {order.bukti_bayar_url && (
                          <button
                          type="button"
                          onClick={() => setProofZoomUrl(order.bukti_bayar_url)}
                          className="w-full border border-sage-200 bg-sage-50/70 p-2 flex items-center gap-3 text-left hover:bg-sage-50 transition-colors"
                        >
                          <img
                            src={order.bukti_bayar_url}
                            alt={`Bukti bayar ${order.kode_singkat}`}
                            className="w-12 h-12 object-cover bg-white border border-gray-200 flex-shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-sage-800 flex items-center gap-1">
                              <Eye size={12} /> Lihat Foto Bukti Transfer
                            </p>
                            <p className="text-[11px] text-sage-700 truncate">Klik untuk memperbesar gambar</p>
                          </div>
                        </button>
                      )}

                      {/* Items */}
                      <ul className="space-y-1 border-y border-gray-100 py-2.5 text-sm">
                        {(order.items || []).map(it => (
                          <li key={it.id} className="flex justify-between gap-2 text-gray-700">
                            <span><strong className="text-gray-900">{it.jumlah_porsi}×</strong> {it.nama_menu}</span>
                            <span className="text-xs text-gray-500">{formatRupiah(it.subtotal_omset)}</span>
                          </li>
                        ))}
                      </ul>

                      {order.catatan && (
                        <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
                          Tambahan: {order.catatan}
                        </p>
                      )}
                      {order.cancel_reason && (
                        <p className="rounded-lg bg-red-50 px-2.5 py-2 text-xs text-red-700">
                          Dibatalkan: {order.cancel_reason}
                        </p>
                      )}
                    </div>

                    {/* Footer actions */}
                    <div className="space-y-2.5 pt-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-400">Total Pre-Order</span>
                        <span className="text-base font-bold text-gray-900">{formatRupiah(order.total_omset)}</span>
                      </div>

                      {!isCanceled && (
                        <div className="flex flex-wrap gap-2">
                          {isQris && !isPaid && (
                            <Button
                              size="sm"
                              className="flex-1"
                              loading={busyId === order.id}
                              disabled={Boolean(busyId)}
                              onClick={() => openConfirmPayment(order)}
                            >
                              <CheckCircle2 size={14} /> Konfirmasi Lunas QRIS
                            </Button>
                          )}

                          {nextStep && (
                            <Button
                              size="sm"
                              variant={!isPaid && !isQris ? 'outline' : 'primary'}
                              className="flex-1"
                              loading={busyId === order.id}
                              disabled={Boolean(busyId)}
                              onClick={() => handleAdvanceStatus(order, nextStep.next)}
                            >
                              <ChefHat size={14} /> {nextStep.label}
                            </Button>
                          )}

                          {!isQris && !isPaid && (
                            <Button
                              size="sm"
                              className="flex-1"
                              loading={busyId === order.id}
                              disabled={Boolean(busyId)}
                              onClick={() => openConfirmPayment(order)}
                            >
                              <Banknote size={14} /> Tandai Lunas (COD)
                            </Button>
                          )}

                          {!isPaid && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={Boolean(busyId)}
                              onClick={() => { setCancelModalOrder(order); setCancelReason('') }}
                              title="Batalkan Pesanan"
                            >
                              <XCircle size={14} />
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================== TAB 2: REKAP MASAK PER BATCH ===================== */}
      {activeTab === 'recap' && (
        <div className="space-y-4">
          {!selectedBatchObj || !recap ? (
            <Card className="text-center py-10 text-sm text-gray-400">
              Pilih batch Pre-Order untuk melihat rekap total masak per menu.
            </Card>
          ) : (
            <>
              <Card className="bg-sage-50/50 border border-sage-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-gray-800 text-base">{selectedBatchObj.judul}</h2>
                  <p className="text-xs text-sage-700 font-medium mt-0.5">
                    Ready: {formatReadyWindow(selectedBatchObj.ready_mulai, selectedBatchObj.ready_selesai)}
                  </p>
                </div>
                <Button size="sm" variant="outline" className="bg-white" onClick={copyRecapText}>
                  <Copy size={13} /> Salin Rekap Masak
                </Button>
              </Card>

              <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
                <Card>
                  <p className="text-xs text-gray-400">Pesanan Valid Dimasak</p>
                  <p className="text-2xl font-bold text-gray-900 mt-1">{recap.valid_orders}</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">COD: {recap.cod_count} · QRIS Lunas: {recap.qris_paid_count}</p>
                </Card>
                <Card>
                  <p className="text-xs text-gray-400">Total Porsi Dimasak</p>
                  <p className="text-2xl font-bold text-sage-700 mt-1">{recap.total_portions}</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">{recap.menus?.length || 0} jenis menu</p>
                </Card>
                <Card>
                  <p className="text-xs text-gray-400">Delivery vs Pickup</p>
                  <p className="text-lg font-bold text-gray-900 mt-1">{recap.delivery_count} Antar · {recap.pickup_count} Pickup</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">Koordinasi via WhatsApp</p>
                </Card>
                <Card>
                  <p className="text-xs text-gray-400">Estimasi Omset Batch</p>
                  <p className="text-xl font-bold text-gray-900 mt-1">{formatRupiah(recap.estimated_omset)}</p>
                  {recap.pending_qris_count > 0 && (
                    <p className="text-[11px] text-amber-600 mt-0.5">+{recap.pending_qris_count} QRIS menunggu verifikasi</p>
                  )}
                </Card>
              </div>

              <Card>
                <h3 className="text-sm font-semibold text-gray-800 mb-3">Rincian Total Porsi per Menu</h3>
                {(!recap.menus || recap.menus.length === 0) ? (
                  <p className="text-sm text-gray-400 text-center py-6">
                    Belum ada pesanan valid (QRIS Lunas atau COD Terkonfirmasi) di batch ini.
                  </p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-100 text-left text-xs uppercase text-gray-400">
                        <th className="py-2">Nama Menu</th>
                        <th className="py-2 text-center">Total Porsi</th>
                        <th className="py-2 text-right">Subtotal Omset</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {recap.menus.map(m => (
                        <tr key={m.nama_menu}>
                          <td className="py-2.5 font-medium text-gray-800">{m.nama_menu}</td>
                          <td className="py-2.5 text-center">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sage-50 text-sage-800 font-bold">
                              {m.total_porsi} porsi
                            </span>
                          </td>
                          <td className="py-2.5 text-right text-gray-600">{formatRupiah(m.total_omset)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
            </>
          )}
        </div>
      )}

      {/* ===================== TAB 3: MENU KHUSUS PO ===================== */}
      {activeTab === 'menus' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-gray-800">Daftar Menu Khusus Pre-Order</p>
                <p className="text-xs text-gray-400">
                  Halaman <code>/preorder</code> hanya menampilkan menu aktif dari daftar ini (terpisah dari kasir <code>/menu</code>).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 md:w-56">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={menuSearch}
                    onChange={e => setMenuSearch(e.target.value)}
                    placeholder="Cari menu PO..."
                    className="w-full pl-8 pr-3 py-1.5 border border-gray-200 text-sm focus:outline-none focus:border-sage-500"
                  />
                </div>
                <Button size="sm" variant="outline" onClick={openImportModal}>
                  <Download size={13} /> Impor dari /menu
                </Button>
                <Button size="sm" onClick={openCreateMenu}>
                  <Plus size={14} /> Tambah Menu PO
                </Button>
              </div>
            </div>
          </Card>

          {filteredPoMenus.length === 0 ? (
            <Card className="text-center py-12 space-y-3">
              <div className="w-12 h-12 bg-sage-50 text-sage-600 flex items-center justify-center mx-auto border border-sage-200">
                <UtensilsCrossed size={22} />
              </div>
              <div>
                <p className="font-medium text-gray-700">Belum ada menu di Daftar Menu PO</p>
                <p className="text-xs text-gray-400 mt-1">
                  Tambahkan menu khusus Pre-Order atau impor cepat dari daftar <code>/menu</code> kasir.
                </p>
              </div>
              <div className="flex justify-center gap-2">
                <Button size="sm" variant="outline" onClick={openImportModal}>
                  <Download size={13} /> Impor dari /menu
                </Button>
                <Button size="sm" onClick={openCreateMenu}>
                  <Plus size={14} /> Tambah Menu PO
                </Button>
              </div>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredPoMenus.map(menu => (
                <Card key={menu.id} className={`flex flex-col justify-between gap-3 border border-gray-100 ${!menu.aktif ? 'opacity-65' : ''}`}>
                  <div className="flex items-start gap-3">
                    {menu.gambar_url ? (
                      <img
                        src={menu.gambar_url}
                        alt={menu.nama}
                        className="w-20 h-20 object-cover bg-stone-100 border border-gray-100 flex-shrink-0"
                      />
                    ) : (
                      <div className="w-20 h-20 bg-sage-50 border border-sage-200 flex items-center justify-center text-sage-700 font-bold text-lg flex-shrink-0">
                        {menu.nama.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <Badge variant={menu.aktif ? 'green' : 'gray'}>
                          {menu.aktif ? 'Tampil di PO' : 'Disembunyikan'}
                        </Badge>
                        <Badge variant={menu.source_menu_id ? 'blue' : 'orange'}>
                          {menu.source_menu_id ? 'Dari /menu' : 'Khusus PO'}
                        </Badge>
                      </div>
                      <h3 className="font-bold text-gray-800 text-sm leading-snug">{menu.nama}</h3>
                      <p className="text-xs text-gray-400">{menu.kategori}</p>
                      <p className="text-sm font-bold text-sage-700 mt-1">
                        {formatRupiah(menu.harga_jual)}
                        {Number(menu.hpp || 0) > 0 && (
                          <span className="text-[11px] font-normal text-gray-400 ml-1.5">
                            (HPP {formatRupiah(menu.hpp)})
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {menu.deskripsi && (
                    <p className="text-xs text-gray-500 bg-stone-50 border border-gray-100 px-2.5 py-2">
                      {menu.deskripsi}
                    </p>
                  )}

                  <div className="flex items-center gap-1.5 pt-2 border-t border-gray-100">
                    <Button
                      size="sm"
                      variant={menu.aktif ? 'outline' : 'primary'}
                      className="flex-1"
                      disabled={busyId === menu.id}
                      onClick={() => handleToggleMenuActive(menu)}
                    >
                      {menu.aktif ? 'Sembunyikan' : 'Tampilkan'}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openEditMenu(menu)}>
                      <Edit3 size={13} />
                    </Button>
                    <Button size="sm" variant="outline" disabled={busyId === menu.id} onClick={() => handleDeleteMenu(menu)}>
                      <Trash2 size={13} className="text-red-500" />
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================== TAB 4: KELOLA BATCH & JADWAL READY ===================== */}
      {activeTab === 'batches' && (
        <div className="space-y-3">
          {batches.length === 0 ? (
            <Card className="text-center py-12 space-y-3">
              <p className="font-medium text-gray-700">Belum ada Batch Pre-Order</p>
              <Button onClick={openCreateBatch}><Plus size={15} /> Buat Batch Pertama</Button>
            </Card>
          ) : (
            batches.map(batch => (
              <Card key={batch.id} className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-gray-800">{batch.judul}</h3>
                    <Badge variant={batch.is_open ? 'green' : batch.aktif ? 'yellow' : 'gray'}>
                      {batch.is_open ? 'Aktif & Buka PO' : batch.aktif ? 'Aktif (Lewat Batas Order)' : 'Tutup'}
                    </Badge>
                    <Badge variant="blue">{batch.total_orders || 0} pesanan</Badge>
                  </div>
                  <p className="text-xs text-sage-700 font-medium flex items-center gap-1.5">
                    <CalendarClock size={13} />
                    Ready: {formatReadyWindow(batch.ready_mulai, batch.ready_selesai)}
                  </p>
                  {batch.tutup_order_at && (
                    <p className="text-xs text-gray-400 flex items-center gap-1.5">
                      <Clock size={12} />
                      Batas tutup order: {new Date(batch.tutup_order_at).toLocaleString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  )}
                  {formatAutoPurgeLabel(batch) && (
                    <p className="text-[11px] text-amber-700 flex items-center gap-1.5">
                      <Trash2 size={11} />
                      Auto-hapus pesanan &amp; bukti bayar: {formatAutoPurgeLabel(batch)} (transaksi lunas tetap aman di Laporan)
                    </p>
                  )}
                  {batch.catatan && <p className="text-xs text-gray-500">{batch.catatan}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant={batch.aktif ? 'outline' : 'primary'}
                    disabled={busyId === batch.id}
                    onClick={() => handleToggleBatchActive(batch)}
                  >
                    {batch.aktif ? 'Tutup PO' : 'Aktifkan di /preorder'}
                  </Button>
                  {(batch.total_orders || 0) > 0 && (
                    <Button size="sm" variant="outline" disabled={busyId === batch.id} onClick={() => handleArchiveBatch(batch)}>
                      <Archive size={13} /> Arsipkan ke History
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => openEditBatch(batch)}>
                    <Edit3 size={13} /> Edit
                  </Button>
                  {(batch.total_orders || 0) === 0 && (
                    <Button size="sm" variant="outline" disabled={busyId === batch.id} onClick={() => handleDeleteBatch(batch)}>
                      <Trash2 size={13} className="text-red-500" />
                    </Button>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {/* ===================== TAB 5: PROMO & CHATBOT ===================== */}
      {activeTab === 'chatbot' && <ChatbotSettingsPanel />}

      {/* ===================== MODAL TAMBAH / EDIT MENU PO ===================== */}
      <Modal
        open={menuModal}
        onClose={() => { if (!savingMenu) setMenuModal(false) }}
        title={editingMenu ? 'Edit Menu Pre-Order' : 'Tambah Menu Khusus Pre-Order'}
        size="md"
      >
        <form onSubmit={handleSaveMenu} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Nama Menu PO"
              value={menuForm.nama}
              onChange={e => setMenuForm(f => ({ ...f, nama: e.target.value }))}
              placeholder="Contoh: Paket Dimsum PO Box (12 pcs)"
              required
            />
            <Input
              label="Kategori"
              value={menuForm.kategori}
              onChange={e => setMenuForm(f => ({ ...f, kategori: e.target.value }))}
              placeholder="Contoh: Paket PO, Dimsum, Minuman"
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Harga Jual (Rp)"
              type="number"
              min="0"
              value={menuForm.harga_jual}
              onChange={e => setMenuForm(f => ({ ...f, harga_jual: e.target.value }))}
              placeholder="45000"
              required
            />
            <Input
              label="Modal / HPP (Rp, opsional)"
              type="number"
              min="0"
              value={menuForm.hpp}
              onChange={e => setMenuForm(f => ({ ...f, hpp: e.target.value }))}
              placeholder="18000"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Deskripsi Singkat (opsional)</label>
            <textarea
              rows={2}
              maxLength={300}
              value={menuForm.deskripsi}
              onChange={e => setMenuForm(f => ({ ...f, deskripsi: e.target.value }))}
              placeholder="Contoh: Isi 12 pcs mix ayam & udang + saus mentai & chili oil"
              className="w-full px-3 py-2 border border-gray-200 text-sm focus:outline-none focus:border-sage-500"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-gray-500">Foto Menu PO (opsional, maks. 2 MB)</label>
            <div className="flex items-center gap-3">
              {menuForm.gambar_url ? (
                <img
                  src={menuForm.gambar_url}
                  alt="Preview menu PO"
                  className="w-20 h-20 object-cover border border-gray-200 bg-stone-50"
                />
              ) : (
                <div className="w-20 h-20 border border-dashed border-gray-300 bg-stone-50 flex items-center justify-center text-gray-400">
                  <FileImage size={20} />
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <input
                  ref={menuImgInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleMenuImageUpload}
                  className="hidden"
                />
                <Button type="button" size="sm" variant="outline" loading={uploadingMenuImg} onClick={() => menuImgInputRef.current?.click()}>
                  <Upload size={13} /> {menuForm.gambar_url ? 'Ganti Foto' : 'Upload Foto'}
                </Button>
                {menuForm.gambar_url && (
                  <Button type="button" size="sm" variant="outline" onClick={() => setMenuForm(f => ({ ...f, gambar_url: '' }))}>
                    Hapus Foto
                  </Button>
                )}
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={menuForm.aktif}
              onChange={e => setMenuForm(f => ({ ...f, aktif: e.target.checked }))}
            />
            Tampilkan menu ini di halaman publik <code>/preorder</code>
          </label>

          <div className="flex gap-2 pt-1">
            <Button type="button" variant="outline" className="flex-1" disabled={savingMenu} onClick={() => setMenuModal(false)}>
              Batal
            </Button>
            <Button type="submit" className="flex-1" loading={savingMenu}>
              Simpan Menu PO
            </Button>
          </div>
        </form>
      </Modal>

      {/* ===================== MODAL IMPOR DARI /MENU ===================== */}
      <Modal
        open={importModal}
        onClose={() => { if (!importingMenus) setImportModal(false) }}
        title="Impor Menu dari Kasir (/menu)"
        size="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-gray-500">
            Pilih menu dari kasir <code>/menu</code> untuk disalin ke Daftar Menu PO. Setelah diimpor, kamu bebas mengubah harga, deskripsi, atau menyembunyikannya khusus untuk Pre-Order.
          </p>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={importSearch}
                onChange={e => setImportSearch(e.target.value)}
                placeholder="Cari menu kasir..."
                className="w-full pl-8 pr-3 py-1.5 border border-gray-200 text-sm focus:outline-none focus:border-sage-500"
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const available = filteredPosMenusForImport.filter(m => !importedSourceIds.has(m.id)).map(m => m.id)
                setSelectedImportIds(available)
              }}
            >
              Pilih Semua
            </Button>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-gray-100 border border-gray-200">
            {filteredPosMenusForImport.length === 0 ? (
              <p className="p-6 text-center text-sm text-gray-400">Tidak ada menu ditemukan di /menu.</p>
            ) : (
              filteredPosMenusForImport.map(m => {
                const already = importedSourceIds.has(m.id)
                const checked = selectedImportIds.includes(m.id)
                return (
                  <label
                    key={m.id}
                    className={`flex items-center gap-3 p-3 text-sm ${already ? 'bg-gray-50 opacity-60 cursor-not-allowed' : 'hover:bg-sage-50/40 cursor-pointer'}`}
                  >
                    <input
                      type="checkbox"
                      disabled={already}
                      checked={already || checked}
                      onChange={() => !already && toggleImportSelection(m.id)}
                    />
                    {m.gambar_url ? (
                      <img src={m.gambar_url} alt={m.nama} className="w-10 h-10 object-cover border border-gray-200 flex-shrink-0" />
                    ) : (
                      <div className="w-10 h-10 bg-sage-50 border border-sage-200 flex items-center justify-center text-xs font-bold text-sage-700 flex-shrink-0">
                        {m.nama.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-800 truncate">{m.nama}</p>
                      <p className="text-xs text-gray-400">{m.kategori} · {formatRupiah(m.harga_jual)}</p>
                    </div>
                    {already && <Badge variant="gray">Sudah di PO</Badge>}
                  </label>
                )
              })
            )}
          </div>

          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" disabled={importingMenus} onClick={() => setImportModal(false)}>
              Batal
            </Button>
            <Button
              type="button"
              className="flex-1"
              loading={importingMenus}
              disabled={selectedImportIds.length === 0}
              onClick={handleImportMenus}
            >
              <Download size={14} /> Impor ({selectedImportIds.length}) Menu
            </Button>
          </div>
        </div>
      </Modal>

      {/* ===================== MODAL BUAT / EDIT BATCH ===================== */}
      <Modal
        open={batchModal}
        onClose={() => { if (!savingBatch) setBatchModal(false) }}
        title={editingBatch ? 'Edit Batch Pre-Order' : 'Buat Batch Pre-Order Baru'}
        size="md"
      >
        <form onSubmit={handleSaveBatch} className="space-y-4">
          <Input
            label="Judul Batch / Kloter PO"
            value={batchForm.judul}
            onChange={e => setBatchForm(f => ({ ...f, judul: e.target.value }))}
            placeholder="Contoh: PO Kloter Sabtu — Dimsum & Camilan"
            required
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Makanan Ready Mulai"
              type="datetime-local"
              value={batchForm.ready_mulai}
              onChange={e => setBatchForm(f => ({ ...f, ready_mulai: e.target.value }))}
              required
            />
            <Input
              label="Makanan Ready Sampai"
              type="datetime-local"
              value={batchForm.ready_selesai}
              onChange={e => setBatchForm(f => ({ ...f, ready_selesai: e.target.value }))}
              required
            />
          </div>
          <Input
            label="Batas Tutup Order (opsional)"
            type="datetime-local"
            value={batchForm.tutup_order_at}
            onChange={e => setBatchForm(f => ({ ...f, tutup_order_at: e.target.value }))}
          />
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Catatan Batch / Info Pickup (opsional)</label>
            <textarea
              rows={2}
              value={batchForm.catatan}
              onChange={e => setBatchForm(f => ({ ...f, catatan: e.target.value }))}
              placeholder="Contoh: Pickup di Dapur 99Foods atau koordinasi pengantaran via WhatsApp"
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:border-sage-500"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={batchForm.aktif}
              onChange={e => setBatchForm(f => ({ ...f, aktif: e.target.checked }))}
            />
            Jadikan batch aktif yang tampil di halaman publik <code>/preorder</code>
          </label>
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="outline" className="flex-1" disabled={savingBatch} onClick={() => setBatchModal(false)}>
              Batal
            </Button>
            <Button type="submit" className="flex-1" loading={savingBatch}>
              Simpan Batch
            </Button>
          </div>
        </form>
      </Modal>

      {/* ===================== MODAL KONFIRMASI PEMBAYARAN ===================== */}
      <Modal
        open={Boolean(confirmModalOrder)}
        onClose={() => { if (!busyId) setConfirmModalOrder(null) }}
        title={`Konfirmasi Lunas — ${confirmModalOrder?.kode_singkat}`}
        size="sm"
      >
        {confirmModalOrder && (
          <div className="space-y-4">
            <div className="rounded-xl bg-stone-50 p-3.5 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500">Pemesan</span>
                <strong className="text-gray-900">{confirmModalOrder.nama_customer}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Metode</span>
                <Badge variant={confirmModalOrder.metode_pembayaran === 'QRIS' ? 'blue' : 'green'}>
                  {confirmModalOrder.metode_pembayaran}
                </Badge>
              </div>
              <div className="flex justify-between pt-2 border-t border-gray-200 text-base">
                <span className="font-medium text-gray-700">Total Tagihan</span>
                <strong className="text-sage-700">{formatRupiah(confirmModalOrder.total_omset)}</strong>
              </div>
            </div>

            {confirmModalOrder.metode_pembayaran === 'QRIS' ? (
              <div className="space-y-3">
                {confirmModalOrder.bukti_bayar_url ? (
                  <div className="rounded-xl border border-gray-200 p-2 bg-white">
                    <img
                      src={confirmModalOrder.bukti_bayar_url}
                      alt="Bukti bayar QRIS"
                      className="mx-auto max-h-60 rounded-lg object-contain"
                    />
                  </div>
                ) : (
                  <p className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg">
                    Pelanggan belum mengunggah foto bukti bayar, pastikan mutasi BNI Merchant sudah masuk.
                  </p>
                )}
                <Input
                  label="Referensi BNI Merchant (opsional)"
                  value={paymentRef}
                  onChange={e => setPaymentRef(e.target.value)}
                  placeholder="Contoh: BNI-882910"
                />
                <label className="flex items-start gap-2 text-xs text-gray-700">
                  <input type="checkbox" checked={qrisVerified} onChange={e => setQrisVerified(e.target.checked)} className="mt-0.5" />
                  <span>Saya sudah memeriksa notifikasi BNI Merchant (99 FOODS QR) dan nominalnya sesuai.</span>
                </label>
              </div>
            ) : (
              <p className="text-xs text-sage-800 bg-sage-50 p-3 rounded-xl">
                Menandai <strong>Lunas (COD)</strong> akan menyelesaikan pesanan ini dan otomatis mencatat omset <strong>{formatRupiah(confirmModalOrder.total_omset)}</strong> (Tunai) ke Transaksi & Laporan Keuangan.
              </p>
            )}

            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" disabled={Boolean(busyId)} onClick={() => setConfirmModalOrder(null)}>
                Tutup
              </Button>
              <Button
                className="flex-1"
                loading={busyId === confirmModalOrder.id}
                disabled={confirmModalOrder.metode_pembayaran === 'QRIS' && !qrisVerified}
                onClick={handleConfirmPayment}
              >
                <CheckCircle2 size={14} /> Konfirmasi Lunas
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ===================== MODAL ZOOM BUKTI TRANSFER ===================== */}
      <Modal open={Boolean(proofZoomUrl)} onClose={() => setProofZoomUrl('')} title="Foto Bukti Pembayaran QRIS" size="md">
        {proofZoomUrl && (
          <img src={proofZoomUrl} alt="Bukti transfer QRIS" className="mx-auto max-h-[70dvh] rounded-xl object-contain" />
        )}
      </Modal>

      {/* ===================== MODAL SET LOKASI DAPUR ===================== */}
      <Modal
        open={kitchenModal}
        onClose={() => setKitchenModal(false)}
        title="Titik Lokasi Dapur 99Foods"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-gray-500">
            Titik dapur dipakai untuk menghitung estimasi jarak setiap pesanan Delivery dan mengurutkan pengantaran otomatis mulai dari yang terdekat.
          </p>

          {kitchenLoc && (
            <div className="bg-sage-50 border border-sage-200 p-3 text-xs text-sage-800 flex items-center justify-between gap-2">
              <span>Koordinat aktif: <strong>{kitchenLoc.lat}, {kitchenLoc.lng}</strong></span>
              <button
                type="button"
                onClick={() => {
                  setKitchenLoc(null)
                  setSortByNearest(false)
                  try { localStorage.removeItem(KITCHEN_LOC_KEY) } catch {}
                  toast.success('Lokasi dapur dihapus')
                }}
                className="text-red-600 underline"
              >
                Reset
              </button>
            </div>
          )}

          <Button className="w-full" loading={locatingKitchen} onClick={handleDetectKitchenGps}>
            <LocateFixed size={14} /> Ambil Lokasi GPS Dapur Sekarang
          </Button>

          <form onSubmit={handleSaveKitchenManual} className="space-y-3 pt-3 border-t border-gray-100">
            <Input
              label="Atau Tempel Koordinat / Link Google Maps Dapur"
              value={kitchenInput}
              onChange={e => setKitchenInput(e.target.value)}
              placeholder="Contoh: -2.976074, 104.775431 atau link Maps"
            />
            <Button type="submit" variant="outline" className="w-full" disabled={!kitchenInput.trim()}>
              Simpan Koordinat Manual
            </Button>
          </form>
        </div>
      </Modal>

      {/* ===================== MODAL BATALKAN PESANAN ===================== */}
      <Modal
        open={Boolean(cancelModalOrder)}
        onClose={() => { if (!busyId) setCancelModalOrder(null) }}
        title={`Batalkan ${cancelModalOrder?.kode_singkat}`}
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label="Alasan Pembatalan"
            value={cancelReason}
            onChange={e => setCancelReason(e.target.value)}
            placeholder="Contoh: Pelanggan membatalkan via WA"
          />
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" disabled={Boolean(busyId)} onClick={() => setCancelModalOrder(null)}>
              Kembali
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              loading={busyId === cancelModalOrder?.id}
              disabled={cancelReason.trim().length < 3}
              onClick={handleCancelOrder}
            >
              Batalkan Pesanan
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
