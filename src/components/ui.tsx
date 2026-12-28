'use client'

import { useRef } from 'react'
import Link from 'next/link'
import { ago, type Person } from '@/lib/social'

const TINTS = ['#7a2e0e', '#12495c', '#5b1d3a', '#1f4d3a', '#40307a']
export function Avatar({ person, size = 44, online }: { person: Person; size?: number; online?: boolean }) {
  const box = { width: size, height: size }
  return <span className="relative block shrink-0" style={box}>
    {person.avatar_url ? <img src={person.avatar_url} alt="" className="size-full rounded-[3px] object-cover" /> : <span aria-hidden className="grid size-full place-items-center rounded-[3px] font-bold text-white" style={{ background: TINTS[person.id.charCodeAt(0) % TINTS.length], fontSize: size * 0.42 }}>{[...person.full_name][0]}</span>}
    {online && <span className="absolute -right-1 -bottom-1 size-3.5 rounded-full border-2 border-print bg-[#1f9d55]"><span className="sr-only">Online</span></span>}
  </span>
}
export const PersonLink = ({ person, className = '' }: { person: Person; className?: string }) => <Link href={`/u/${person.username}`} className={`font-bold wrap-anywhere underline-offset-3 hover:underline ${className}`}>{person.full_name}</Link>
export const Ago = ({ at }: { at: string }) => <time dateTime={at} title={new Date(at).toLocaleString('en-GB')} className="text-soft">{ago(at)}</time>
export const Problem = ({ children }: { children: React.ReactNode }) => children ? <p role="alert" className="font-bold text-accent">{children}</p> : null

/** A button that asks first, for things that can't be undone. */
export function Confirm({ children, name, className, title, text, yes, onYes }: { children: React.ReactNode; name?: string; className: string; title: string; text: string; yes: string; onYes: () => unknown }) {
  const box = useRef<HTMLDialogElement>(null)
  return <>
    <button type="button" className={className} aria-label={name} onClick={() => box.current?.showModal()}>{children}</button>
    <dialog ref={box} aria-label={title} className="print m-auto w-[min(25rem,calc(100vw-2rem))] p-6 text-left text-ink">
      <h2 className="text-xl">{title}</h2><p className="mt-2 mb-5">{text}</p>
      <div className="flex flex-wrap gap-3"><button className="btn" onClick={() => { box.current?.close(); void onYes() }}>{yes}</button><button className="btn quiet" onClick={() => box.current?.close()}>Keep it</button></div>
    </dialog>
  </>
}
