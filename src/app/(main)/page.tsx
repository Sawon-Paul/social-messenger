'use client'

import { useState } from 'react'
import Link from 'next/link'
import Composer from '@/components/Composer'
import PostList from '@/components/PostList'
import Stories from '@/components/Stories'
import { useHub } from '@/components/Provider'

export default function Feed() {
  const { me, friends } = useHub(), [round, setRound] = useState(0), [everyone, setEveryone] = useState(false)
  const authors = everyone ? undefined : [me.id, ...friends.map((f) => f.id)].join(',')
  return <div className="grid gap-5">
    <h1 className="sr-only">Feed</h1>
    <Stories />
    <Composer onPost={() => setRound(round + 1)} />
    <div role="group" aria-label="Whose posts to show" className="flex gap-1">{[['Friends', false], ['Everyone', true]].map(([label, value]) => <button key={String(label)} aria-pressed={everyone === value} onClick={() => setEveryone(value as boolean)} className={`min-h-11 border-b-3 px-3 font-bold ${everyone === value ? 'border-accent text-accent' : 'border-transparent'}`}>{label}</button>)}</div>
    <PostList key={`${round}-${authors}`} authors={authors} empty={<><p className="mb-4 text-lg">No posts yet. Share something, or add friends to see theirs.</p><Link href="/friends" className="btn">Find friends</Link></>} />
  </div>
}
