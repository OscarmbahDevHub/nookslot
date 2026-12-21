import { useState } from 'react'
import { AuthContext } from './auth-context'

const STORAGE_KEY = 'nookslot_auth'
const EMPTY = { token: null, user: null }

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : EMPTY
  } catch {
    return EMPTY
  }
}

async function post(path, body) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error || 'Something went wrong')
  }
  return data
}

export default function AuthProvider({ children }) {
  const [auth, setAuth] = useState(loadSaved)

  function saveAuth(next) {
    setAuth(next)
    try {
      if (next.token) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } else {
        localStorage.removeItem(STORAGE_KEY)
      }
    } catch {
      // Storage can be blocked in private windows; the login still works until refresh
    }
  }

  async function login(email, password) {
    const data = await post('/api/auth/login', { email, password })
    saveAuth({ token: data.token, user: data.user })
    return data.user
  }

  async function demoLogin() {
    const data = await post('/api/auth/demo', {})
    saveAuth({ token: data.token, user: data.user })
    return data.user
  }

  async function register(fields) {
    await post('/api/auth/register', fields)
    return login(fields.email, fields.password)
  }

  function logout() {
    saveAuth(EMPTY)
  }

  const value = { token: auth.token, user: auth.user, login, demoLogin, register, logout }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}