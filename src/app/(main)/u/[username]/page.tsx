'use client'

import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { MessageCircle } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { PERSON, type Person } from '@/lib/social'
import FriendButton from '@/components/FriendButton'
import PostList from '@/components/PostList'
import { useHub } from '@/components/Provider'
import { Avatar } from '@/components/ui'

export default function ProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const username = decodeURIComponent(use(params).username), { me, friends, online } = useHub(), [person, setPerson] = useState<(Person & { bio: string | null }) | null | undefined>()
  const [photos, setPhotos] = useState<{ id: string; image_url: string }[] | null>(null)
  useEffect(() => { void supabase.from('profiles').select(`${PERSON}, bio`).eq('username', username).maybeSingle().then(({ data }) => setPerson(data)) }, [username, me])
  if (person === undefined) return <p role="status">Loading…</p>
  if (!person) return <><h1 className="mb-3 text-2xl">Nobody has that username</h1><p><Link className="link" href="/friends">Search for people</Link></p></>
  const showPhotos = async () => { const { data } = await supabase.from('posts').select('id, image_url').eq('author_id', person.id).not('image_url', 'is', null).order('created_at', { ascending: false }).limit(60); setPhotos(data ?? []) }
  const tab = (on: boolean) => `min-h-11 border-b-3 px-3 font-bold ${on ? 'border-accent text-accent' : 'border-transparent'}`
  return <div className="grid gap-5">
    <header className="print flex flex-wrap items-center gap-5 p-5"><Avatar person={person} size={96} online={person.id !== me.id && online.has(person.id)} />
      <div className="min-w-52 flex-1"><h1 className="text-3xl wrap-anywhere">{person.full_name}</h1><p className="text-soft">@{person.username}</p>{person.bio && <p className="mt-2 whitespace-pre-wrap wrap-anywhere">{person.bio}</p>}
        <div className="mt-4 flex flex-wrap gap-2">{person.id === me.id ? <Link href="/settings" className="btn quiet">Edit profile and settings</Link> : <>{friends.some((f) => f.id === person.id) && <Link href={`/messages?with=${person.id}`} className="btn"><MessageCircle size={20} aria-hidden /> Message</Link>}<FriendButton person={person} /></>}</div></div></header>
    <div role="group" aria-label="Show" className="flex gap-1"><button aria-pressed={!photos} className={tab(!photos)} onClick={() => setPhotos(null)}>Posts</button><button aria-pressed={!!photos} className={tab(!!photos)} onClick={() => void showPhotos()}>Photos</button></div>
    {photos ? photos.length ? <ul className="grid grid-cols-3 gap-2">{photos.map((p, i) => <li key={p.id}><Link href={`/post/${p.id}`} className="block"><img src={p.image_url} alt={`Photo ${i + 1} by ${person.full_name}`} loading="lazy" className="aspect-square w-full object-cover" /></Link></li>)}</ul> : <p className="print p-6">No photos yet.</p>
      : <PostList key={person.id} authors={person.id} empty={person.id === me.id ? 'You haven’t posted anything yet.' : `${person.full_name} hasn’t posted anything yet.`} />}
  </div>
}
