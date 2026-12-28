'use client'

import { useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase/client'
import { PERSON, type Person, safeSearch } from '@/lib/social'
import FriendButton from '@/components/FriendButton'
import { useHub } from '@/components/Provider'
import { Avatar, PersonLink, Problem } from '@/components/ui'

export default function Friends() {
  const { me, friends, incoming, sent, online } = useHub(), [text, setText] = useState(''), [found, setFound] = useState<Person[] | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState('')
  async function search(e: React.FormEvent) {
    e.preventDefault(); const q = safeSearch(text); if (q.length < 2) return setProblem('Type at least two letters.')
    setBusy(true); setProblem('')
    // PostgREST reads an escaped underscore as a real one, so usernames such as "tania_a" can be found.
    const [names, users] = await Promise.all(['full_name', 'username'].map((c) => supabase.from('profiles').select(PERSON).neq('id', me.id).ilike(c, `%${c === 'username' ? text.trim().replace(/^@/, '').replace(/[^\w]/g, '').replace(/_/g, '\\_') || q : q}%`).limit(20)))
    setBusy(false); if (names.error || users.error) return setProblem("The search didn't work. Please try again.")
    setFound([...new Map([...names.data, ...users.data].map((p) => [p.id, p as Person])).values()])
  }
  const row = (p: Person, action: React.ReactNode) => <li key={p.id} className="flex flex-wrap items-center gap-3 py-3"><Avatar person={p} online={online.has(p.id)} /><p className="min-w-32 flex-1 leading-snug wrap-anywhere"><PersonLink person={p} /><br /><span className="text-soft">@{p.username}</span></p>{action}</li>
  const list = (title: string, people: Person[], action: (p: Person) => React.ReactNode) => people.length > 0 && <section className="print p-4 sm:p-5"><h2 className="text-lg">{title}</h2><ul className="divide-y divide-line">{people.map((p) => row(p, action(p)))}</ul></section>
  return <div className="grid gap-5">
    <h1 className="text-3xl">Friends</h1>
    {list('Friend requests', incoming.map((r) => r.person), (p) => <FriendButton person={p} />)}
    <section className="print p-4 sm:p-5"><form onSubmit={search} className="flex items-end gap-2"><label className="flex-1"><span className="label">Find people by name or username</span><input type="search" className="field" value={text} onChange={(e) => { setText(e.target.value); if (!e.target.value) setFound(null) }} /></label><button className="btn" disabled={busy}>Search</button></form><Problem>{problem}</Problem>
      {found && (found.length ? <ul aria-label="Search results" className="mt-3 divide-y divide-line">{found.map((p) => row(p, friends.some((f) => f.id === p.id) ? <span className="text-soft">Friends</span> : <FriendButton person={p} />))}</ul> : <p className="mt-3">Nobody found. Check the spelling.</p>)}</section>
    {list('Waiting for an answer', sent.map((r) => r.person), (p) => <FriendButton person={p} />)}
    {friends.length ? list('Your friends', friends, (p) => <Link className="btn quiet" href={`/messages?with=${p.id}`} aria-label={`Message ${p.full_name}`}>Message</Link>) : <p className="print p-5">No friends yet. Search for someone you know to send them a request.</p>}
  </div>
}
