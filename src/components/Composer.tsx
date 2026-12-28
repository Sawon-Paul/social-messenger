'use client'

import { useEffect, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { removeUpload, upload } from '@/lib/upload'
import { useHub } from './Provider'
import { Problem } from './ui'

export default function Composer({ onPost }: { onPost: () => void }) {
  const { me } = useHub(), [text, setText] = useState(''), [photo, setPhoto] = useState<{ file: File; url: string } | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState('')
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  async function post(e: React.FormEvent) {
    e.preventDefault(); if (!text.trim() && !photo) return
    setBusy(true); setProblem(''); let image_url: string | null = null
    try {
      if (photo) image_url = (await upload('posts', me.id, photo.file)).url
      const { error } = await supabase.from('posts').insert({ author_id: me.id, content: text.trim(), image_url })
      if (error) { await removeUpload('posts', image_url); throw new Error("Your post didn't go through. Please try again.") }
      setText(''); setPhoto(null); onPost()
    } catch (e) { setProblem((e as Error).message) } finally { setBusy(false) }
  }
  return <form onSubmit={post} className="print grid gap-3 p-3 sm:p-4">
    <label><span className="sr-only">Write a post</span><textarea className="field field-sizing-content max-h-72 min-h-16 resize-none" maxLength={3000} placeholder={`What’s new, ${me.full_name.split(' ')[0]}?`} value={text} onChange={(e) => setText(e.target.value)} /></label>
    {photo && <div className="relative bg-film"><img src={photo.url} alt="The photo you chose" className="max-h-80 w-full object-contain" /><button type="button" onClick={() => setPhoto(null)} aria-label="Remove photo" className="absolute top-2 right-2 grid size-11 place-items-center rounded-[3px] bg-black/75 text-white"><X aria-hidden /></button></div>}
    <Problem>{problem}</Problem>
    <div className="flex justify-between gap-3">
      <label className="btn quiet cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-accent"><ImagePlus size={20} aria-hidden /> Add photo<input type="file" accept="image/*" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; if (file) setPhoto({ file, url: URL.createObjectURL(file) }); e.target.value = '' }} /></label>
      <button className="btn" disabled={busy || (!text.trim() && !photo)}>{busy ? 'Posting…' : 'Post'}</button>
    </div>
  </form>
}
