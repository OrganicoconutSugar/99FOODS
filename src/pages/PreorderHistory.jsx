import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Archive, CalendarClock, Clock, Coffee, RefreshCw, Search, Trash2, Trophy, UtensilsCrossed,
} from 'lucide-react'
import toast from 'react-hot-toast'
import {
  deletePreorderHistory,
  formatReadyWindow,
  listPreorderHistories,
} from '../lib/preorderApi'
import { formatRupiah } from '../utils/format'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'

function isDrinkCategory(kategori = '') {
  return /minum|kopi|teh|jus|drink|beverage|es\b|susu|latte|matcha/i.test(String(kategori))
}

function formatDateId(iso) {
  if (!iso) return '-'
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta',
  }).format(new Date(iso))
}

function daysRemaining(expiresAt) {
  if (!expiresAt) return null
  const diffMs = new Date(expiresAt).getTime() - Date.now()
  if (Number.isNaN(diffMs)) return null
  return Math.max(0, Math.ceil(diffMs / (24 * 60 * 60 * 1000)))
}

export default function PreorderHistory() {
  const [histories, setHistories] = useState([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState('')
  const [search, setSearch] = useState('')
  const [categoryGroup, setCategoryGroup] = useState('semua') // 'semua' | 'makanan' | 'minuman'
  const [deletingId, setDeletingId] = useState(null)

  const loadHistories = async () => {
    setLoading(true)
    setFetchError('')
    try {
      const res = await listPreorderHistories()
      setHistories(res.data || [])
    } catch (err) {
      setFetchError(err.message || 'Gagal memuat history PO')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadHistories()
  }, [])

  const handleDelete = async (history) => {
    if (!window.confirm(`Hapus arsip history "${history.judul}" sekarang? (Data omset di Laporan Keuangan tidak terpengaruh.)`)) return
    setDeletingId(history.id)
    try {
      await deletePreorderHistory(history.id)
      setHistories(prev => prev.filter(h => h.id !== history.id))
      toast.success(`History "${history.judul}" dihapus`)
    } catch (err) {
      toast.error(err.message || 'Gagal menghapus history')
    } finally {
      setDeletingId(null)
    }
  }

  const filteredHistories = useMemo(() => {
    const q = search.trim().toLowerCase()
    return histories
      .map(h => {
        const items = Array.isArray(h.menu_breakdown) ? h.menu_breakdown : []
        const scopedItems = items.filter(item => {
          if (categoryGroup === 'minuman' && !isDrinkCategory(item.kategori)) return false
          if (categoryGroup === 'makanan' && isDrinkCategory(item.kategori)) return false
          return true
        })
        const matchesSearch = !q
          || h.judul.toLowerCase().includes(q)
          || scopedItems.some(i => i.nama_menu.toLowerCase().includes(q) || i.kategori.toLowerCase().includes(q))

        if (!matchesSearch) return null
        if (categoryGroup !== 'semua' && scopedItems.length === 0) return null

        const topFood = items.find(i => !isDrinkCategory(i.kategori)) || null
        const topDrink = items.find(i => isDrinkCategory(i.kategori)) || null
        const displayOmset = categoryGroup === 'semua'
          ? Number(h.total_omset || 0)
          : scopedItems.reduce((s, i) => s + Number(i.total_omset || 0), 0)
        const displayPorsi = categoryGroup === 'semua'
          ? Number(h.total_porsi || 0)
          : scopedItems.reduce((s, i) => s + Number(i.total_porsi || 0), 0)

        return {
          ...h,
          scopedItems,
          topFood,
          topDrink,
          displayOmset,
          displayPorsi,
        }
      })
      .filter(Boolean)
  }, [histories, search, categoryGroup])

  const summary = useMemo(() => {
    return filteredHistories.reduce(
      (acc, h) => ({
        kloter: acc.kloter + 1,
        omset: acc.omset + Number(h.displayOmset || 0),
        orders: acc.orders + Number(h.total_orders || 0),
        porsi: acc.porsi + Number(h.displayPorsi || 0),
      }),
      { kloter: 0, omset: 0, orders: 0, porsi: 0 }
    )
  }, [filteredHistories])

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">History &amp; Rekap PO</h1>
          <p className="text-sm text-gray-400">
            Rekap menu paling laku (makanan &amp; minuman) serta total omset per kloter Pre-Order. Otomatis terhapus setelah 1 bulan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={loadHistories} disabled={loading}>
            <RefreshCw size={13} /> Muat Ulang
          </Button>
          <Link
            to="/preorder-admin"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sage-500 hover:bg-sage-600 text-white text-xs font-semibold transition-colors"
          >
            <Archive size={13} /> Kelola Pre-Order
          </Link>
        </div>
      </div>

      {/* Ringkasan KPI (Hanya Omset, tanpa Modal/Keuntungan) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-wide text-gray-400 font-semibold">Kloter PO Tersimpan</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{summary.kloter}</p>
          <p className="text-[11px] text-gray-400 mt-0.5">Retensi otomatis 1 bulan</p>
        </Card>
        <Card className="p-4 border-l-4 border-l-sage-500">
          <p className="text-[11px] uppercase tracking-wide text-gray-400 font-semibold">
            {categoryGroup === 'semua' ? 'Total Omset PO' : categoryGroup === 'makanan' ? 'Omset Makanan PO' : 'Omset Minuman PO'}
          </p>
          <p className="text-2xl font-bold text-sage-700 mt-1">{formatRupiah(summary.omset)}</p>
          <p className="text-[11px] text-gray-400 mt-0.5">Hanya omset penjualan</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-wide text-gray-400 font-semibold">Total Pesanan PO</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{summary.orders}</p>
          <p className="text-[11px] text-gray-400 mt-0.5">Pesanan tercatat</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-wide text-gray-400 font-semibold">Total Porsi Terjual</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{summary.porsi} porsi</p>
          <p className="text-[11px] text-gray-400 mt-0.5">Akumulasi kloter tampil</p>
        </Card>
      </div>

      {/* Filter Kategori + Search */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="inline-flex border border-gray-200 bg-gray-100 p-1 flex-shrink-0">
          {[
            { key: 'semua', label: 'Semua Menu' },
            { key: 'makanan', label: 'Makanan' },
            { key: 'minuman', label: 'Minuman' },
          ].map(tab => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setCategoryGroup(tab.key)}
              className={`px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                categoryGroup === tab.key
                  ? 'bg-white text-gray-900 border border-gray-200'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Cari nama PO (mis. PO 1) atau nama makanan / minuman..."
            className="w-full pl-9 pr-3 py-2 border border-gray-200 bg-white text-sm text-gray-700 focus:outline-none focus:border-sage-500"
          />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <Card className="text-center py-12 text-sm text-gray-400">Memuat history Pre-Order...</Card>
      ) : fetchError ? (
        <Card className="text-center py-10 text-sm text-red-600" role="alert">
          Gagal memuat history PO: {fetchError}{' '}
          <button className="underline" onClick={loadHistories}>Coba lagi</button>
        </Card>
      ) : filteredHistories.length === 0 ? (
        <Card className="text-center py-14 space-y-2">
          <Archive size={28} className="mx-auto text-gray-300" />
          <p className="text-sm font-medium text-gray-600">
            {histories.length === 0
              ? 'Belum ada history kloter PO yang tersimpan.'
              : 'Tidak ada rekap PO yang cocok dengan filter saat ini.'}
          </p>
          <p className="text-xs text-gray-400 max-w-md mx-auto">
            Setiap kloter PO yang melewati jam 23.59 WIB di tanggal selesai (atau diarsipkan manual dari Kelola Batch) otomatis masuk ke laman ini dan bertahan selama 1 bulan.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredHistories.map(history => {
            const maxPorsi = Math.max(1, ...(history.scopedItems.map(i => i.total_porsi) || [1]))
            const sisaHari = daysRemaining(history.expires_at)

            return (
              <Card key={history.id} className="p-0 overflow-hidden border border-gray-200">
                {/* Header Kartu PO */}
                <div className="p-4 sm:p-5 bg-white border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base sm:text-lg font-bold text-gray-900">{history.judul}</h2>
                      <Badge variant="blue">{history.total_orders} pesanan</Badge>
                      <Badge variant="gray">{history.displayPorsi} porsi</Badge>
                    </div>
                    {history.ready_mulai && history.ready_selesai && (
                      <p className="text-xs text-gray-500 flex items-center gap-1.5">
                        <CalendarClock size={13} className="text-sage-600 flex-shrink-0" />
                        Jadwal PO: {formatReadyWindow(history.ready_mulai, history.ready_selesai)}
                      </p>
                    )}
                    <p className="text-[11px] text-amber-700 flex items-center gap-1.5">
                      <Clock size={12} className="flex-shrink-0" />
                      Terhapus otomatis pada {formatDateId(history.expires_at)}
                      {sisaHari !== null && ` (${sisaHari} hari lagi)`}
                    </p>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-4 flex-shrink-0">
                    <div className="md:text-right">
                      <p className="text-[11px] uppercase tracking-wide text-gray-400 font-semibold">
                        {categoryGroup === 'semua' ? 'Total Omset' : categoryGroup === 'makanan' ? 'Omset Makanan' : 'Omset Minuman'}
                      </p>
                      <p className="text-xl sm:text-2xl font-bold text-sage-700">{formatRupiah(history.displayOmset)}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={deletingId === history.id}
                      onClick={() => handleDelete(history)}
                      title="Hapus arsip history ini"
                    >
                      <Trash2 size={13} className="text-red-500" />
                    </Button>
                  </div>
                </div>

                {/* Highlight Menu Paling Laku: Makanan & Minuman */}
                {(history.topFood || history.topDrink) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-gray-100 bg-stone-50/70 border-b border-gray-100">
                    <div className="p-3.5 sm:px-5 flex items-center gap-3">
                      <div className="w-9 h-9 bg-sage-100 text-sage-700 flex items-center justify-center flex-shrink-0">
                        <UtensilsCrossed size={16} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold flex items-center gap-1">
                          <Trophy size={10} className="text-amber-500" /> Makanan Paling Laku
                        </p>
                        {history.topFood ? (
                          <p className="text-sm font-bold text-gray-800 truncate">
                            {history.topFood.nama_menu}{' '}
                            <span className="text-xs font-medium text-sage-700">
                              ({history.topFood.total_porsi} porsi · {formatRupiah(history.topFood.total_omset)})
                            </span>
                          </p>
                        ) : (
                          <p className="text-xs text-gray-400">Tidak ada pesanan makanan</p>
                        )}
                      </div>
                    </div>

                    <div className="p-3.5 sm:px-5 flex items-center gap-3">
                      <div className="w-9 h-9 bg-sky-100 text-sky-700 flex items-center justify-center flex-shrink-0">
                        <Coffee size={16} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold flex items-center gap-1">
                          <Trophy size={10} className="text-amber-500" /> Minuman Paling Laku
                        </p>
                        {history.topDrink ? (
                          <p className="text-sm font-bold text-gray-800 truncate">
                            {history.topDrink.nama_menu}{' '}
                            <span className="text-xs font-medium text-sky-700">
                              ({history.topDrink.total_porsi} porsi · {formatRupiah(history.topDrink.total_omset)})
                            </span>
                          </p>
                        ) : (
                          <p className="text-xs text-gray-400">Tidak ada pesanan minuman</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Tabel Rincian Menu Terjual */}
                <div className="overflow-x-auto">
                  {history.scopedItems.length === 0 ? (
                    <p className="text-center py-6 text-xs text-gray-400">Belum ada item terjual pada kloter ini.</p>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-400 w-10">#</th>
                          <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-400">Menu</th>
                          <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-400">Kategori</th>
                          <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-400 min-w-[150px]">Laku (Porsi)</th>
                          <th className="text-right px-4 py-2.5 text-xs font-semibold text-gray-400">Omset</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {history.scopedItems.map((item, idx) => (
                          <tr key={`${item.nama_menu}-${item.kategori}`} className="hover:bg-gray-50/60">
                            <td className="px-4 py-2.5 text-xs font-semibold text-gray-400">{idx + 1}</td>
                            <td className="px-4 py-2.5 font-medium text-gray-800">{item.nama_menu}</td>
                            <td className="px-4 py-2.5">
                              <Badge variant={isDrinkCategory(item.kategori) ? 'blue' : 'green'}>
                                {item.kategori}
                              </Badge>
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-1.5 bg-gray-100 overflow-hidden max-w-[120px]">
                                  <div
                                    className={`h-full ${isDrinkCategory(item.kategori) ? 'bg-sky-500' : 'bg-sage-500'}`}
                                    style={{ width: `${Math.min(100, (item.total_porsi / maxPorsi) * 100)}%` }}
                                  />
                                </div>
                                <span className="text-xs font-semibold text-gray-700 whitespace-nowrap">
                                  {item.total_porsi} porsi
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-gray-800 whitespace-nowrap">
                              {formatRupiah(item.total_omset)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
