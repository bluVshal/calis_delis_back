import jwt from 'jsonwebtoken'
import { query } from '../db.js'
import { HttpError } from './errors.js'

const secret = process.env.JWT_SECRET
if (!secret || secret.length < 32) throw new Error('JWT_SECRET must be set to a random string of at least 32 characters.')

/** Creates a throwaway demo user and returns it with a token. Nobody signs up with real details. */
export async function demoLogin(role) {
  if (role !== 'customer' && role !== 'admin') throw new HttpError(400, 'Unknown demo role.')
  const name = role === 'admin' ? 'Demo manager' : `Guest ${1000 + Math.floor(Math.random() * 9000)}`
  const { rows: [user] } = await query(
    'INSERT INTO users (role, display_name) VALUES ($1, $2) RETURNING id, role, display_name', [role, name],
  )
  // The nightly reset deletes every user, so a token never needs to outlive a day.
  const token = jwt.sign({ sub: String(user.id), role: user.role }, secret, { expiresIn: '24h' })
  return { token, user }
}

/** Middleware: loads the signed-in user into req.user, or answers 401. */
export function requireUser(role) {
  return async (req, _res, next) => {
    const header = req.get('authorization') ?? ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : null
    let payload
    try {
      payload = jwt.verify(token ?? '', secret)
    } catch {
      throw new HttpError(401, 'Please sign in with a demo account.')
    }
    // The user may have been removed by the nightly reset since the token was issued.
    const { rows: [user] } = await query('SELECT id, role, display_name FROM users WHERE id = $1', [Number(payload.sub)])
    if (!user) throw new HttpError(401, 'Your demo session has ended. Please sign in again.')
    if (role && user.role !== role) throw new HttpError(403, 'This page is for the demo manager.')
    req.user = user
    next()
  }
}
