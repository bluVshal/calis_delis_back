// The bakery is in Mauritius: UTC+4 all year, no daylight saving. Working with a
// fixed offset keeps the slot maths simple and the same on any server.
export const TIME_ZONE = 'Indian/Mauritius'
const OFFSET_MS = 4 * 60 * 60 * 1000

/** The calendar date in Mauritius for a moment in time, as 'YYYY-MM-DD'. */
export function localDate(when = new Date()) {
  return new Date(when.getTime() + OFFSET_MS).toISOString().slice(0, 10)
}

/** The moment it is `hours:minutes` on `date` ('YYYY-MM-DD') in Mauritius. */
export function localTime(date, hours, minutes = 0) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, hours, minutes) - OFFSET_MS)
}

/** `date` plus `days`, both as 'YYYY-MM-DD'. */
export function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

/** 0 for Sunday through 6 for Saturday. */
export function weekday(date) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}
