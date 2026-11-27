import { useState, useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import Navbar from './Navbar'
import { supabase } from '../../lib/supabase'
import './AppShell.css'

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [lowStockCount, setLowStockCount] = useState(0)

  useEffect(() => {
    fetchLowStock()
    const channel = supabase
      .channel('menu_stok')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu' }, fetchLowStock)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [])

  const fetchLowStock = async () => {
    try {
      const { data } = await supabase
        .from('menu')
        .select('id, stok_menu')
        .eq('aktif', true)
        .not('stok_menu', 'is', null)
        .lt('stok_menu', 5)
      if (data) setLowStockCount(data.length)
    } catch {}
  }

  return (
    <div className="app-layout flex h-[100dvh] bg-stone-50 overflow-hidden">
      <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Navbar setMobileOpen={setMobileOpen} lowStockCount={lowStockCount} />
        <main className="flex-1 overflow-y-auto p-4 md:p-6 scrollbar-thin relative">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
