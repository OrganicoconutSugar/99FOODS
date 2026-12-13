import { useEffect, useState } from 'react'
import { MessageSquareText, Plus, Save, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { fetchChatbotSettings, updateChatbotSettings } from '../../lib/chatbotApi'
import Card from '../ui/Card'
import Button from '../ui/Button'
import Input from '../ui/Input'

const EMPTY_FORM = {
  free_ongkir_max_km: '1.5',
  free_ongkir_note: '',
  po_open_promo: '',
  whatsapp_admin: '',
  instagram_handle: '',
  general_promos: [],
}

export default function ChatbotSettingsPanel() {
  const [form, setForm] = useState(EMPTY_FORM)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const res = await fetchChatbotSettings()
      const data = res.data || {}
      setForm({
        free_ongkir_max_km: String(data.free_ongkir_max_km ?? '1.5'),
        free_ongkir_note: data.free_ongkir_note || '',
        po_open_promo: data.po_open_promo || '',
        whatsapp_admin: data.whatsapp_admin || '',
        instagram_handle: data.instagram_handle || '',
        general_promos: Array.isArray(data.general_promos) && data.general_promos.length
          ? data.general_promos
          : [{ title: '', badge: 'PROMO', detail: '' }],
      })
    } catch (err) {
      toast.error(err.message || 'Gagal memuat pengaturan chatbot')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const updatePromo = (index, field, value) => {
    setForm(prev => ({
      ...prev,
      general_promos: prev.general_promos.map((item, i) => (
        i === index ? { ...item, [field]: value } : item
      )),
    }))
  }

  const addPromo = () => {
    if (form.general_promos.length >= 10) {
      return toast.error('Maksimal 10 promo aktif')
    }
    setForm(prev => ({
      ...prev,
      general_promos: [...prev.general_promos, { title: '', badge: 'PROMO', detail: '' }],
    }))
  }

  const removePromo = (index) => {
    if (form.general_promos.length <= 1) {
      return toast.error('Minimal harus ada 1 promo')
    }
    setForm(prev => ({
      ...prev,
      general_promos: prev.general_promos.filter((_, i) => i !== index),
    }))
  }

  const handleSave = async (e) => {
    e.preventDefault()
    const validPromos = form.general_promos
      .map(p => ({
        title: p.title.trim(),
        badge: (p.badge || 'PROMO').trim().toUpperCase(),
        detail: p.detail.trim(),
      }))
      .filter(p => p.title && p.detail)

    if (!validPromos.length) {
      return toast.error('Isi minimal 1 promo 99Foods lengkap dengan judul dan keterangannya')
    }

    setSaving(true)
    try {
      const res = await updateChatbotSettings({
        free_ongkir_max_km: Number(form.free_ongkir_max_km) || 1.5,
        free_ongkir_note: form.free_ongkir_note.trim(),
        po_open_promo: form.po_open_promo.trim(),
        whatsapp_admin: form.whatsapp_admin.trim() || null,
        instagram_handle: form.instagram_handle.trim() || null,
        general_promos: validPromos,
      })
      if (res?.data?.instagram_handle !== undefined) {
        setForm(f => ({ ...f, instagram_handle: res.data.instagram_handle || '' }))
      }
      toast.success('Pengaturan promo & chatbot berhasil disimpan!')
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan pengaturan chatbot')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <Card className="p-8 text-center text-sm text-gray-400">Memuat pengaturan promo &amp; chatbot...</Card>
  }

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <MessageSquareText size={16} className="text-sage-600" />
              Pengaturan Chatbot Publik &amp; Promo 99Foods
            </h2>
            <p className="text-xs text-gray-500">
              Chatbot tampil khusus di <strong>Landing Page (/)</strong> dan <strong>Pre-Order (/preorder)</strong>. Jadwal buka PO &amp; menu otomatis diambil live dari database, sedangkan promo, batas free ongkir, WhatsApp, dan Instagram 99Foods diatur di sini.
            </p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label="Maksimal Jarak Free Ongkir (km)"
            type="number"
            step="0.1"
            min="0.1"
            max="50"
            value={form.free_ongkir_max_km}
            onChange={e => setForm(f => ({ ...f, free_ongkir_max_km: e.target.value }))}
            required
          />
          <Input
            label="Nomor WhatsApp Admin (opsional)"
            type="text"
            maxLength={30}
            placeholder="0812xxxxxxxx"
            value={form.whatsapp_admin}
            onChange={e => setForm(f => ({ ...f, whatsapp_admin: e.target.value }))}
          />
          <Input
            label="Instagram 99Foods (opsional)"
            type="text"
            maxLength={80}
            placeholder="@99foods.id atau link IG"
            value={form.instagram_handle}
            onChange={e => setForm(f => ({ ...f, instagram_handle: e.target.value }))}
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">
            Penjelasan Ketentuan Free Ongkir
          </label>
          <textarea
            rows={2}
            maxLength={500}
            required
            value={form.free_ongkir_note}
            onChange={e => setForm(f => ({ ...f, free_ongkir_note: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 text-sm focus:outline-none focus:border-sage-500"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">
            Promo Khusus Saat PO Dibuka
          </label>
          <textarea
            rows={3}
            maxLength={600}
            required
            value={form.po_open_promo}
            onChange={e => setForm(f => ({ ...f, po_open_promo: e.target.value }))}
            placeholder="Contoh: Gratis 1 Es Teh Lemon untuk setiap transaksi PO minimal Rp50.000..."
            className="w-full px-3 py-2 border border-gray-200 text-sm focus:outline-none focus:border-sage-500"
          />
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-gray-900">Daftar Semua Promo 99Foods</h3>
            <p className="text-xs text-gray-400">Dijawab otomatis saat pelanggan bertanya &ldquo;Ada promo apa saja dari 99Foods?&rdquo;</p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={addPromo}>
            <Plus size={13} /> Tambah Promo
          </Button>
        </div>

        <div className="space-y-3">
          {form.general_promos.map((promo, idx) => (
            <div key={idx} className="p-3.5 border border-gray-200 bg-stone-50/70 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  maxLength={20}
                  value={promo.badge}
                  onChange={e => updatePromo(idx, 'badge', e.target.value)}
                  placeholder="Label (mis. ONGKIR)"
                  className="w-28 px-2.5 py-1.5 border border-gray-200 bg-white text-xs font-semibold uppercase focus:outline-none focus:border-sage-500"
                />
                <input
                  type="text"
                  maxLength={80}
                  required
                  value={promo.title}
                  onChange={e => updatePromo(idx, 'title', e.target.value)}
                  placeholder="Judul promo"
                  className="flex-1 min-w-[180px] px-2.5 py-1.5 border border-gray-200 bg-white text-sm font-medium focus:outline-none focus:border-sage-500"
                />
                <button
                  type="button"
                  onClick={() => removePromo(idx)}
                  className="p-1.5 border border-gray-200 bg-white text-red-500 hover:bg-red-50"
                  title="Hapus promo"
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <textarea
                rows={2}
                maxLength={300}
                required
                value={promo.detail}
                onChange={e => updatePromo(idx, 'detail', e.target.value)}
                placeholder="Penjelasan singkat syarat & manfaat promo..."
                className="w-full px-2.5 py-1.5 border border-gray-200 bg-white text-xs text-gray-700 focus:outline-none focus:border-sage-500"
              />
            </div>
          ))}
        </div>

        <div className="flex justify-end pt-2 border-t border-gray-100">
          <Button type="submit" loading={saving}>
            <Save size={14} /> Simpan Pengaturan Chatbot
          </Button>
        </div>
      </Card>
    </form>
  )
}
