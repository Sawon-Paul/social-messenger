'use client'

import { useState } from 'react'
import { Heart, MessageCircle, Trash2 } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { type Comment, PERSON, type Post, stamp } from '@/lib/social'
import { removeUpload } from '@/lib/upload'
import { useHub } from './Provider'
import { Ago, Avatar, Confirm, PersonLink, Problem } from './ui'

export default function PostCard({ post, open = false, onDelete }: { post: Post; open?: boolean; onDelete: () => void }) {
  const { me } = useHub(), mine = post.author.id === me.id
  const [liked, setLiked] = useState(post.likes.some((l) => l.user_id === me.id)), [likes, setLikes] = useState(post.likes.length), [count, setCount] = useState(post.comments[0]?.count ?? 0)
  const [comments, setComments] = useState<Comment[] | null>(null), [showing, setShowing] = useState(false), [text, setText] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState('')

  async function like() {
    if (busy) return
    const next = !liked; setLiked(next); setLikes((n) => n + (next ? 1 : -1)); setBusy(true); setProblem('')
    const { error } = next ? await supabase.from('post_likes').insert({ post_id: post.id, user_id: me.id }) : await supabase.from('post_likes').delete().eq('post_id', post.id).eq('user_id', me.id)
    setBusy(false)
    if (error && error.code !== '23505') { setLiked(!next); setLikes((n) => n + (next ? -1 : 1)); setProblem("That like didn't save.") }
  }
  async function load() {
    setShowing(true)
    const { data, error } = await supabase.from('post_comments').select(`id, content, created_at, author:profiles!user_id(${PERSON})`).eq('post_id', post.id).order('created_at')
    if (error) return setProblem("Couldn't load the comments.")
    setComments(data as unknown as Comment[]); setCount(data.length)
  }
  async function comment(e: React.FormEvent) {
    e.preventDefault(); if (!text.trim()) return
    setBusy(true); setProblem('')
    const { error } = await supabase.from('post_comments').insert({ post_id: post.id, user_id: me.id, content: text.trim() })
    setBusy(false); if (error) return setProblem("Your comment didn't save. Please try again.")
    setText(''); await load()
  }
  async function removeComment(id: string) { const { data } = await supabase.from('post_comments').delete().eq('id', id).select('id'); if (data?.length) await load(); else setProblem("Couldn't delete the comment.") }
  async function remove() {
    const { data } = await supabase.from('posts').delete().eq('id', post.id).select('id')
    if (!data?.length) return setProblem("Couldn't delete the post.")
    await removeUpload('posts', post.image_url); onDelete()
  }

  return (
    <article className="print p-3 sm:p-4" aria-label={`Post by ${post.author.full_name}`}>
      {post.image_url && <div className="relative mb-3 bg-film"><img src={post.image_url} alt={post.content ? `Photo: ${post.content.slice(0, 100)}` : `Photo by ${post.author.full_name}`} loading="lazy" className="develop max-h-[75vh] min-h-40 w-full object-contain" /><span className="stamp" aria-hidden="true">{stamp(post.created_at)}</span></div>}
      <div className="flex items-start gap-3">
        <Avatar person={post.author} /><p className="min-w-0 flex-1 leading-snug"><PersonLink person={post.author} /><br /><Ago at={post.created_at} /></p>
        {mine && <Confirm className="icon-btn -mt-1 -mr-1" name="Delete post" title="Delete this post?" text="Its likes and comments go too. This can’t be undone." yes="Delete post" onYes={remove}><Trash2 size={18} aria-hidden /></Confirm>}
      </div>
      {post.content && <p className={`mt-3 whitespace-pre-wrap wrap-anywhere ${post.image_url || post.content.length > 140 ? '' : 'text-xl leading-snug'}`}>{post.content}</p>}
      <div className="mt-2 -ml-2 flex flex-wrap">
        <button onClick={() => void like()} aria-pressed={liked} className={`flex min-h-11 items-center gap-2 rounded-[3px] px-2 font-bold hover:bg-tint ${liked ? 'text-accent' : ''}`}><Heart size={20} fill={liked ? 'currentColor' : 'none'} aria-hidden />{likes} {likes === 1 ? 'like' : 'likes'}</button>
        <button onClick={() => (showing || open ? setShowing(false) : void load())} aria-expanded={showing} hidden={open && showing} className="flex min-h-11 items-center gap-2 rounded-[3px] px-2 font-bold hover:bg-tint"><MessageCircle size={20} aria-hidden />{count} {count === 1 ? 'comment' : 'comments'}</button>
      </div>
      <Problem>{problem}</Problem>
      {showing && <section aria-label="Comments" className="mt-2 border-t border-line pt-3">
        {comments === null ? !problem && <p role="status">Loading…</p> : <ul className="grid gap-3">{comments.map((c) => <li key={c.id} className="flex items-start gap-3"><Avatar person={c.author} size={32} /><p className="min-w-0 flex-1 leading-snug wrap-anywhere"><PersonLink person={c.author} /> <Ago at={c.created_at} /><br />{c.content}</p>{c.author.id === me.id && <button className="link min-h-8 text-sm" onClick={() => void removeComment(c.id)} aria-label={`Delete your comment: ${c.content.slice(0, 40)}`}>Delete</button>}</li>)}</ul>}
        <form onSubmit={comment} className="mt-3 flex gap-2"><label className="flex-1"><span className="sr-only">Write a comment</span><input className="field" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="Write a comment" /></label><button className="btn" disabled={busy || !text.trim()}>Send</button></form>
      </section>}
    </article>
  )
}
