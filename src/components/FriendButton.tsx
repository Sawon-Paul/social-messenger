'use client'

import { useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import type { Person } from '@/lib/social'
import { useHub } from './Provider'
import { Confirm, Problem } from './ui'

/** The right friend button for this person: add, cancel, accept, decline or remove. */
export default function FriendButton({ person, remove = true }: { person: Person; remove?: boolean }) {
  const { me, friends, incoming, sent, reload } = useHub(), [busy, setBusy] = useState(false), [problem, setProblem] = useState('')
  const friend = friends.find((f) => f.id === person.id), asked = incoming.find((r) => r.person.id === person.id), waiting = sent.find((r) => r.person.id === person.id)
  async function act(work: () => PromiseLike<{ data: unknown[] | null; error: unknown }>) { setBusy(true); setProblem(''); const { data, error } = await work(); if (error || !data?.length) setProblem("That didn't work. Please try again."); await reload(); setBusy(false) }
  const drop = (id: string) => act(() => supabase.from('friend_requests').delete().eq('id', id).select('id'))
  const button = (label: string, onClick: () => void, quiet = false) => <button className={`btn ${quiet ? 'quiet' : ''}`} disabled={busy} onClick={onClick} aria-label={`${label}: ${person.full_name}`}>{label}</button>
  if (person.id === me.id) return null
  return <div className="flex flex-wrap items-center gap-2">
    {friend ? remove && <Confirm className="btn quiet" name={`Remove friend: ${person.full_name}`} title={`Remove ${person.full_name}?`} text="You won’t be able to message or call each other. Your old messages are kept." yes="Remove friend" onYes={() => act(() => supabase.from('friends').delete().eq('id', friend.row).select('id'))}>Remove friend</Confirm>
      : asked ? <>{button('Accept', () => void act(() => supabase.from('friend_requests').update({ status: 'accepted' }).eq('id', asked.id).select('id')))}{button('Decline', () => void drop(asked.id), true)}</>
      : waiting ? button('Cancel request', () => void drop(waiting.id), true)
      : button('Add friend', () => void act(() => supabase.from('friend_requests').insert({ from_user: me.id, to_user: person.id }).select('id')))}
    <Problem>{problem}</Problem>
  </div>
}
