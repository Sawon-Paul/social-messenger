import test from 'node:test'
import assert from 'node:assert/strict'
import { ago, callLength, merge, noticeText, reels, safeSearch, type Story, usernameProblem } from '../src/lib/social.ts'

const now = Date.parse('2027-01-10T12:00:00Z'), at = (min: number) => new Date(now - min * 6e4).toISOString()
const story = (id: string, user_id: string, min: number, left = 60) => ({ id, user_id, created_at: at(min), expires_at: at(-left) }) as Story

test('times read naturally', () => { assert.deepEqual([0, 5, 90, 1500, 4400].map((m) => ago(at(m), now)), ['just now', '5 min ago', '1 hr ago', 'yesterday', '3 days ago']) })
test('stories: mine first, then the newest person, expired ones gone', () => {
  const out = reels([story('a', 'x', 50), story('b', 'y', 10), story('c', 'me', 99), story('d', 'x', 5), story('e', 'z', 1, -1)], 'me', now)
  assert.deepEqual(out.map((r) => r.map((s) => s.id).join('')), ['c', 'ad', 'b'])
})
test('usernames and searches', () => { assert.equal(usernameProblem('tania_a'), null); assert.ok(usernameProblem('Ab')); assert.ok(usernameProblem('has space')); assert.equal(safeSearch('a%,id.eq.(1)'), 'a id.eq. 1') })
test('merging never unreads or repeats', () => {
  const m = (id: string, min: number, is_read = false) => ({ id, sender_id: 'a', receiver_id: 'b', content: id, is_read, created_at: at(min) })
  const out = merge([m('2', 1, true)], [m('1', 5), m('2', 1)]); assert.deepEqual(out.map((x) => [x.id, x.is_read]), [['1', false], ['2', true]])
})
test('notifications lead somewhere, and call lengths are readable', () => {
  assert.equal(noticeText({ id: '1', type: 'comment', is_read: false, created_at: '', metadata: { post_id: 'p' }, from: null }).href, '/post/p'); assert.equal(callLength(65), '1:05')
})
