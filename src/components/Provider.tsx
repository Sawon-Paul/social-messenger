'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { type Message, PERSON, type Person } from '@/lib/social'

export type Me = Person & { email: string; bio: string | null }
export type Request = { id: string; person: Person }
export type Signal = { id: string; from_user: string; call_id: string; kind: 'offer' | 'answer' | 'end'; payload: { sdp?: string; video?: boolean; reason?: string } }
type Hub = {
  me: Me; friends: (Person & { row: string })[]; incoming: Request[]; sent: Request[]; online: Set<string>; connected: boolean
  unread: Record<string, number>; notices: number; reload: () => Promise<void>; markRead: (friend: string) => Promise<void>; setNotices: (n: number) => void
  setOpenChat: (id: string | null) => void; onMessage: (fn: (m: Message) => void) => () => void; onSignal: (fn: (s: Signal) => void) => () => void; onNotice: (fn: () => void) => () => void
}
const Context = createContext<Hub | null>(null)
export const useHub = () => { const hub = useContext(Context); if (!hub) throw new Error('useHub needs Provider'); return hub }

/** One set of listeners that any component can join. */
function useListeners<T>() {
  const all = useRef(new Set<(v: T) => void>())
  return { tell: useCallback((v: T) => all.current.forEach((fn) => fn(v)), []), join: useCallback((fn: (v: T) => void) => { all.current.add(fn); return () => void all.current.delete(fn) }, []) }
}

/** Who I am, my friends, unread counts and everything that arrives live, over one connection for the whole app. */
export default function Provider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null), [friends, setFriends] = useState<Hub['friends']>([]), [requests, setRequests] = useState<{ incoming: Request[]; sent: Request[] }>({ incoming: [], sent: [] })
  const [unread, setUnread] = useState<Record<string, number>>({}), [notices, setNotices] = useState(0), [online, setOnline] = useState<Set<string>>(new Set()), [connected, setConnected] = useState(true), [failed, setFailed] = useState(false)
  const messages = useListeners<Message>(), signals = useListeners<Signal>(), alerts = useListeners<void>(), openChat = useRef<string | null>(null)

  const reload = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return location.assign('/login')
    const id = session.user.id
    const [profile, pairs, asked, waiting, bell] = await Promise.all([
      supabase.from('profiles').select(`${PERSON}, bio`).eq('id', id).single(),
      supabase.from('friends').select(`id, a:profiles!user1(${PERSON}), b:profiles!user2(${PERSON})`).or(`user1.eq.${id},user2.eq.${id}`),
      supabase.from('friend_requests').select(`id, from:profiles!from_user(${PERSON}), to:profiles!to_user(${PERSON})`).eq('status', 'pending').or(`from_user.eq.${id},to_user.eq.${id}`),
      supabase.from('messages').select('sender_id').eq('receiver_id', id).eq('is_read', false).limit(1000),
      supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', id).eq('is_read', false),
    ])
    if (profile.error || pairs.error || asked.error) return setFailed(true)
    setFailed(false); setMe({ ...profile.data, email: session.user.email ?? '' })
    const rows = pairs.data as unknown as { id: string; a: Person; b: Person }[], reqs = asked.data as unknown as { id: string; from: Person; to: Person }[]
    setFriends(rows.map((r) => ({ ...(r.a.id === id ? r.b : r.a), row: r.id })).sort((a, b) => a.full_name.localeCompare(b.full_name)))
    setRequests({ incoming: reqs.filter((r) => r.to.id === id).map((r) => ({ id: r.id, person: r.from })), sent: reqs.filter((r) => r.from.id === id).map((r) => ({ id: r.id, person: r.to })) })
    const counts: Record<string, number> = {}
    for (const m of waiting.data ?? []) if (m.sender_id !== openChat.current) counts[m.sender_id] = (counts[m.sender_id] ?? 0) + 1
    setUnread(counts); setNotices(bell.count ?? 0)
  }, [])

  const id = me?.id
  const markRead = useCallback(async (friend: string) => {
    if (!id) return
    setUnread((u) => ({ ...u, [friend]: 0 }))
    await supabase.from('messages').update({ is_read: true }).eq('sender_id', friend).eq('receiver_id', id).eq('is_read', false)
  }, [id])
  const setOpenChat = useCallback((friend: string | null) => { openChat.current = friend; if (friend && document.visibilityState === 'visible') void markRead(friend) }, [markRead])

  useEffect(() => { const t = setTimeout(reload); return () => clearTimeout(t) }, [reload])
  const { tell: tellMessage } = messages, { tell: tellSignal } = signals, { tell: tellNotice } = alerts
  useEffect(() => {
    if (!id) return
    const to = (table: string, column: string) => ({ schema: 'public', table, filter: `${column}=eq.${id}` })
    const feed = supabase.channel(`hub-${id}`)
      .on('postgres_changes', { event: 'INSERT', ...to('messages', 'receiver_id') }, ({ new: row }) => {
        const m = row as Message; tellMessage(m)
        if (openChat.current === m.sender_id && document.visibilityState === 'visible') void markRead(m.sender_id)
        else setUnread((u) => ({ ...u, [m.sender_id]: (u[m.sender_id] ?? 0) + 1 }))
      })
      .on('postgres_changes', { event: 'INSERT', ...to('messages', 'sender_id') }, ({ new: row }) => tellMessage(row as Message))
      .on('postgres_changes', { event: 'UPDATE', ...to('messages', 'sender_id') }, ({ new: row }) => tellMessage(row as Message))
      .on('postgres_changes', { event: 'INSERT', ...to('notifications', 'user_id') }, () => { setNotices((n) => n + 1); tellNotice(); void reload() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests' }, () => void reload())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friends' }, () => void reload())
      .subscribe((s) => { if (s !== 'CLOSED') setConnected(s === 'SUBSCRIBED') })
    // Calls have their own channel, so the rest keeps working on a database that isn't set up for them yet.
    const calls = supabase.channel(`calls-${id}`).on('postgres_changes', { event: 'INSERT', ...to('call_signals', 'to_user') }, ({ new: row }) => { tellSignal(row as Signal); void supabase.from('call_signals').delete().eq('id', (row as Signal).id) }).subscribe()
    const presence = supabase.channel('hub-online', { config: { presence: { key: id } } })
    presence.on('presence', { event: 'sync' }, () => setOnline(new Set(Object.keys(presence.presenceState())))).subscribe((s) => { if (s === 'SUBSCRIBED') void presence.track({ here: true }) })
    const back = () => { if (document.visibilityState === 'visible' && openChat.current) void markRead(openChat.current) }
    document.addEventListener('visibilitychange', back)
    return () => { document.removeEventListener('visibilitychange', back); for (const c of [feed, calls, presence]) void supabase.removeChannel(c) }
  }, [id, markRead, reload, tellMessage, tellNotice, tellSignal])

  if (failed && !me) return <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center"><h1 className="text-3xl">ConnectHub couldn’t load</h1><p>Check your connection and try again.</p><button className="btn" onClick={() => void reload()}>Try again</button></main>
  if (!me) return <p role="status" className="grid min-h-dvh place-items-center">Loading…</p>
  return <Context.Provider value={{ me, friends, ...requests, online, connected, unread, notices, reload, markRead, setNotices, setOpenChat, onMessage: messages.join, onSignal: signals.join, onNotice: alerts.join }}>{children}</Context.Provider>
}
