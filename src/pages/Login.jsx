import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Button from '../components/ui/Button'
import Input from '../components/ui/Input'
import toast from 'react-hot-toast'
import logo from '../assets/element/logo.png'
import packagedFood from '../assets/landing/produk-kemasan.jpg'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import './Login.css'

export default function Login() {
  const { user, login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  if (user) return <Navigate to="/app" replace />

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!email || !password) {
      toast.error('Email dan password harus diisi')
      return
    }
    setLoading(true)
    try {
      await login(email, password)
      toast.success('Selamat datang!')
    } catch (err) {
      toast.error(err.message || 'Login gagal. Periksa email dan password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-story">
        <img className="login-story-photo" src={packagedFood} alt="" aria-hidden="true" />
        <Link to="/" className="login-brand" aria-label="Kembali ke 99Foods">
          <img src={logo} alt="" />
          <span>99Foods <b>|</b> One Bite At A Time</span>
        </Link>
        <div className="login-story-copy">
          <p>UNTUK TIM 99FOODS</p>
          <h1>SEMUA<br />LEBIH<br />RAPI.</h1>
          <span>Kelola transaksi, stok, dan laporan dalam satu tempat.</span>
        </div>
        <Link to="/" className="login-back"><ArrowLeft size={16} /> Kembali ke halaman utama</Link>
        <strong aria-hidden="true">99</strong>
      </section>

      <section className="login-form-side">
        <div className="login-content">
          <p className="login-eyebrow">AKSES DASHBOARD / 99FOODS</p>
          <h2>SELAMAT<br />DATANG.</h2>
          <p className="login-lead">Masuk untuk melihat aktivitas usahamu.</p>
          <div className="login-form">
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Email"
              type="email"
              placeholder="owner@99foods.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
            <Button type="submit" className="w-full mt-1" loading={loading} size="lg">
              Masuk <ArrowUpRight size={18} />
            </Button>
          </form>
          </div>
        </div>
        <p className="login-foot">BUMC 99Foods</p>
      </section>
    </main>
  )
}
