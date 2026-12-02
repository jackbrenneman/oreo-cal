import { useEffect, useState } from 'react'
import { rpc } from './supabase.js'
import { formatPoints } from './time.js'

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
          Set the real flavor for each day and score everyone's guesses from 0 to 1. People see both after 8 PM ET once they've guessed.{' '}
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
  const [scoring, setScoring] = useState(false)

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
    <div className="admin-day">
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
          {row.guess_count > 0 && (
            <>
              {' · '}
              <button type="button" className="link" onClick={() => setScoring(!scoring)}>
                {scoring ? 'Hide scoring' : 'Score guesses'}
              </button>
            </>
          )}
        </span>
      </form>
      {scoring && <ScorePanel day={row.day} password={password} />}
    </div>
  )
}

function ScorePanel({ day, password }) {
  const [guesses, setGuesses] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    rpc('admin_day_guesses', { p_password: password, p_day: day })
      .then(setGuesses)
      .catch((e) => setError(e.message))
  }, [day, password])

  if (error) return <p className="error score-panel">{error}</p>
  if (!guesses) return <p className="hint score-panel">Loading…</p>

  return (
    <div className="score-panel">
      {guesses.map((g) => (
        <ScoreRow key={g.id} guess={g} password={password} />
      ))}
    </div>
  )
}

const QUICK = [0, 0.5, 1]

function ScoreRow({ guess, password }) {
  const initial = guess.points == null ? null : Number(guess.points)
  const [points, setPoints] = useState(initial)
  const [custom, setCustom] = useState(initial == null ? '' : formatPoints(initial))
  const [status, setStatus] = useState('')

  async function set(p) {
    if (p != null && (Number.isNaN(p) || p < 0 || p > 1)) {
      setStatus('Points must be between 0 and 1')
      setCustom(points == null ? '' : formatPoints(points))
      return
    }
    setStatus('Saving…')
    try {
      await rpc('admin_set_points', { p_password: password, p_guess_id: guess.id, p_points: p })
      setPoints(p)
      setCustom(p == null ? '' : formatPoints(p))
      setStatus(p == null ? 'Cleared' : 'Saved')
    } catch (e) {
      setStatus(e.message)
    }
  }

  return (
    <div className="score-row">
      <span>
        <strong>{guess.name}</strong> <span className="guess-text">{guess.guess}</span>
      </span>
      <span className="controls">
        {QUICK.map((q) => (
          <button key={q} type="button" className={points === q ? 'on' : undefined} onClick={() => set(q)}>
            {formatPoints(q)}
          </button>
        ))}
        <input
          type="number"
          min="0"
          max="1"
          step="0.05"
          inputMode="decimal"
          aria-label={`Points for ${guess.name}`}
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onBlur={() => {
            const p = custom.trim() === '' ? null : Number(custom)
            if (p !== points) set(p)
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </span>
      {status && <span className="saved">{status}</span>}
    </div>
  )
}
