import { useEffect, useState } from 'react'
import { api } from '../api'
import '../booking.css'
import '../dashboard.css'
import '../manage.css'

export default function PayoutPanel({ business, token }) {
  const [reloadCount, setReloadCount] = useState(0)
  const [result, setResult] = useState({ key: -1, payout: null, banks: [], error: '' })
  const [form, setForm] = useState({ bank_code: '', account_number: '' })
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const [payout, banks] = await Promise.all([
          api(`/api/businesses/${business.id}/payout`, { token }),
          api('/api/banks', { token }),
        ])
        if (!cancelled) setResult({ key: reloadCount, payout, banks, error: '' })
      } catch (err) {
        if (!cancelled) {
          setResult({ key: reloadCount, payout: null, banks: [], error: err.message })
        }
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [reloadCount, business.id, token])

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)

    try {
      await api(`/api/businesses/${business.id}/payout`, {
        token,
        method: 'PUT',
        body: {
          bank_code: form.bank_code,
          account_number: form.account_number.trim(),
        },
      })
      setNotice('Payout account saved. Please check the account name below is correct.')
      setEditing(false)
      setForm({ bank_code: '', account_number: '' })
      setReloadCount((count) => count + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (result.key !== reloadCount) {
    return <p className="muted">Loading...</p>
  }
  if (result.error) {
    return <p className="error">{result.error}</p>
  }

  const { payout, banks } = result
  const yourShare = 100 - payout.platform_commission_percent
  const showForm = !payout.connected || editing

  return (
    <>
      {notice && <div className="notice-ok">{notice}</div>}

      <div className="section-head">
        <h2>Payouts</h2>
      </div>
      <p className="muted">
        Customers pay their deposit online. Paystack sends your share ({yourShare}%) to your
        bank account, and Nookslot keeps {payout.platform_commission_percent}%.
      </p>

      {!payout.connected && (
        <div className="notice-warn">
          No bank account yet. Until you add one, deposits are not sent to you.
        </div>
      )}

      {payout.connected && !editing && (
        <div className="card">
          <div>
            <h2>{payout.bank_name || 'Bank account'}</h2>
            <p>{payout.account_name || 'Account name not available'}</p>
            <p className="muted">Account ending {payout.account_last4}</p>
          </div>
          <div className="price">
            <button
              type="button"
              className="btn btn-outline btn-small"
              onClick={() => setEditing(true)}
            >
              Change
            </button>
          </div>
        </div>
      )}

      {showForm && (
        <form className="booking-form" style={{ marginTop: 16 }} onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="bank">Bank</label>
            <select
              id="bank"
              className="select"
              required
              value={form.bank_code}
              onChange={(event) => update('bank_code', event.target.value)}
            >
              <option value="">Choose your bank</option>
              {banks.map((bank) => (
                <option key={bank.code} value={bank.code}>
                  {bank.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="account">Account number</label>
            <input
              id="account"
              className="input"
              inputMode="numeric"
              maxLength={10}
              required
              value={form.account_number}
              onChange={(event) =>
                update('account_number', event.target.value.replace(/\D/g, ''))
              }
            />
            <span className="fine-print">10 digits.</span>
          </div>

          {error && (
            <p className="error" style={{ margin: 0 }}>
              {error}
            </p>
          )}

          <button className="btn" type="submit" disabled={busy}>
            {busy ? 'Saving...' : 'Save bank account'}
          </button>
          {editing && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setEditing(false)
                setError('')
              }}
            >
              Cancel
            </button>
          )}
          <p className="fine-print">
            Double-check these details. Once your business goes live, Paystack pays real
            money into this account.
          </p>
        </form>
      )}
    </>
  )
}