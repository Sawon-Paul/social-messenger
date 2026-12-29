'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, Plus, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { ago, DAY, PERSON, reels, type Story } from '@/lib/social'
import { openUntil, removeUpload, upload } from '@/lib/upload'
import { useHub } from './Provider'
import { Confirm } from './ui'

const Media = ({ story, className }: { story: Story; className: string }) => story.media_type === 'video' ? <video src={story.src} muted playsInline preload="metadata" className={className} /> : <img src={story.src} alt="" className={className} />

export default function Stories() {
  const { me, friends } = useHub(), [stories, setStories] = useState<Story[]>([]), [at, setAt] = useState<{ reel: number; frame: number } | null>(null), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const people = [me.id, ...friends.map((f) => f.id)].join(',')
  const load = useCallback(async () => {
    const { data } = await supabase.from('stories').select(`id, user_id, media_url, media_type, created_at, expires_at, author:profiles!user_id(${PERSON})`).in('user_id', people.split(',')).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(100)
    if (data) setStories(await Promise.all((data as unknown as Story[]).map(async (s) => ({ ...s, src: await openUntil('stories', s.media_url, s.expires_at) }))))
  }, [people])
  useEffect(() => { const t = setTimeout(load); return () => clearTimeout(t) }, [load])
  const strip = useMemo(() => reels(stories, me.id), [stories, me.id])

  async function add(file?: File) {
    if (!file) return
    setBusy(true); setNote('Adding your story…')
    try {
      const { url, type } = await upload('stories', me.id, file, 1400), { error } = await supabase.from('stories').insert({ user_id: me.id, media_url: url, media_type: type, expires_at: new Date(Date.now() + DAY).toISOString() })
      if (error) { await removeUpload('stories', url); throw new Error("Your story didn't save. Please try again.") }
      setNote('Your story is up for 24 hours'); await load()
    } catch (e) { setNote((e as Error).message) } finally { setBusy(false) }
  }
  async function remove(story: Story) { setAt(null); const { data } = await supabase.from('stories').delete().eq('id', story.id).select('id'); if (data?.length) await removeUpload('stories', story.media_url); setNote(data?.length ? 'Story deleted' : "Couldn't delete the story"); await load() }

  return <section aria-label="Stories">
    <div className="film -mx-4 md:mx-0"><ul className="flex gap-2 overflow-x-auto px-3 pb-1">
      <li className="shrink-0"><label className={`grid h-40 w-28 cursor-pointer place-content-center justify-items-center gap-2 bg-[#2b2b2b] font-bold has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-edge ${busy ? 'opacity-60' : 'hover:bg-[#3a3a3a]'}`}><Plus aria-hidden /> Add story<input type="file" accept="image/*,video/mp4,video/webm" className="sr-only" disabled={busy} onChange={(e) => { void add(e.target.files?.[0]); e.target.value = '' }} /></label><p className="mt-1 text-sm text-edge" aria-hidden="true">0</p></li>
      {strip.map((reel, i) => { const last = reel.at(-1)!, name = last.user_id === me.id ? 'Your story' : last.author.full_name; return <li key={last.user_id} className="shrink-0"><button onClick={() => setAt({ reel: i, frame: 0 })} aria-label={`${name}, ${reel.length} ${reel.length === 1 ? 'frame' : 'frames'}`} className="block h-40 w-28 overflow-hidden"><Media story={last} className="size-full object-cover transition-transform hover:scale-105" /></button><p className="mt-1 w-28 truncate text-sm text-edge" aria-hidden="true">{i + 1} {name}</p></li> })}
    </ul></div>
    {note && <p role="status" className="mt-2 font-bold">{note}</p>}
    {at && strip[at.reel] && <Viewer strip={strip} at={at} go={setAt} remove={remove} me={me.id} />}
  </section>
}

function Viewer({ strip, at, go, remove, me }: { strip: Story[][]; at: { reel: number; frame: number }; go: (v: { reel: number; frame: number } | null) => void; remove: (s: Story) => void; me: string }) {
  const box = useRef<HTMLDialogElement>(null), [held, setHeld] = useState(false), reel = strip[at.reel], story = reel[Math.min(at.frame, reel.length - 1)]
  const step = useCallback((by: 1 | -1) => {
    const frame = at.frame + by
    if (reel[frame]) go({ ...at, frame }); else if (strip[at.reel + by]) go({ reel: at.reel + by, frame: by > 0 ? 0 : strip[at.reel - 1].length - 1 }); else if (by > 0) go(null)
  }, [at, go, reel, strip])
  useEffect(() => { box.current?.showModal() }, [])
  useEffect(() => { if (held || story.media_type === 'video') return; const t = setTimeout(() => step(1), 6000); return () => clearTimeout(t) }, [held, step, story])
  const side = 'grid size-12 place-items-center rounded-[3px] bg-black/60 hover:bg-black'
  return <dialog ref={box} onClose={() => go(null)} aria-label={`Story by ${story.author.full_name}`} onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1) }} className="film m-auto h-dvh max-h-none w-screen max-w-none open:flex open:flex-col">
    <header className="z-10 flex items-center gap-2 px-4 py-2">
      <p className="min-w-0 flex-1 leading-snug"><strong>{story.author.full_name}</strong><br /><span className="text-edge">{Math.min(at.frame, reel.length - 1) + 1} of {reel.length}, {ago(story.created_at)}</span></p>
      {story.user_id === me && <Confirm className="min-h-11 px-2 font-bold underline" title="Delete this story?" text="Your friends won’t see it any more." yes="Delete story" onYes={() => remove(story)}>Delete</Confirm>}
      <button className={side} onClick={() => setHeld(!held)} aria-label={held ? 'Play' : 'Pause'}>{held ? <Play aria-hidden /> : <Pause aria-hidden />}</button><button className={side} onClick={() => box.current?.close()} aria-label="Close story"><X aria-hidden /></button>
    </header>
    <div className="relative min-h-0 flex-1">
      {story.media_type === 'video' ? <video key={story.id} src={story.src} autoPlay playsInline controls onEnded={() => step(1)} className="size-full object-contain" /> : <img key={story.id} src={story.src} alt={`Story by ${story.author.full_name}`} className="develop size-full object-contain" />}
      <button className={`${side} absolute top-1/2 left-3`} onClick={() => step(-1)} aria-label="Previous"><ChevronLeft aria-hidden /></button><button className={`${side} absolute top-1/2 right-3`} onClick={() => step(1)} aria-label="Next"><ChevronRight aria-hidden /></button>
    </div>
  </dialog>
}
