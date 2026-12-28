'use client'

import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { POST, type Post } from '@/lib/social'
import PostCard from '@/components/PostCard'

export default function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params), router = useRouter(), [post, setPost] = useState<Post | null | undefined>()
  useEffect(() => { void supabase.from('posts').select(POST).eq('id', id).maybeSingle().then(({ data }) => setPost(data as unknown as Post | null)) }, [id])
  if (post === undefined) return <p role="status">Loading…</p>
  return <><h1 className="mb-4 text-2xl">{post ? `${post.author.full_name}’s post` : 'This post is gone'}</h1>{post ? <PostCard post={post} onDelete={() => router.replace('/')} /> : <p>It may have been deleted. <Link className="link" href="/">Back to the feed</Link></p>}</>
}
