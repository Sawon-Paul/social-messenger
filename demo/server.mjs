// A small in-memory stand-in for Supabase, for demos and tests only.
// It covers the parts these apps use: sign-in, tables, row rules, file uploads and real-time updates.
// Data lives in memory and resets when the server stops. Never use it with real users.
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { WebSocketServer } from 'ws'

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const clone = (o) => structuredClone(o)

export function startServer(seed, port = 54399) {
  const db = clone(seed.tables)
  const users = clone(seed.users) // { id, email, password, user_metadata }
  const files = new Map(), codes = new Map(), otps = new Map(), refresh = new Map()
  const fks = seed.fks ?? {}
  const sockets = new Set(), links = new Map() // links: temporary addresses of private files
  for (const [name, text] of Object.entries(seed.files ?? {})) files.set(name, { body: Buffer.from(text), type: 'text/plain' })

  // ---------- sign-in ----------
  const publicUser = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: u.user_metadata ?? {}, identities: [{ id: u.id }], created_at: '2026-01-01T00:00:00Z' })
  const session = (u) => {
    const exp = Math.floor(Date.now() / 1000) + 3600, r = randomUUID()
    refresh.set(r, u.id)
    const access_token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp, session_id: r })}.ZGVtbw`
    return { access_token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: r, user: publicUser(u) }
  }
  const userFrom = (req) => {
    try {
      const p = JSON.parse(Buffer.from((req.headers.authorization ?? '').split(' ')[1].split('.')[1], 'base64url'))
      return users.find((u) => u.id === p.sub) ?? null
    } catch { return null }
  }

  // ---------- filters ----------
  const splitTop = (s) => { const out = []; let d = 0, q = false, cur = ''; for (const c of s) { if (c === '"') q = !q; if (!q && c === '(') d++; if (!q && c === ')') d--; if (c === ',' && !d && !q) { out.push(cur); cur = '' } else cur += c } if (cur) out.push(cur); return out }
  const val = (v) => (v?.startsWith?.('"') && v.endsWith('"') ? v.slice(1, -1).replace(/\\(.)/g, '$1') : v)
  const test = (row, col, expr) => {
    const m = expr.match(/^(not\.)?([a-z]+)\.([\s\S]*)$/); if (!m) return true
    const [, not, op, raw] = m, v = val(raw), a = row[col], s = a === null || a === undefined ? null : String(a)
    const like = (ci) => new RegExp('^' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\?%|\\\*/g, '.*').replace(/_/g, '.') + '$', ci ? 'i' : '').test(s ?? '')
    const cmp = () => (typeof a === 'number' ? a - Number(v) : /^\d{4}-\d\d-\d\d/.test(s ?? '') ? Date.parse(s) - Date.parse(v) : s < v ? -1 : s > v ? 1 : 0)
    const r = op === 'eq' ? s === v : op === 'neq' ? s !== v : op === 'is' ? (v === 'null' ? s === null : s === v)
      : op === 'in' ? splitTop(raw.slice(1, -1)).map(val).includes(s) : op === 'ilike' ? s !== null && like(true) : op === 'like' ? s !== null && like(false)
      : s === null ? false : op === 'gt' ? cmp() > 0 : op === 'gte' ? cmp() >= 0 : op === 'lt' ? cmp() < 0 : op === 'lte' ? cmp() <= 0 : true
    return not ? !r : r
  }
  const logic = (row, expr) => {
    const g = expr.match(/^(not\.)?(and|or)\(([\s\S]*)\)$/)
    if (g) { const parts = splitTop(g[3]), r = g[2] === 'and' ? parts.every((p) => logic(row, p)) : parts.some((p) => logic(row, p)); return g[1] ? !r : r }
    const i = expr.indexOf('.'); return test(row, expr.slice(0, i), expr.slice(i + 1))
  }

  // ---------- embedded selects ----------
  const project = (table, row, sel, user) => {
    if (!sel || sel === '*') return clone(row)
    const out = {}
    for (const part of splitTop(sel.replace(/\s+/g, ''))) {
      const m = part.match(/^(?:([\w]+):)?([\w]+)(?:!([\w!]+))?\(([\s\S]*)\)$/)
      if (part === '*') Object.assign(out, clone(row))
      else if (!m) { const [alias, col] = part.includes(':') ? part.split(':') : [part, part]; out[alias] = row[col] ?? null }
      else {
        const [, alias, name, hint, inner] = m, own = fks[table] ?? {}
        const hinted = hint?.split('!').find((h) => h !== 'inner' && h !== 'left')
        const col = own[name] ? name : Object.keys(own).find((c) => own[c] === name && (!hinted || hinted === c || hinted.includes(`_${c}_`)))
        if (col) { const target = db[own[col]].find((r) => r.id === row[col] && visible(own[col], r, user)); out[alias ?? name] = target ? project(own[col], target, inner, user) : null }
        else {
          const back = Object.keys(fks[name] ?? {}).find((c) => fks[name][c] === table)
          const kids = (db[name] ?? []).filter((r) => r[back] === row.id && visible(name, r, user))
          out[alias ?? name] = inner === 'count' ? [{ count: kids.length }] : kids.map((k) => project(name, k, inner, user))
        }
      }
    }
    return out
  }
  const allow = (table, row, user, op) => (seed.rls ? seed.rls(table, row, user, op, db) !== false : true)
  const visible = (table, row, user) => allow(table, row, user, 'select')

  // ---------- real time ----------
  const emit = (type, table, record, old) => {
    for (const s of sockets) for (const [topic, ch] of s.channels) {
      const ids = ch.changes.filter((c) => (c.event === '*' || c.event === type) && (!c.table || c.table === table) && (!c.filter || (() => { const [k, e] = c.filter.split(/=(.*)/s); return test(type === 'DELETE' ? old : record, k, e) })())).map((c) => c.id)
      if (!ids.length || !visible(table, type === 'DELETE' ? old : record, s.user)) continue
      const row = type === 'DELETE' ? old : record
      s.push(topic, 'postgres_changes', { ids, data: { type, schema: 'public', table, commit_timestamp: new Date().toISOString(), columns: Object.keys(row).map((name) => ({ name, type: typeof row[name] === 'boolean' ? 'bool' : typeof row[name] === 'number' ? 'int8' : typeof row[name] === 'object' && row[name] ? 'jsonb' : 'text' })), record: type === 'DELETE' ? {} : record, old_record: type === 'DELETE' ? { id: old.id } : type === 'UPDATE' ? { id: record.id } : {}, errors: null } })
    }
  }
  const api = {
    db,
    insert(table, row) {
      const full = { id: randomUUID(), created_at: new Date().toISOString(), ...(seed.defaults?.[table] ?? {}), ...row }
      for (const cols of seed.unique?.[table] ?? []) if (cols.every((c) => full[c] != null) && db[table].some((r) => cols.every((c) => r[c] === full[c]))) throw { status: 409, code: '23505', message: `duplicate key value violates unique constraint on ${table}` }
      db[table].push(full); emit('INSERT', table, full); seed.after?.(table, 'insert', full, api); return full
    },
    update(table, row, patch) { const before = clone(row); Object.assign(row, patch); emit('UPDATE', table, row); seed.after?.(table, 'update', row, api, before); return row },
    remove(table, row) {
      const i = db[table].indexOf(row); if (i < 0) return
      db[table].splice(i, 1); emit('DELETE', table, {}, row)
      for (const [t, cols] of Object.entries(fks)) for (const [c, target] of Object.entries(cols)) if (target === table) for (const kid of db[t].filter((r) => r[c] === row.id)) api.remove(t, kid)
      seed.after?.(table, 'delete', row, api)
    },
  }

  const addUser = (email, password, data) => { const u = { id: randomUUID(), email, password, user_metadata: data ?? {} }; users.push(u); seed.onSignup?.(u, api); return u }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`), path = url.pathname
    const chunks = []; for await (const c of req) chunks.push(c)
    const raw = Buffer.concat(chunks)
    const send = (status, body, headers = {}) => {
      res.writeHead(status, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*', ...(Buffer.isBuffer(body) ? {} : { 'content-type': 'application/json' }), ...headers })
      res.end(body === undefined ? '' : Buffer.isBuffer(body) ? body : JSON.stringify(body))
    }
    if (req.method === 'OPTIONS') return send(204)
    let body = {}; try { body = raw.length ? JSON.parse(raw) : {} } catch { /* file upload */ }
    try {
      if (seed.routes?.[path]) return send(200, seed.routes[path](body))
      // ----- auth -----
      if (path.startsWith('/auth/v1/')) {
        const p = path.slice(9), me = userFrom(req)
        if (p === 'authorize') { const code = randomUUID(); codes.set(code, users[0].id); const to = new URL(url.searchParams.get('redirect_to')); to.searchParams.set('code', code); return send(302, undefined, { location: to.href }) }
        if (p === 'token') {
          const g = url.searchParams.get('grant_type')
          const u = g === 'password' ? users.find((x) => x.email === body.email && x.password === body.password) : users.find((x) => x.id === (g === 'pkce' ? codes.get(body.auth_code) : refresh.get(body.refresh_token)))
          return u ? send(200, session(u)) : send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
        }
        if (p === 'signup') {
          if (users.some((u) => u.email === body.email)) return send(422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' })
          const u = addUser(body.email, body.password, body.data)
          if (seed.confirmEmail) { otps.set(body.email, '123456'); return send(200, publicUser(u)) }
          return send(200, session(u))
        }
        if (p === 'recover' && url.searchParams.get('redirect_to')) { const u = users.find((x) => x.email === body.email); if (u) { const code = `demo-${body.email}`, to = new URL(url.searchParams.get('redirect_to')); codes.set(code, u.id); to.searchParams.set('code', code); console.log(`Password email for ${body.email}: ${to.href}`) } }
        if (p === 'recover' || p === 'otp' || p === 'resend') { otps.set(body.email, '123456'); return send(200, {}) }
        if (p === 'verify') { const u = users.find((x) => x.email === body.email || x.pending === body.email); if (!u || body.token !== '123456') return send(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }); if (u.pending) { u.email = u.pending; delete u.pending } return send(200, session(u)) }
        if (p === 'logout') return send(204)
        if (p.startsWith('admin/users/') && req.method === 'GET') { const u = users.find((u) => u.id === p.split('/')[2]); return u ? send(200, { id: u.id, email: u.email, user_metadata: u.user_metadata ?? {}, app_metadata: {}, aud: 'authenticated' }) : send(404, { msg: 'User not found' }) }
        if (p.startsWith('admin/users/') && req.method === 'DELETE') { const id = p.split('/')[2], i = users.findIndex((u) => u.id === id); if (i >= 0) users.splice(i, 1); const prof = db.profiles?.find((r) => r.id === id); if (prof) api.remove('profiles', prof); return send(200, {}) }
        if (p === 'user') {
          if (!me) return send(401, { code: 401, error_code: 'no_authorization', msg: 'Not signed in' })
          if (req.method === 'PUT') { if (body.password) me.password = body.password; if (body.data) me.user_metadata = { ...me.user_metadata, ...body.data }; if (body.email) me.pending = body.email }
          return send(200, publicUser(me))
        }
        return send(404, { msg: 'Not in the demo server' })
      }
      // ----- files -----
      if (path.startsWith('/storage/v1/object/')) {
        const p = decodeURIComponent(path.slice(19)), me = userFrom(req)
        if (p.startsWith('public/')) { const f = !seed.privateBuckets?.includes(p.slice(7).split('/')[0]) && files.get(p.slice(7)); return f ? send(200, f.body, { 'content-type': f.type }) : send(404, { message: 'Object not found' }) }
        if (p.startsWith('sign/') && req.method === 'GET') { const link = links.get(url.searchParams.get('token')), f = link?.name === p.slice(5) && link.until > Date.now() && files.get(link.name); return f ? send(200, f.body, { 'content-type': f.type }) : send(400, { message: 'The link has expired' }) }
        if (p.startsWith('sign/')) { const name = p.slice(5); if (!me || !files.has(name) || seed.canRead?.(name, me, db) === false) return send(400, { statusCode: '404', error: 'not_found', message: 'Object not found' }); const token = randomUUID(); links.set(token, { name, until: Date.now() + body.expiresIn * 1000 }); return send(200, { signedURL: `/object/sign/${name}?token=${token}` }) }
        if (!me) return send(400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' })
        if (req.method === 'DELETE') { for (const k of body.prefixes ?? []) files.delete(`${p}/${k}`); return send(200, []) }
        let data = raw, type = req.headers['content-type'] ?? 'application/octet-stream'
        const bound = type.match(/boundary=(.+)$/)?.[1]
        if (bound) for (const part of splitBuffer(raw, `--${bound}`)) { const i = part.indexOf('\r\n\r\n'), head = part.subarray(0, Math.max(i, 0)).toString(); if (/filename=|name=""/.test(head)) { data = part.subarray(i + 4, part.length - 2); type = head.match(/content-type: *(.+)/i)?.[1].trim() ?? 'application/octet-stream' } }
        files.set(p, { body: data, type }); return send(200, { Key: p, path: p.split('/').slice(1).join('/'), Id: randomUUID() })
      }
      // ----- tables -----
      if (path.startsWith('/rest/v1/')) {
        const me = userFrom(req), name = path.slice(9)
        if (name.startsWith('rpc/')) { const fn = seed.rpc?.[name.slice(4)]; if (!fn) return send(404, { code: 'PGRST202', message: `Function ${name.slice(4)} not found` }); return send(200, fn(body, me, api) ?? null) }
        if (!db[name]) return send(404, { code: 'PGRST205', message: `Table ${name} not found` })
        const q = url.searchParams, sel = q.get('select'), prefer = req.headers.prefer ?? '', one = (req.headers.accept ?? '').includes('vnd.pgrst.object')
        const reserved = ['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']
        const match = (r) => [...q].every(([k, v]) => reserved.includes(k) || (k === 'or' || k === 'and' ? logic(r, k + v) : test(r, k, v)))
        const denied = () => { throw { status: me ? 403 : 401, code: '42501', message: `new row violates row-level security policy for table "${name}"` } }
        const secret = seed.hidden?.[name] ?? [], asked = splitTop((sel ?? '').replace(/\s+/g, ''))
        if (secret.length && (asked.includes('*') || (req.method === 'GET' && !sel) || secret.some((c) => asked.includes(c) || q.has(c)))) throw { status: 403, code: '42501', message: `permission denied for table ${name}` }
        let rows
        if (req.method === 'GET' || req.method === 'HEAD') rows = db[name].filter((r) => visible(name, r, me) && match(r))
        else if (req.method === 'POST') {
          rows = (Array.isArray(body) ? body : [body]).map((r) => {
            const keys = (q.get('on_conflict') ?? '').split(',').filter(Boolean), pk = keys.length ? keys : [seed.pk?.[name] ?? 'id']
            const old = prefer.includes('resolution=') && db[name].find((x) => pk.every((k) => x[k] === r[k]))
            if (old) { if (prefer.includes('ignore-duplicates')) return old; if (!allow(name, old, me, 'update')) denied(); return api.update(name, old, r) }
            if (!allow(name, r, me, 'insert')) denied()
            return api.insert(name, r)
          })
        } else {
          rows = db[name].filter((r) => visible(name, r, me) && match(r) && allow(name, r, me, req.method === 'PATCH' ? 'update' : 'delete'))
          if (req.method === 'PATCH') { rows.forEach((r) => api.update(name, r, body)) } else [...rows].forEach((r) => api.remove(name, r))
        }
        for (const o of (q.get('order') ?? '').split(',').filter(Boolean).reverse()) { const [c, dir] = o.split('.'), k = dir === 'desc' ? -1 : 1; rows = [...rows].sort((a, b) => (a[c] === b[c] ? 0 : a[c] == null ? 1 : b[c] == null ? -1 : a[c] < b[c] ? -k : k)) }
        const total = rows.length, from = Number(q.get('offset') ?? 0), lim = q.get('limit')
        rows = rows.slice(from, lim ? from + Number(lim) : undefined)
        const headers = { 'content-range': `${rows.length ? `${from}-${from + rows.length - 1}` : '*'}/${prefer.includes('count=') ? total : '*'}` }
        if (req.method === 'HEAD') return send(200, undefined, headers)
        if (req.method !== 'GET' && !prefer.includes('return=representation')) return send(req.method === 'POST' ? 201 : 204, undefined, headers)
        const out = rows.map((r) => project(name, r, sel, me))
        if (one) return out.length === 1 ? send(200, out[0], headers) : send(406, { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object', details: `The result contains ${out.length} rows` })
        return send(req.method === 'POST' ? 201 : 200, out, headers)
      }
      send(404, { message: 'Not in the demo server' })
    } catch (e) { if (!e.status) console.error('demo server:', e); send(e.status ?? 500, { code: e.code ?? 'XX000', message: e.message ?? String(e), details: null, hint: null }) }
  })

  const wss = new WebSocketServer({ server, path: '/realtime/v1/websocket' })
  wss.on('connection', (ws) => {
    const s = { ws, channels: new Map(), user: null, v2: false }
    s.push = (topic, event, payload, ref = null, join = null) => ws.send(JSON.stringify(s.v2 ? [join, ref, topic, event, payload] : { topic, event, payload, ref, join_ref: join }))
    sockets.add(s)
    const peers = (topic) => [...sockets].filter((o) => o.channels.has(topic))
    const leave = (topic) => { const ch = s.channels.get(topic); s.channels.delete(topic); if (ch?.meta) for (const o of peers(topic)) o.push(topic, 'presence_diff', { joins: {}, leaves: { [ch.key]: { metas: [ch.meta] } } }) }
    ws.on('message', (buf, binary) => {
      if (binary) { // Supabase packs broadcasts as: kind, five lengths, encoding, the five strings, then the content
        if (buf[0] !== 3) return
        let at = 7; const [join_ref, ref, topic, event] = [1, 2, 3, 4, 5].map((i) => buf.subarray(at, (at += buf[i])).toString())
        for (const o of peers(topic)) if (o !== s || s.channels.get(topic)?.self) o.push(topic, 'broadcast', { type: 'broadcast', event, payload: JSON.parse(buf.subarray(at)) })
        return s.push(topic, 'phx_reply', { status: 'ok', response: {} }, ref, join_ref)
      }
      const m = JSON.parse(buf); if (Array.isArray(m)) s.v2 = true
      const { topic, event, payload, ref, join_ref } = Array.isArray(m) ? { join_ref: m[0], ref: m[1], topic: m[2], event: m[3], payload: m[4] } : m
      const ok = (response = {}) => s.push(topic, 'phx_reply', { status: 'ok', response }, ref, join_ref)
      if (event === 'phx_join') {
        if (payload.access_token) s.user = userFrom({ headers: { authorization: `Bearer ${payload.access_token}` } })
        const changes = (payload.config?.postgres_changes ?? []).map((c, i) => ({ ...c, id: i + 1 }))
        s.channels.set(topic, { changes, key: payload.config?.presence?.key || randomUUID(), self: payload.config?.broadcast?.self })
        ok({ postgres_changes: changes })
        s.push(topic, 'presence_state', Object.fromEntries(peers(topic).map((o) => o.channels.get(topic)).filter((c) => c.meta).map((c) => [c.key, { metas: [c.meta] }])))
      } else if (event === 'phx_leave') { leave(topic); ok() }
      else if (event === 'access_token') { s.user = userFrom({ headers: { authorization: `Bearer ${payload.access_token}` } }) }
      else if (event === 'presence') {
        const ch = s.channels.get(topic); if (!ch) return
        if (payload.event === 'track') { const old = ch.meta; ch.meta = { phx_ref: randomUUID(), ...payload.payload }; for (const o of peers(topic)) o.push(topic, 'presence_diff', { joins: { [ch.key]: { metas: [ch.meta] } }, leaves: old ? { [ch.key]: { metas: [old] } } : {} }) }
        ok()
      } else if (event === 'broadcast') { for (const o of peers(topic)) if (o !== s || s.channels.get(topic)?.self) o.push(topic, 'broadcast', payload); ok() }
      else ok()
    })
    ws.on('close', () => { for (const t of [...s.channels.keys()]) leave(t); sockets.delete(s) })
  })
  return new Promise((done) => server.listen(port, '127.0.0.1', () => done({ api, users, close: () => { for (const s of sockets) s.ws.terminate(); server.closeAllConnections(); server.close() } })))
}

function splitBuffer(buf, sep) { const out = []; let i = 0, j; while ((j = buf.indexOf(sep, i)) !== -1) { out.push(buf.subarray(i, j)); i = j + sep.length + 2 } return out }
