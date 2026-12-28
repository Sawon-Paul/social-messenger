'use client'

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Phone, SendHorizontal, Video } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { merge, type Message, type Person } from '@/lib/social'
import { useCalls } from './Calls'
import { useHub } from './Provider'
import { Avatar, PersonLink, Problem } from './ui'

const PAGE = 40, drafts = new Map<string, string>()
const linkify = (text: string) => text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,!?)\]])/g).map((part, i) => (i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3">{part}</a> : part))
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })
const day = (iso: string) => { const d = new Date(iso).toDateString(); return d === new Date().toDateString() ? 'Today' : d === new Date(Date.now() - 864e5).toDateString() ? 'Yesterday' : new Date(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) }

export default function Conversation({ friend }: { friend: Person }) {
  const { me, online, onMessage } = useHub(), { start, busy: onCall } = useCalls(), fid = friend.id
  const [messages, setMessages] = useState<Message[] | null>(null), [older, setOlder] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [text, setText] = useState(drafts.get(fid) ?? '')
  const log = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null), stay = useRef<number | 'end'>('end')

  const load = useCallback(async (before?: string) => {
    // Newest first, because the database only returns so many rows at once.
    let query = supabase.from('messages').select('*').or(`and(sender_id.eq.${me.id},receiver_id.eq.${fid}),and(sender_id.eq.${fid},receiver_id.eq.${me.id})`).order('created_at', { ascending: false }).limit(PAGE)
    if (before) query = query.lt('created_at', before)
    const { data, error } = await query
    if (error) return setProblem("Couldn't load the messages.")
    if (before && log.current) stay.current = log.current.scrollHeight - log.current.scrollTop
    setProblem(''); setMessages((m) => merge(m ?? [], data)); setOlder(data.length === PAGE)
  }, [me.id, fid])
  useEffect(() => {
    const t = setTimeout(load), again = () => void load(), stop = onMessage((m) => { if (m.sender_id === fid || m.receiver_id === fid) setMessages((all) => merge(all ?? [], [m])) })
    addEventListener('online', again); return () => { clearTimeout(t); stop(); removeEventListener('online', again) }
  }, [fid, load, onMessage])
  useLayoutEffect(() => { const el = log.current; if (el) el.scrollTop = stay.current === 'end' ? el.scrollHeight : el.scrollHeight - stay.current }, [messages])
  const onScroll = () => { const el = log.current!; stay.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 ? 'end' : el.scrollHeight - el.scrollTop }
  const write = (v: string) => { setText(v); drafts.set(fid, v) }

  async function send(e: React.FormEvent) {
    e.preventDefault(); const content = text.trim(); if (!content || busy) return
    setBusy(true); setProblem(''); stay.current = 'end'
    const { data, error } = await supabase.from('messages').insert({ sender_id: me.id, receiver_id: fid, content }).select().single()
    setBusy(false); setTimeout(() => box.current?.focus())
    if (error) return setProblem("Your message wasn't sent. It's still in the box, so you can try again.")
    write(''); setMessages((m) => merge(m ?? [], [data]))
  }
  const lastRead = messages?.findLast((m) => m.sender_id === me.id && m.is_read)?.id
  return <section aria-label={`Chat with ${friend.full_name}`} className="flex min-h-0 min-w-0 flex-col">
    <header className="flex items-center gap-3 border-b border-line bg-print px-2 py-2 sm:px-4">
      <Link href="/messages" aria-label="Back to all chats" className="icon-btn lg:hidden"><ArrowLeft aria-hidden /></Link><Avatar person={friend} />
      <div className="min-w-0 flex-1 leading-snug"><h1 className="truncate text-lg"><PersonLink person={friend} className="block truncate" /></h1><p className="text-soft">{online.has(fid) ? 'Online' : 'Offline'}</p></div>
      <button className="icon-btn" disabled={onCall} onClick={() => start(friend, false)} aria-label={`Call ${friend.full_name}`}><Phone aria-hidden /></button><button className="icon-btn" disabled={onCall} onClick={() => start(friend, true)} aria-label={`Video call ${friend.full_name}`}><Video aria-hidden /></button>
    </header>
    <div ref={log} role="log" aria-label="Messages" tabIndex={0} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6">
      {!messages ? !problem && <p role="status">Loading…</p> : !messages.length ? <p className="text-soft">No messages yet. Say hello.</p> : <>
        {older && <button className="btn quiet mx-auto mb-3 flex" onClick={() => void load(messages[0].created_at)}>Show older messages</button>}
        {messages.map((m, i) => { const mine = m.sender_id === me.id, prev = messages[i - 1], newDay = !prev || day(prev.created_at) !== day(m.created_at); return <Fragment key={m.id}>
          {newDay && <p className="my-4 text-center font-bold text-soft">{day(m.created_at)}</p>}
          <div className={`flex ${mine ? 'justify-end' : ''} ${prev?.sender_id === m.sender_id ? 'mt-1' : 'mt-3'}`}><div className={`max-w-[82%] rounded-[3px] px-3 py-2 ${mine ? 'bg-film text-white' : 'print'}`}><span className="sr-only">{mine ? 'You: ' : `${friend.full_name}: `}</span><span className="whitespace-pre-wrap wrap-anywhere">{linkify(m.content)}</span> <time dateTime={m.created_at} className={`ml-2 text-xs whitespace-nowrap ${mine ? 'text-edge' : 'text-soft'}`}>{time(m.created_at)}</time></div></div>
          {m.id === lastRead && <p className="mt-0.5 text-right text-sm text-soft">Read</p>}
        </Fragment> })}</>}
    </div>
    <div className="px-3 sm:px-6"><Problem>{problem}</Problem></div>
    <form onSubmit={send} className="flex items-end gap-2 border-t border-line bg-print p-2 sm:p-3"><label className="flex-1"><span className="sr-only">Message {friend.full_name}</span><textarea ref={box} rows={1} maxLength={4000} className="field field-sizing-content max-h-36 resize-none" placeholder="Write a message" value={text} onChange={(e) => write(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) void send(e) }} /></label><button className="btn" aria-label="Send" disabled={busy || !text.trim()}><SendHorizontal aria-hidden /></button></form>
  </section>
}
