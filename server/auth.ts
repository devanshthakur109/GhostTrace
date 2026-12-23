import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import type { PGlite } from '@electric-sql/pglite'
import type { Request, Response, Router } from 'express'
import type { User } from '../shared/workspace.ts'

const cookie = 'gt_session'
const cookieOptions = { httpOnly: true, sameSite: 'strict', path: '/api' } as const
const lifetime = 7 * 24 * 60 * 60 * 1000
const digest = (value: string) => createHash('sha256').update(value).digest('hex')

function sessionId(req: Request) {
  const raw = req.headers.cookie?.split(/;\s*/).find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1)
  return raw && /^[a-f0-9]{64}$/.test(raw) ? digest(raw) : ''
}

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 },
      (err, result) => err ? reject(err) : resolve(result))
  })
}

async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  const key = await derive(password, salt)
  return 'scrypt-v1:' + salt + ':' + key.toString('hex')
}

async function verify(password: string, stored?: string) {
  const [, salt, hex] = stored?.split(':') ?? []
  // Spend the same password derivation work even if the email was not found.
  const key = await derive(password, salt || 'missing-account')
  return Boolean(hex && timingSafeEqual(key, Buffer.from(hex, 'hex')))
}

async function signIn(db: PGlite, req: Request, res: Response, userId: string) {
  const token = randomBytes(32).toString('hex')
  await db.transaction(async tx => {
    await tx.query('DELETE FROM login_sessions WHERE digest=$1 OR expires_at <= now()', [sessionId(req)])
    await tx.query('INSERT INTO login_sessions (digest,user_id,expires_at) VALUES ($1,$2,$3)',
      [digest(token), userId, new Date(Date.now() + lifetime)])
  })
  res.cookie(cookie, token, { ...cookieOptions, maxAge: lifetime })
}

export function addAuthentication(router: Router, db: PGlite) {
  // Per-process limit for this single-device app, including simultaneous expensive hashes.
  let attempts: number[] = []
  let running = 0
  for (const mode of ['signup', 'login']) {
    router.post('/' + mode, async (req, res) => {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
      const password = req.body?.password
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: 'Enter a valid email address.' })
      }
      if (typeof password !== 'string' || password.length < 10 || password.length > 128 || !password.trim()) {
        return res.status(400).json({ error: 'Use a password with 10 to 128 characters.' })
      }
      if (mode === 'signup' && (!name || name.length > 60)) {
        return res.status(400).json({ error: 'Enter your name using up to 60 characters.' })
      }
      attempts = attempts.filter(time => time > Date.now() - 60_000)
      if (attempts.length >= 15 || running >= 2) {
        return res.status(429).json({ error: 'Too many attempts. Please try again in a minute.' })
      }
      attempts.push(Date.now())
      running++
      try {
        let id: string
        if (mode === 'signup') {
          id = randomUUID()
          const result = await db.query(
            'INSERT INTO users (id,name,email,password_hash) VALUES ($1,$2,$3,$4) ON CONFLICT (email) DO NOTHING RETURNING id',
            [id, name, email, await hashPassword(password)]
          )
          if (!result.rows.length) return res.status(409).json({ error: 'This email is already registered. Try signing in.' })
        } else {
          const { rows } = await db.query<{ id: string; password_hash: string }>(
            'SELECT id,password_hash FROM users WHERE email=$1', [email])
          if (!await verify(password, rows[0]?.password_hash)) {
            return res.status(401).json({ error: 'Email or password is incorrect.' })
          }
          id = rows[0].id
        }
        await signIn(db, req, res, id)
        res.status(mode === 'signup' ? 201 : 200).json({ ok: true })
      } finally {
        running--
      }
    })
  }

  router.post('/logout', async (req, res) => {
    await db.query('DELETE FROM login_sessions WHERE digest=$1', [sessionId(req)])
    res.clearCookie(cookie, cookieOptions).json({ ok: true })
  })

  router.use(async (req, res, next) => {
    const token = sessionId(req)
    const user = token && (await db.query<User>(
      `SELECT u.id,u.name,u.email FROM users u JOIN login_sessions s ON s.user_id=u.id
       WHERE s.digest=$1 AND s.expires_at > now()`, [token]
    )).rows[0]
    if (!user) return res.status(401).json({ error: 'Please sign in to continue.' })
    res.locals.user = user
    next()
  })
}
