'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { ago, type Message } from '@/lib/social'
import Conversation from '@/components/Conversation'
import { useHub } from '@/components/Provider'
import { Avatar } from '@/components/ui'

function Messages() {
  const { me, friends, online, unread, onMessage, setOpenChat } = useHub(), chatId = useSearchParams().get('with'), friend = friends.find((f) => f.id === chatId)
  const [last, setLast] = useState<Record<string, Message>>({}), [text, setText] = useState('')
  const keep = useCallback((list: Message[]) => setLast((old) => { const next = { ...old }; for (const m of list) { const who = m.sender_id === me.id ? m.receiver_id : m.sender_id; if (!next[who] || next[who].created_at <= m.created_at) next[who] = m } return next }), [me.id])
  useEffect(() => { void supabase.from('messages').select('*').or(`sender_id.eq.${me.id},receiver_id.eq.${me.id}`).order('created_at', { ascending: false }).limit(300).then(({ data }) => keep(data ?? [])); return onMessage((m) => keep([m])) }, [keep, me.id, onMessage])
  useEffect(() => { setOpenChat(friend?.id ?? null); return () => setOpenChat(null) }, [friend?.id, setOpenChat])
  const shown = friends.filter((f) => f.full_name.toLowerCase().includes(text.trim().toLowerCase())).sort((a, b) => (last[b.id]?.created_at ?? '').localeCompare(last[a.id]?.created_at ?? ''))
  return <div className="grid h-[calc(100dvh-3.5rem-env(safe-area-inset-bottom))] md:h-dvh lg:grid-cols-[19rem_1fr]">
    <section aria-label="Chats" className={`min-h-0 flex-col border-r border-line bg-print ${friend ? 'hidden lg:flex' : 'flex'}`}>
      <div className="p-4 pb-2"><h1 className="mb-3 text-2xl">Messages</h1>{friends.length > 5 && <label><span className="sr-only">Find a chat</span><input type="search" className="field" placeholder="Find a chat" value={text} onChange={(e) => setText(e.target.value)} /></label>}</div>
      {friends.length ? <ul className="min-h-0 flex-1 overflow-y-auto">{shown.map((f) => { const m = last[f.id], n = unread[f.id] ?? 0; return <li key={f.id}><Link href={`/messages?with=${f.id}`} aria-current={f.id === chatId ? 'page' : undefined} className={`flex items-center gap-3 px-4 py-3 ${f.id === chatId ? 'bg-tint' : 'hover:bg-tint'}`}><Avatar person={f} online={online.has(f.id)} /><span className="min-w-0 flex-1 leading-snug"><span className="block truncate font-bold">{f.full_name}</span><span className={`block truncate ${n ? 'font-bold' : 'text-soft'}`}>{m ? `${m.sender_id === me.id ? 'You: ' : ''}${m.content}` : 'Say hello'}</span></span><span className="text-right text-sm text-soft">{m && ago(m.created_at).replace(' ago', '')}{n > 0 && <span className="mt-1 ml-auto block w-fit rounded-sm bg-(--button) px-1.5 font-bold text-white">{n}<span className="sr-only"> unread</span></span>}</span></Link></li> })}</ul>
        : <p className="px-4">You can message people once you’re friends. <Link className="link" href="/friends">Find friends</Link></p>}
    </section>
    {friend ? <Conversation key={friend.id} friend={friend} /> : <div className="hidden place-content-center p-8 text-center lg:grid"><p className="text-lg text-soft">Choose a chat to open it.</p></div>}
  </div>
}
export default function Page() { return <Suspense><Messages /></Suspense> }
