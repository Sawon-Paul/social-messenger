// Data types, and small rules with no database or browser code, so they are easy to test.
export type Person = { id: string; full_name: string; username: string; avatar_url: string | null }
export type Post = { id: string; content: string; image_url: string | null; created_at: string; author: Person; likes: { user_id: string }[]; comments: { count: number }[] }
export type Comment = { id: string; content: string; created_at: string; author: Person }
export type Story = { id: string; user_id: string; media_url: string; src: string; media_type: 'image' | 'video'; created_at: string; expires_at: string; author: Person }
export type Message = { id: string; sender_id: string; receiver_id: string; content: string; is_read: boolean; created_at: string }
export type Notice = { id: string; type: string; is_read: boolean; created_at: string; metadata: { post_id?: string } | null; from: Person | null }

export const PERSON = 'id, full_name, username, avatar_url'
export const POST = `id, content, image_url, created_at, author:profiles!author_id(${PERSON}), likes:post_likes(user_id), comments:post_comments(count)`
export const DAY = 864e5

/** Characters that mean something in a database filter are taken out of searches. */
export const safeSearch = (text: string) => text.replace(/[,()"'\\%_*:@]/g, ' ').replace(/\s+/g, ' ').trim()
export const usernameProblem = (name: string) => (/^[a-z0-9_]{3,20}$/.test(name) ? null : 'Use 3 to 20 small letters, numbers or underscores for the username.')

export function ago(iso: string, now = Date.now()) {
  const min = Math.floor((now - Date.parse(iso)) / 6e4)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  if (min < 1440) return `${Math.floor(min / 60)} hr ago`
  if (min < 10080) return min < 2880 ? 'yesterday' : `${Math.floor(min / 1440)} days ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}
/** The date a camera burns into the corner of a print. */
export const stamp = (iso: string) => { const d = new Date(iso), two = (n: number) => String(n).padStart(2, '0'); return `’${two(d.getFullYear() % 100)} ${two(d.getMonth() + 1)} ${two(d.getDate())}` }

/** Adds messages without repeating any, oldest first. A message that was read stays read. */
export function merge(list: Message[], extra: Message[]) {
  const all = new Map(list.map((m) => [m.id, m]))
  for (const m of extra) all.set(m.id, { ...m, is_read: m.is_read || !!all.get(m.id)?.is_read })
  return [...all.values()].sort((a, b) => a.created_at.localeCompare(b.created_at))
}

/** One reel per person: mine first, then whoever posted most recently. Stories inside run oldest to newest. */
export function reels(stories: Story[], me: string, now = Date.now()) {
  const byPerson = new Map<string, Story[]>()
  for (const s of stories.filter((s) => Date.parse(s.expires_at) > now).sort((a, b) => a.created_at.localeCompare(b.created_at))) byPerson.set(s.user_id, [...(byPerson.get(s.user_id) ?? []), s])
  return [...byPerson.values()].sort((a, b) => Number(b[0].user_id === me) - Number(a[0].user_id === me) || b.at(-1)!.created_at.localeCompare(a.at(-1)!.created_at))
}

export function noticeText(n: Notice): { text: string; href: string } {
  const who = n.from?.full_name ?? 'Someone', post = n.metadata?.post_id ? `/post/${n.metadata.post_id}` : '/'
  switch (n.type) {
    case 'friend_request': return { text: `${who} wants to be friends`, href: '/friends' }
    case 'friend_accepted': return { text: `${who} accepted your friend request`, href: n.from ? `/u/${n.from.username}` : '/friends' }
    case 'post_like': return { text: `${who} liked your post`, href: post }
    case 'comment': return { text: `${who} commented on your post`, href: post }
    default: return { text: `${who} sent you something`, href: '/' }
  }
}
export const callLength = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
