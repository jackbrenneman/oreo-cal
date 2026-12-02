const ET = 'America/New_York'

// Today's day-of-December in Eastern time, or null outside Dec 1–24.
export function todayInDecemberET() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: ET,
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(new Date())
  const month = Number(parts.find((p) => p.type === 'month').value)
  const day = Number(parts.find((p) => p.type === 'day').value)
  return month === 12 && day >= 1 && day <= 24 ? day : null
}

export function formatCountdown(ms) {
  if (ms <= 0) return '0s'
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${sec}s`
  return `${sec}s`
}
