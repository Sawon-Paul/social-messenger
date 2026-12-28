'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { POST, type Post } from '@/lib/social'
import PostCard from './PostCard'

const PAGE = 8

/** Posts by the given people, or by everyone, newest first. Change the key to start again. */
export default function PostList({ authors, empty }: { authors?: string; empty: React.ReactNode }) {
  const [posts, setPosts] = useState<Post[] | null>(null), [more, setMore] = useState(false), [failed, setFailed] = useState(false), [busy, setBusy] = useState(false)
  const load = useCallback(async (before?: string) => {
    let query = supabase.from('posts').select(POST).order('created_at', { ascending: false }).limit(PAGE)
    if (authors) query = query.in('author_id', authors.split(','))
    if (before) query = query.lt('created_at', before)
    const { data, error } = await query
    setBusy(false); if (error) return setFailed(true)
    const next = data as unknown as Post[]
    setFailed(false); setMore(next.length === PAGE); setPosts((old) => (before ? [...(old ?? []), ...next.filter((p) => !old?.some((o) => o.id === p.id))] : next))
  }, [authors])
  useEffect(() => { const t = setTimeout(load); return () => clearTimeout(t) }, [load])

  return <div className="grid gap-5">
    {posts?.map((p) => <PostCard key={p.id} post={p} onDelete={() => setPosts((all) => all!.filter((x) => x.id !== p.id))} />)}
    {posts?.length === 0 && <div className="print p-8 text-center">{empty}</div>}
    {!posts && !failed && <p role="status">Loading posts…</p>}
    {failed && <div className="print p-6"><p role="alert" className="mb-3">Couldn’t load the posts.</p><button className="btn quiet" onClick={() => void load(posts?.at(-1)?.created_at)}>Try again</button></div>}
    {more && !failed && <button className="btn quiet justify-self-center" disabled={busy} onClick={() => { setBusy(true); void load(posts?.at(-1)?.created_at) }}>Show older posts</button>}
  </div>
}
