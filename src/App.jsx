import { useCallback, useEffect, useState } from 'react'
import { rpc } from './supabase.js'
import { formatCountdown, formatPoints, todayInDecemberET } from './time.js'

const NAME_KEY = 'oreo-cal-name'

function loadName() {
  try {
    return localStorage.getItem(NAME_KEY) || ''
  } catch {
    return ''
  }
}

function saveName(name) {
  try {
    if (name) localStorage.setItem(NAME_KEY, name)
    else localStorage.removeItem(NAME_KEY)
  } catch {
    /* private mode etc. — name just won't be remembered */
  }
}

export default function App() {
  const [name, setName] = useState(loadName)
  const [selected, setSelected] = useState(() => todayInDecemberET() ?? 1)
  const [overview, setOverview] = useState([])
  const [standings, setStandings] = useState([])
  const [error, setError] = useState('')

  const refreshOverview = useCallback(async () => {
    if (!name) return
    try {
      const [o, s] = await Promise.all([
        rpc('get_overview', { p_name: name }),
        rpc('get_leaderboard'),
      ])
      setOverview(o)
      setStandings(s)
    } catch (e) {
      setError(e.message)
    }
  }, [name])

  useEffect(() => {
    refreshOverview()
  }, [refreshOverview])

  if (!name) {
    return (
      <main className="page">
        <Header />
        <NameForm
          onSubmit={(n) => {
            saveName(n)
            setName(n)
          }}
        />
      </main>
    )
  }

  const today = todayInDecemberET()

  return (
    <main className="page">
      <Header />
      <p className="whoami">
        Guessing as <strong>{name}</strong>{' '}
        <button
          className="link"
          onClick={() => {
            saveName('')
            setName('')
            setOverview([])
          }}
        >
          not you?
        </button>
      </p>

      {error && <p className="error">{error}</p>}

      <div className="grid" role="list">
        {Array.from({ length: 24 }, (_, i) => i + 1).map((d) => {
          const info = overview.find((o) => o.day === d)
          const open = info?.is_open
          const classes = [
            'door',
            d === selected && 'selected',
            !open && 'locked',
            info?.has_guessed && 'guessed',
            d === today && 'today',
          ]
            .filter(Boolean)
            .join(' ')
          return (
            <button
              key={d}
              role="listitem"
              className={classes}
              onClick={() => setSelected(d)}
              title={info?.has_guessed ? 'You guessed' : open ? 'Open' : 'Locked'}
            >
              <span className="num">{d}</span>
              {info?.has_guessed && <span className="check">✓</span>}
            </button>
          )
        })}
      </div>

      <DayView key={`${selected}-${name}`} day={selected} name={name} onChange={refreshOverview} />

      <Standings rows={standings} name={name} />
    </main>
  )
}

function Header() {
  return (
    <header>
      <h1>Oreo Advent Calendar</h1>
      <p className="sub">Guess today's flavor. The answer unlocks at 8 PM ET, but only if you've guessed.</p>
    </header>
  )
}

function NameForm({ onSubmit }) {
  const [value, setValue] = useState('')
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault()
        const n = value.trim().replace(/\s+/g, ' ')
        if (n) onSubmit(n)
      }}
    >
      <label htmlFor="name">What's your name?</label>
      <p className="hint">Use the same name every day so your guesses line up.</p>
      <div className="row">
        <input
          id="name"
          value={value}
          maxLength={40}
          autoFocus
          autoComplete="given-name"
          onChange={(e) => setValue(e.target.value)}
          placeholder="Your name"
        />
        <button type="submit" disabled={!value.trim()}>
          Continue
        </button>
      </div>
    </form>
  )
}

function DayView({ day, name, onChange }) {
  const [data, setData] = useState(null)
  const [guess, setGuess] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now())

  const load = useCallback(async () => {
    try {
      const d = await rpc('get_day', { p_day: day, p_name: name })
      setData(d)
      setError('')
      return d
    } catch (e) {
      setError(e.message)
    }
  }, [day, name])

  // Initial load fills the input with your existing guess.
  useEffect(() => {
    load().then((d) => setGuess(d?.my_guess ?? ''))
  }, [load])

  // Keep the clock ticking, refresh periodically and when the tab regains focus.
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000)
    const poll = setInterval(load, 30000)
    const onVis = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(tick)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [load])

  // Refetch right when 8 PM hits so the answer appears without a reload.
  const revealMs = data ? new Date(data.reveals_at).getTime() : null
  const openMs = data ? new Date(data.opens_at).getTime() : null
  const crossedReveal = data && !data.is_revealed && now >= revealMs
  const crossedOpen = data && !data.is_open && now >= openMs
  useEffect(() => {
    if (crossedReveal || crossedOpen) {
      load()
      onChange()
    }
  }, [crossedReveal, crossedOpen, load, onChange])

  if (!data) {
    return <section className="card">{error ? <p className="error">{error}</p> : <p>Loading…</p>}</section>
  }

  if (!data.is_open) {
    return (
      <section className="card">
        <h2>Day {day}</h2>
        <p>
          This door opens on December {day}. ({formatCountdown(openMs - now)} to go)
        </p>
      </section>
    )
  }

  const hasGuessed = data.my_guess != null
  const changed = guess.trim() !== (data.my_guess ?? '')

  async function submit(e) {
    e.preventDefault()
    if (!guess.trim()) return
    setBusy(true)
    try {
      await rpc('submit_guess', { p_day: day, p_name: name, p_guess: guess.trim() })
      const d = await load()
      setGuess(d?.my_guess ?? guess.trim())
      onChange()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card">
      <h2>Day {day}</h2>

      <form onSubmit={submit}>
        <label htmlFor="guess">{hasGuessed ? 'Your guess' : 'What flavor do you think it is?'}</label>
        <div className="row">
          <input
            id="guess"
            value={guess}
            maxLength={200}
            onChange={(e) => setGuess(e.target.value)}
            placeholder="e.g. Mint"
          />
          <button type="submit" disabled={busy || !guess.trim() || (hasGuessed && !changed)}>
            {busy ? 'Saving…' : hasGuessed ? 'Update' : 'Submit'}
          </button>
        </div>
      </form>

      {error && <p className="error">{error}</p>}

      <Answer data={data} hasGuessed={hasGuessed} msLeft={revealMs - now} />

      {hasGuessed ? (
        <div className="guessers">
          <h3>
            {data.guesses.length} {data.guesses.length === 1 ? 'person has' : 'people have'} guessed
          </h3>
          <ul>
            {data.guesses.map((g) => (
              <li key={g.name}>
                <span className="who">{g.name}</span>
                {data.is_revealed && (
                  <span className="what">
                    {g.guess}
                    {g.points != null && <span className="pts">{formatPoints(g.points)}</span>}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {!data.is_revealed && <p className="hint">Everyone's guesses show up at 8 PM ET.</p>}
        </div>
      ) : (
        <p className="hint">Submit a guess to see who else has guessed.</p>
      )}
    </section>
  )
}

function Answer({ data, hasGuessed, msLeft }) {
  // The real answer is never sent to the browser until it's allowed, so the
  // blurred text is always a placeholder.
  let caption
  if (!data.is_revealed) caption = `Revealed at 8 PM ET · ${formatCountdown(msLeft)}`
  else if (!hasGuessed) caption = 'Guess to unlock the answer'
  else if (!data.answer) caption = "It's past 8 PM, but the answer hasn't been posted yet"

  return (
    <div className="answer">
      <span className="label">The real flavor</span>
      {data.answer ? (
        <>
          <span className="value">{data.answer}</span>
          {data.my_points != null && (
            <span className="caption">
              You got {formatPoints(data.my_points)} {Number(data.my_points) === 1 ? 'point' : 'points'}
            </span>
          )}
        </>
      ) : (
        <>
          <span className="value blurred" aria-hidden="true">
            Secret Flavor
          </span>
          <span className="caption">{caption}</span>
        </>
      )}
    </div>
  )
}

function Standings({ rows, name }) {
  if (!rows.length) return null
  const me = name.trim().toLowerCase()
  return (
    <section className="card standings">
      <h2>Standings</h2>
      <ol>
        {rows.map((r, i) => (
          <li key={r.name} className={r.name.toLowerCase() === me ? 'me' : undefined}>
            <span className="rank">{i + 1}</span>
            <span className="who">{r.name}</span>
            <span className="total">{formatPoints(r.total)}</span>
          </li>
        ))}
      </ol>
      <p className="hint">Points count once each day's answer is revealed at 8 PM ET.</p>
    </section>
  )
}
