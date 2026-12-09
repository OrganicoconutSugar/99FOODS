import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAllRows'
import { hasPosWorkflowSchema } from '../lib/posSchema'
import { refundTimeRange, jakartaDate, isPreorderTransaction, splitOmsetBySource } from '../lib/cashLedger'
import { formatRupiah, formatTanggal, toInputDate } from '../utils/format'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import Input from '../components/ui/Input'
import Badge from '../components/ui/Badge'
import { Download } from 'lucide-react'
import { BarChart, Bar, AreaChart, Area, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { format, startOfMonth, endOfMonth, subMonths } from 'date-fns'
import { id as localeId } from 'date-fns/locale'
import toast from 'react-hot-toast'
import { useChartSettings, ChartSettingsPanel, ChartToggleButton, CHART_THEMES } from '../components/ui/ChartSettings'
import DashboardIcon from '../components/ui/DashboardIcon'

const COLORS_CHANNEL = ['#f97316', '#3b82f6', '#22c55e', '#a855f7', '#f59e0b', '#ef4444']

function chartThemeColors(theme) {
  return CHART_THEMES[theme] || CHART_THEMES.sage
}

export default function Laporan() {
  const now = new Date()
  const [dateFrom, setDateFrom] = useState(format(startOfMonth(now), 'yyyy-MM-dd'))
  const [dateTo, setDateTo] = useState(format(endOfMonth(now), 'yyyy-MM-dd'))
  const [summary, setSummary] = useState({
    omset: 0, omsetKasir: 0, omsetPo: 0,
    modal: 0, untung: 0,
    transaksi: 0, transaksiKasir: 0, transaksiPo: 0,
    porsiKasir: 0, porsiPo: 0,
    pengeluaran: 0,
  })
  const [sourceFilter, setSourceFilter] = useState('semua')
  const [menuTab, setMenuTab] = useState('semua')
  const [topMenu, setTopMenu] = useState([])
  const [kasirMenu, setKasirMenu] = useState([])
  const [poMenu, setPoMenu] = useState([])
  const [channelData, setChannelData] = useState([])
  const [harian, setHarian] = useState([])
  const [transaksiList, setTransaksiList] = useState([])
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [fetchError, setFetchError] = useState('')
  const [legacySchema, setLegacySchema] = useState(false)
  const latestFetch = useRef(0)

  const chartSettings = useChartSettings('laporan')

  useEffect(() => {
    fetchAll()
    const channel = supabase.channel('laporan-transaksi-rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transaksi' }, () => fetchAll({ silent: true }))
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [dateFrom, dateTo])

  const fetchAll = async ({ silent = false } = {}) => {
    const request = ++latestFetch.current
    if (!silent) setLoading(true)
    setFetchError('')
    if (!dateFrom || !dateTo || dateFrom > dateTo) {
      setFetchError('Pilih rentang tanggal yang valid')
      if (!silent) setLoading(false)
      return
    }
    try {
      const workflowReady = await hasPosWorkflowSchema(supabase)
      if (request === latestFetch.current) setLegacySchema(!workflowReady)
      const refundRange = refundTimeRange(dateFrom, dateTo)
      const [trx, refunds, bahan, ops] = await Promise.all([
        fetchAllRows(() => {
          let query = supabase.from('transaksi')
            .select('id, kode, tanggal, channel, total_omset, total_modal, total_untung, catatan, transaksi_detail(nama_menu, jumlah_porsi, subtotal_omset)')
            .gte('tanggal', dateFrom).lte('tanggal', dateTo)
          if (workflowReady) query = query.in('payment_status', ['lunas', 'refund'])
          return query.order('id')
        }),
        workflowReady ? fetchAllRows(() => supabase.from('transaksi')
          .select('id, kode, channel, total_omset, refunded_at, refund_reason')
          .eq('payment_status', 'refund').gte('refunded_at', refundRange.from).lt('refunded_at', refundRange.through).order('id')) : Promise.resolve([]),
        fetchAllRows(() => supabase.from('pembelian_bahan')
          .select('id, tanggal, total').gte('tanggal', dateFrom).lte('tanggal', dateTo).order('id')),
        fetchAllRows(() => supabase.from('pengeluaran_operasional')
          .select('id, tanggal, jumlah').gte('tanggal', dateFrom).lte('tanggal', dateTo).order('id')),
      ])
      const split = splitOmsetBySource(trx, refunds)
      const totalOmset = split.totalOmset
      const totalBahan = bahan.reduce((sum, row) => sum + Number(row.total || 0), 0)
      const totalOps = ops.reduce((sum, row) => sum + Number(row.jumlah || 0), 0)
      if (request !== latestFetch.current) return

      const menus = {}
      const kasirMenus = {}
      const poMenus = {}
      const channels = {}
      const days = {}
      let porsiKasir = 0
      let porsiPo = 0
      const day = tanggal => (days[tanggal] ||= { tanggal, omset: 0, omsetKasir: 0, omsetPo: 0, modal: 0, operasional: 0 })

      trx.forEach(row => {
        const omset = Number(row.total_omset || 0)
        const isPo = isPreorderTransaction(row)
        day(row.tanggal).omset += omset
        if (isPo) day(row.tanggal).omsetPo += omset
        else day(row.tanggal).omsetKasir += omset

        const channelKey = isPo ? `PO (${row.channel})` : row.channel
        const channel = (channels[channelKey] ||= { channel: channelKey, omset: 0, count: 0 })
        channel.omset += omset
        channel.count += 1

        row.transaksi_detail?.forEach(detail => {
          const qty = Number(detail.jumlah_porsi || 0)
          const sub = Number(detail.subtotal_omset || 0)
          const menu = (menus[detail.nama_menu] ||= { nama: detail.nama_menu, porsi: 0, omset: 0 })
          menu.porsi += qty
          menu.omset += sub

          if (isPo) {
            porsiPo += qty
            const pm = (poMenus[detail.nama_menu] ||= { nama: detail.nama_menu, porsi: 0, omset: 0 })
            pm.porsi += qty
            pm.omset += sub
          } else {
            porsiKasir += qty
            const km = (kasirMenus[detail.nama_menu] ||= { nama: detail.nama_menu, porsi: 0, omset: 0 })
            km.porsi += qty
            km.omset += sub
          }
        })
      })
      refunds.forEach(row => {
        const d = day(jakartaDate(row.refunded_at))
        const amount = Number(row.total_omset || 0)
        d.omset -= amount
        if (isPreorderTransaction(row)) d.omsetPo -= amount
        else d.omsetKasir -= amount
      })
      bahan.forEach(row => { day(row.tanggal).modal += Number(row.total || 0) })
      ops.forEach(row => { day(row.tanggal).operasional += Number(row.jumlah || 0) })

      setSummary({
        omset: totalOmset,
        omsetKasir: split.kasirOmset,
        omsetPo: split.poOmset,
        modal: totalBahan,
        pengeluaran: totalOps,
        untung: totalOmset - totalBahan - totalOps,
        transaksi: trx.length,
        transaksiKasir: split.kasirCount,
        transaksiPo: split.poCount,
        porsiKasir,
        porsiPo,
      })
      setTopMenu(Object.values(menus).sort((a, b) => b.porsi - a.porsi))
      setKasirMenu(Object.values(kasirMenus).sort((a, b) => b.porsi - a.porsi))
      setPoMenu(Object.values(poMenus).sort((a, b) => b.porsi - a.porsi))
      setChannelData(Object.values(channels))
      setHarian(Object.values(days).sort((a, b) => a.tanggal.localeCompare(b.tanggal)).map(row => ({
        ...row,
        untung: row.omset - row.modal - row.operasional,
        label: format(new Date(row.tanggal + 'T00:00:00'), 'd/M', { locale: localeId }),
      })))
      setTransaksiList([
        ...trx.map(row => ({ ...row, recordDate: row.tanggal, isRefund: false })),
        ...refunds.map(row => ({ ...row, recordDate: jakartaDate(row.refunded_at), isRefund: true })),
      ].sort((a, b) => b.recordDate.localeCompare(a.recordDate)))
    } catch (error) {
      if (request === latestFetch.current) setFetchError(error.message || 'Gagal memuat laporan')
    } finally {
      if (!silent && request === latestFetch.current) setLoading(false)
    }
  }

  const handleExport = async () => {
    if (fetchError || loading) return
    setExporting(true)
    try {
      const XLSX = await import('xlsx')
      const ringkasan = [
        ['99Foods — Laporan Keuangan'],
        [`Periode: ${dateFrom} s/d ${dateTo}`],
        [],
        ['Total Omset (Gabungan)', summary.omset],
        ['  - Omset Kasir Langsung', summary.omsetKasir],
        ['  - Omset Pre-Order (PO)', summary.omsetPo],
        ['Modal Terpakai (Pembelian Bahan)', summary.modal],
        ['Laba Bersih (Kas)', summary.untung],
        ['Total Pengeluaran (Operasional)', summary.pengeluaran],
        [],
        ['Jumlah Transaksi Total', summary.transaksi],
        ['  - Transaksi Kasir Langsung', summary.transaksiKasir],
        ['  - Transaksi Pre-Order (PO)', summary.transaksiPo],
        ['Total Porsi Kasir Langsung', summary.porsiKasir],
        ['Total Porsi Pre-Order (PO)', summary.porsiPo],
      ]
      const trxRows = transaksiList.map(t => ({
        Tanggal: t.recordDate,
        Kode: t.kode,
        Sumber: isPreorderTransaction(t) ? 'Pre-Order (PO)' : 'Kasir Langsung',
        Channel: t.channel,
        Jenis: t.isRefund ? 'Refund' : 'Penjualan',
        'Omset (Rp)': (t.isRefund ? -1 : 1) * Number(t.total_omset || 0),
        Catatan: t.isRefund ? t.refund_reason || '' : t.catatan || '',
      }))
      const menuRows = topMenu.map((m, i) => ({
        Rank: i + 1,
        Menu: m.nama,
        'Total Porsi': m.porsi,
        'Omset (Rp)': m.omset,
      }))
      const poMenuRows = poMenu.map((m, i) => ({
        Rank: i + 1,
        'Menu Pre-Order': m.nama,
        'Total Porsi PO': m.porsi,
        'Omset PO (Rp)': m.omset,
      }))

      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ringkasan), 'Ringkasan')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(trxRows), 'Transaksi')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(menuRows), 'Menu Terlaris')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(poMenuRows), 'Penjualan PO (Porsi)')
      XLSX.writeFile(wb, `99foods_laporan_${dateFrom}_${dateTo}.xlsx`)
      toast.success('Laporan berhasil diunduh')
    } catch (err) {
      toast.error('Gagal export: ' + err.message)
    } finally {
      setExporting(false)
    }
  }

  const statItems = [
    { label: 'Total Omset', value: summary.omset, icon: 'revenue' },
    { label: 'Modal Terpakai', value: summary.modal, icon: 'expense' },
    { label: 'Laba Bersih (Kas)', value: summary.untung, icon: 'profit', sub: 'omset - bahan - operasional' },
    { label: 'Pengeluaran', value: summary.pengeluaran, icon: 'purchase' },
  ]

  const colors = chartThemeColors(chartSettings.settings.theme)
  const showOmset = chartSettings.settings.series.omset
  const showUntung = chartSettings.settings.series.untung && sourceFilter === 'semua'
  const activeOmsetKey = sourceFilter === 'kasir' ? 'omsetKasir' : sourceFilter === 'po' ? 'omsetPo' : 'omset'
  const activeOmsetName = sourceFilter === 'kasir' ? 'Omset Kasir Langsung' : sourceFilter === 'po' ? 'Omset Pre-Order (PO)' : 'Omset Total'
  const displayedMenus = menuTab === 'kasir' ? kasirMenu : menuTab === 'po' ? poMenu : topMenu

  const renderChartType = (data, height) => {
    const common = { data, margin: { top: 5, right: 10, left: 0, bottom: 0 } }
    switch (chartSettings.settings.type) {
      case 'line':
        return (
          <LineChart {...common}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis tickFormatter={v => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
            <Tooltip formatter={v => formatRupiah(v)} />
            <Legend />
            {showOmset && <Line type="monotone" dataKey={activeOmsetKey} name={activeOmsetName} stroke={colors.omset} strokeWidth={2} dot={{ r: 3 }} />}
            {showUntung && <Line type="monotone" dataKey="untung" name="Laba Kas" stroke={colors.untung} strokeWidth={2} dot={{ r: 3 }} />}
          </LineChart>
        )
      case 'area':
        return (
          <AreaChart {...common}>
            <defs>
              {showOmset && (
                <linearGradient id="gOmset" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={colors.omset} stopOpacity={0.15} />
                  <stop offset="95%" stopColor={colors.omset} stopOpacity={0} />
                </linearGradient>
              )}
              {showUntung && (
                <linearGradient id="gUntung" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={colors.untung} stopOpacity={0.15} />
                  <stop offset="95%" stopColor={colors.untung} stopOpacity={0} />
                </linearGradient>
              )}
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis tickFormatter={v => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
            <Tooltip formatter={v => formatRupiah(v)} />
            <Legend />
            {showOmset && <Area type="monotone" dataKey={activeOmsetKey} name={activeOmsetName} stroke={colors.omset} fill="url(#gOmset)" strokeWidth={1.5} />}
            {showUntung && <Area type="monotone" dataKey="untung" name="Laba Kas" stroke={colors.untung} fill="url(#gUntung)" strokeWidth={1.5} />}
          </AreaChart>
        )
      default: // bar
        return (
          <BarChart {...common}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis tickFormatter={v => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
            <Tooltip formatter={v => formatRupiah(v)} />
            <Legend />
            {showOmset && <Bar dataKey={activeOmsetKey} name={activeOmsetName} fill={colors.omset} radius={[4, 4, 0, 0]} />}
            {showUntung && <Bar dataKey="untung" name="Laba Kas" fill={colors.untung} radius={[4, 4, 0, 0]} />}
          </BarChart>
        )
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Laporan & Analitik</h1>
          <p className="text-sm text-gray-500">Rekap keuangan dan performa menu</p>
        </div>
        <Button onClick={handleExport} loading={exporting} disabled={loading || Boolean(fetchError)} variant="outline">
          <Download size={16} /> Export Excel
        </Button>
      </div>

      {fetchError && (
        <Card className="text-sm text-red-600" role="alert">
          Gagal memuat laporan: {fetchError}. Angka yang tampil mungkin berasal dari pemuatan sebelumnya. <button className="underline" onClick={fetchAll}>Coba lagi</button>
        </Card>
      )}
      {legacySchema && !fetchError && (
        <Card className="text-sm text-amber-700" role="status">Laporan menampilkan data dari struktur database lama. Perhitungan refund per tanggal akan aktif setelah migrasi POS dijalankan.</Card>
      )}
      {loading && <p className="text-sm text-gray-400" role="status">Memuat laporan...</p>}

      {/* Date Range */}
      <Card>
        <div className="flex flex-col sm:flex-row gap-3 items-end">
          <Input label="Dari Tanggal" type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
          <Input label="Sampai Tanggal" type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} />
          <div className="flex gap-2">
            {[
              { label: 'Bulan Ini', from: format(startOfMonth(now), 'yyyy-MM-dd'), to: format(endOfMonth(now), 'yyyy-MM-dd') },
              { label: 'Bulan Lalu', from: format(startOfMonth(subMonths(now, 1)), 'yyyy-MM-dd'), to: format(endOfMonth(subMonths(now, 1)), 'yyyy-MM-dd') },
            ].map(q => (
              <Button key={q.label} size="sm" variant="secondary" onClick={() => { setDateFrom(q.from); setDateTo(q.to) }}>
                {q.label}
              </Button>
            ))}
          </div>
        </div>
      </Card>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statItems.map(s => (
          <Card key={s.label} className="flex items-start gap-3 min-w-0">
            <div className="flex-shrink-0">
              <DashboardIcon name={s.icon} size={44} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-gray-400">{s.label}</p>
              <p className="font-bold text-gray-900 text-sm whitespace-nowrap">{formatRupiah(s.value)}</p>
              {s.sub && <p className="text-[10px] text-gray-400 mt-0.5">{s.sub}</p>}
            </div>
          </Card>
        ))}
      </div>

      {/* Pemisahan Omset: Kasir Langsung vs Pre-Order (PO) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">Omset Kasir Langsung</p>
            <p className="text-xl font-bold text-gray-900 mt-1">{formatRupiah(summary.omsetKasir)}</p>
            <p className="text-xs text-gray-500 mt-1">
              {summary.transaksiKasir} transaksi · {summary.porsiKasir} porsi terjual
            </p>
          </div>
          <DashboardIcon name="sales" size={44} />
        </Card>
        <Card className="flex items-center justify-between gap-4 border-l-4 border-l-sage-500 bg-sage-50/40">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-sage-700">Omset Pre-Order (PO)</p>
            <p className="text-xl font-bold text-gray-900 mt-1">{formatRupiah(summary.omsetPo)}</p>
            <p className="text-xs text-sage-700 mt-1">
              {summary.transaksiPo} transaksi PO lunas · <strong>{summary.porsiPo} porsi PO terjual</strong>
            </p>
          </div>
          <DashboardIcon name="preorder" size={44} />
        </Card>
      </div>

      {/* Chart Harian */}
      <Card className="relative">
        <div className="relative flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-sm font-semibold text-gray-700">Omset & Laba Kas Harian</h2>
          <div className="flex items-center gap-2">
            <div className="inline-flex border border-gray-200 bg-white">
              {[
                { label: 'Semua', value: 'semua' },
                { label: 'Kasir', value: 'kasir' },
                { label: 'Pre-Order', value: 'po' },
              ].map(f => (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setSourceFilter(f.value)}
                  className={`px-2.5 py-1 text-xs font-semibold border-r last:border-r-0 border-gray-200 transition-colors ${
                    sourceFilter === f.value ? 'bg-sage-500 text-white' : 'text-gray-600 hover:bg-sage-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative">
              <ChartToggleButton bind={chartSettings} />
              <ChartSettingsPanel bind={chartSettings} />
            </div>
          </div>
        </div>
        {harian.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-10">Tidak ada data periode ini</p>
        ) : (
          <ResponsiveContainer width="100%" height={chartSettings.settings.height}>
            {renderChartType(harian)}
          </ResponsiveContainer>
        )}
      </Card>

      {/* Laporan Penjualan Porsi Khusus Pre-Order (PO) */}
      <Card className="border-l-4 border-l-sage-500">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-gray-800">Laporan Penjualan Porsi — Khusus Pre-Order (PO)</h2>
            <p className="text-xs text-gray-400">
              Rekap jumlah porsi dan omset dari pesanan Pre-Order lunas periode {dateFrom} s/d {dateTo}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="green">{summary.porsiPo} total porsi PO</Badge>
            <Badge variant="blue">{summary.transaksiPo} transaksi PO</Badge>
            <span className="font-bold text-sage-700">{formatRupiah(summary.omsetPo)}</span>
          </div>
        </div>

        {poMenu.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-6">
            Belum ada penjualan Pre-Order lunas pada periode ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="text-left py-2 pr-4 font-semibold text-gray-500">#</th>
                  <th className="text-left py-2 pr-4 font-semibold text-gray-500">Menu Pre-Order</th>
                  <th className="text-right py-2 pr-4 font-semibold text-gray-500">Porsi Terjual</th>
                  <th className="text-right py-2 pr-4 font-semibold text-gray-500">Omset PO</th>
                  <th className="text-right py-2 font-semibold text-gray-500">Kontribusi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {poMenu.map((m, i) => {
                  const pct = summary.porsiPo > 0 ? Math.round((m.porsi / summary.porsiPo) * 100) : 0
                  return (
                    <tr key={m.nama} className="hover:bg-sage-50/40">
                      <td className="py-2.5 pr-4 text-gray-400">{i + 1}</td>
                      <td className="py-2.5 pr-4 font-medium text-gray-800">{m.nama}</td>
                      <td className="py-2.5 pr-4 text-right font-semibold text-sage-700">{m.porsi} porsi</td>
                      <td className="py-2.5 pr-4 text-right text-gray-800">{formatRupiah(m.omset)}</td>
                      <td className="py-2.5 text-right text-gray-500">{pct}%</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-gray-200 font-semibold text-gray-900">
                  <td colSpan={2} className="py-2.5 pr-4">Total Pre-Order (PO)</td>
                  <td className="py-2.5 pr-4 text-right text-sage-700">{summary.porsiPo} porsi</td>
                  <td className="py-2.5 pr-4 text-right">{formatRupiah(poMenu.reduce((s, m) => s + m.omset, 0))}</td>
                  <td className="py-2.5 text-right">100%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {/* Channel Pie + Top Menu */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card>
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Penjualan Bruto per Channel</h2>
          {channelData.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-10">Tidak ada data</p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={180}>
                <PieChart>
                  <Pie data={channelData} dataKey="omset" nameKey="channel" cx="50%" cy="50%" outerRadius={70} label={({ channel }) => channel}>
                    {channelData.map((_, i) => <Cell key={i} fill={COLORS_CHANNEL[i % COLORS_CHANNEL.length]} />)}
                  </Pie>
                  <Tooltip formatter={v => formatRupiah(v)} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-2 mt-2">
                {channelData.map((c, i) => (
                  <div key={c.channel} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full" style={{ background: COLORS_CHANNEL[i % COLORS_CHANNEL.length] }} />
                      <span className="text-gray-700">{c.channel}</span>
                    </div>
                    <span className="font-medium text-gray-800">{formatRupiah(c.omset)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>

        <Card className="xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-gray-700">Performa Menu</h2>
            <div className="inline-flex border border-gray-200 bg-white">
              {[
                { label: 'Semua', value: 'semua' },
                { label: 'Kasir Langsung', value: 'kasir' },
                { label: 'Khusus PO', value: 'po' },
              ].map(t => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setMenuTab(t.value)}
                  className={`px-2.5 py-1 text-xs font-semibold border-r last:border-r-0 border-gray-200 transition-colors ${
                    menuTab === t.value ? 'bg-sage-500 text-white' : 'text-gray-600 hover:bg-sage-50'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          {displayedMenus.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">Tidak ada data penjualan pada periode ini</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="text-left py-2 pr-4 font-semibold text-gray-500">#</th>
                    <th className="text-left py-2 pr-4 font-semibold text-gray-500">Menu</th>
                    <th className="text-right py-2 pr-4 font-semibold text-gray-500">Porsi Terjual</th>
                    <th className="text-right py-2 font-semibold text-gray-500">Omset</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {displayedMenus.map((m, i) => (
                    <tr key={m.nama} className="hover:bg-gray-50">
                      <td className="py-2.5 pr-4 text-gray-400">{i + 1}</td>
                      <td className="py-2.5 pr-4 font-medium text-gray-800">{m.nama}</td>
                      <td className="py-2.5 pr-4 text-right text-gray-600">{m.porsi} porsi</td>
                      <td className="py-2.5 text-right text-gray-800">{formatRupiah(m.omset)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
