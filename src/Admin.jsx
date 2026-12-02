import { useState } from 'react'
import { rpc } from './supabase.js'

const PW_KEY = 'oreo-cal-admin'

export default function Admin() {
  const [password, setPassword] = useState(() => {
    try {
      return sessionStorage.getItem(PW_KEY) || ''
    } catch {
      return ''
    }
  })
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')

  async function login(pw) {
    setError('')
    try {
      const data = await rpc('admin_list', { p_password: pw })
      setRows(data)
      try {
        sessionStorage.setItem(PW_KEY, pw)
      } catch {
        /* ignore */
      }
    } catch (e) {
      setError(e.message)
      setRows(null)
    }
  }

  return (
    <main className="page">
      <header>
        <h1>Calendar admin</h1>
        <p className="sub">
          Set the real flavor for each day. People see it after 8 PM ET once they've guessed.{' '}
          <a href="#">Back to calendar</a>
        </p>
      </header>

      {!rows ? (
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault()
            login(password)
          }}
        >
          <label htmlFor="pw">Admin password</label>
          <div className="row">
            <input
              id="pw"
              type="password"
              value={password}
              autoFocus
              onChange={(e) => setPassword(e.target.value)}
            />
            <button type="submit" disabled={!password}>
              Unlock
            </button>
          </div>
          {error && <p className="error">{error}</p>}
        </form>
      ) : (
        <section className="card">
          {rows.map((r) => (
            <AnswerRow key={r.day} row={r} password={password} />
          ))}
        </section>
      )}
    </main>
  )
}

function AnswerRow({ row, password }) {
  const [saved, setSaved] = useState(row.answer ?? '')
  const [value, setValue] = useState(row.answer ?? '')
  const [status, setStatus] = useState('')

  async function save(e) {
    e.preventDefault()
    setStatus('Saving…')
    try {
      await rpc('admin_set_answer', { p_password: password, p_day: row.day, p_answer: value })
      setSaved(value.trim())
      setValue(value.trim())
      setStatus('Saved')
    } catch (e) {
      setStatus(e.message)
    }
  }

  return (
    <form className="admin-row" onSubmit={save}>
      <span className="day">Dec {row.day}</span>
      <input
        value={value}
        maxLength={200}
        placeholder="Flavor"
        onChange={(e) => {
          setValue(e.target.value)
          setStatus('')
        }}
      />
      <button type="submit" disabled={value.trim() === saved}>
        Save
      </button>
      <span className="status">
        {status || `${row.guess_count} guess${row.guess_count === 1 ? '' : 'es'}`}
      </span>
    </form>
  )
}
