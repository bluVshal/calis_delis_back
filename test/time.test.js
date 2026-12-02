import assert from 'node:assert/strict'
import { test } from 'node:test'
import { slotTimes } from '../src/lib/seed.js'
import { addDays, localDate, localTime, weekday } from '../src/lib/time.js'

test('dates follow Mauritius time, not the server’s', () => {
  // 21:30 UTC on 1 Dec is already 01:30 on 2 Dec in Mauritius.
  assert.equal(localDate(new Date('2026-12-01T21:30:00Z')), '2026-12-02')
  assert.equal(localTime('2026-12-02', 7).toISOString(), '2026-12-02T03:00:00.000Z')
})

test('date arithmetic crosses months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2027-03-01', -1), '2027-02-28')
  assert.equal(weekday('2026-12-07'), 1) // a Monday
})

test('no pickup slots on Mondays, 20 half-hour slots on open days', () => {
  const slots = slotTimes('2026-12-02')
  assert.ok(slots.every((s) => weekday(s.date) !== 1))
  const perDay = Object.groupBy(slots, (s) => s.date)
  assert.ok(Object.values(perDay).every((day) => day.length === 20))
})
