'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase/client'
import { type Notice, noticeText, PERSON } from '@/lib/social'
import { useHub } from '@/components/Provider'
import { Ago, Avatar } from '@/components/ui'

export default function Activity() {
  const { me, setNotices, onNotice } = useHub(), [list, setList] = useState<Notice[] | null>(null), [failed, setFailed] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('notifications').select(`id, type, is_read, created_at, metadata, from:profiles!from_user_id(${PERSON})`).eq('user_id', me.id).order('created_at', { ascending: false }).limit(50)
    if (error) return setFailed(true)
    setFailed(false); setList(data as unknown as Notice[])
    // The list keeps showing what was new, while the count in the menu clears.
    if (data.some((n) => !n.is_read)) await supabase.from('notifications').update({ is_read: true }).eq('user_id', me.id).eq('is_read', false)
    setNotices(0)
  }, [me.id, setNotices])
  useEffect(() => { const t = setTimeout(load); return () => clearTimeout(t) }, [load])
  useEffect(() => onNotice(() => void load()), [load, onNotice])
  return <><h1 className="mb-5 text-3xl">Activity</h1>
    {failed ? <div className="print p-5"><p role="alert" className="mb-3">Couldn’t load your activity.</p><button className="btn quiet" onClick={() => void load()}>Try again</button></div> : !list ? <p role="status">Loading…</p> : !list.length ? <p className="print p-5">Nothing yet. Likes, comments and friend requests show up here.</p>
      : <ul className="print divide-y divide-line">{list.map((n) => { const { text, href } = noticeText(n); return <li key={n.id}><Link href={href} className="flex items-center gap-3 p-4 hover:bg-tint">{n.from && <Avatar person={n.from} />}<span className="min-w-0 flex-1 leading-snug wrap-anywhere"><span className={n.is_read ? '' : 'font-bold'}>{text}</span><br /><Ago at={n.created_at} /></span>{!n.is_read && <span className="font-bold text-accent">New</span>}</Link></li> })}</ul>}
  </>
}
