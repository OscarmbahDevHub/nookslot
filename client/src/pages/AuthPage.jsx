import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth-context'
import '../booking.css'

export default function AuthPage() {
  const { login, register, demoLogin } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ full_name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [demoError, setDemoError] = useState('')
  const [busy, setBusy] = useState(false)

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }))
  }

  function switchMode(next) {
    setMode(next)
    setError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)

    try {
      if (mode === 'login') {
        await login(form.email.trim(), form.password)
      } else {
        await register({
          full_name: form.full_name.trim(),
          email: form.email.trim(),
          password: form.password,
          role: 'owner',
        })
      }
      navigate('/dashboard')
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  async function handleDemo() {
    setDemoError('')
    setBusy(true)

    try {
      await demoLogin()
      navigate('/dashboard')
    } catch (err) {
      setDemoError(err.message)
      setBusy(false)
    }
  }

  return (
    <section className="page">
      <h1>{mode === 'login' ? 'Welcome back' : 'Create your business account'}</h1>
      <p className="muted">
        {mode === 'login'
          ? 'Log in to manage your bookings.'
          : 'Set up your booking page and start taking payments.'}
      </p>

      <div style={{ margin: '20px 0 0' }}>
        <button
          type="button"
          className="btn btn-outline"
          style={{ width: '100%' }}
          disabled={busy}
          onClick={handleDemo}
        >
          {busy ? 'Please wait...' : 'Try the demo (no sign-up needed)'}
        </button>
        <p className="fine-print" style={{ marginTop: 8 }}>
          Opens a shared owner account with sample bookings. Anything you change may be
          reset later.
        </p>
        {demoError && (
          <p className="error" style={{ margin: '8px 0 0' }}>
            {demoError}
          </p>
        )}
      </div>

      <div className="auth-tabs">
        <button
          type="button"
          className={`auth-tab${mode === 'login' ? ' active' : ''}`}
          onClick={() => switchMode('login')}
        >
          Log in
        </button>
        <button
          type="button"
          className={`auth-tab${mode === 'signup' ? ' active' : ''}`}
          onClick={() => switchMode('signup')}
        >
          Sign up
        </button>
      </div>

      <form className="booking-form" onSubmit={handleSubmit}>
        {mode === 'signup' && (
          <div className="field">
            <label htmlFor="full_name">Your name</label>
            <input
              id="full_name"
              className="input"
              required
              value={form.full_name}
              onChange={(event) => update('full_name', event.target.value)}
            />
          </div>
        )}

        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            className="input"
            type="email"
            required
            value={form.email}
            onChange={(event) => update('email', event.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            className="input"
            type="password"
            required
            minLength={mode === 'signup' ? 8 : undefined}
            value={form.password}
            onChange={(event) => update('password', event.target.value)}
          />
          {mode === 'signup' && (
            <span className="fine-print">At least 8 characters.</span>
          )}
        </div>

        {error && <p className="error" style={{ margin: 0 }}>{error}</p>}

        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Please wait...' : mode === 'login' ? 'Log in' : 'Create account'}
        </button>
      </form>
    </section>
  )
}