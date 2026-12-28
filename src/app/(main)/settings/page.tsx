'use client'

import { useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase/client'
import { usernameProblem } from '@/lib/social'
import { removeUpload, upload } from '@/lib/upload'
import { useHub } from '@/components/Provider'
import { Avatar } from '@/components/ui'

export default function Settings() {
  const { me, reload } = useHub(), [note, setNote] = useState<{ where: string; text: string; bad?: boolean } | null>(null), [busy, setBusy] = useState(false)
  const say = (where: string, text: string, bad = false) => { setBusy(false); setNote({ where, text, bad }) }
  const shown = (where: string) => note?.where === where && <p role={note.bad ? 'alert' : 'status'} className={`font-bold ${note.bad ? 'text-accent' : ''}`}>{note.text}</p>

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = new FormData(e.currentTarget), username = String(form.get('username')).trim().toLowerCase(), wrong = usernameProblem(username)
    if (wrong) return say('details', wrong, true)
    setBusy(true); const { data, error } = await supabase.from('profiles').update({ full_name: String(form.get('name')).trim(), username, bio: String(form.get('bio')).trim() || null }).eq('id', me.id).select('id')
    if (error || !data.length) return say('details', error?.code === '23505' ? 'Someone else has that username.' : "Your details didn't save. Please try again.", true)
    await reload(); say('details', 'Details saved')
  }
  async function picture(file?: File) {
    if (!file) return
    setBusy(true); setNote({ where: 'details', text: 'Uploading…' })
    try { const { url } = await upload('avatars', me.id, file, 400), { data } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', me.id).select('id'); if (!data?.length) { await removeUpload('avatars', url); throw new Error("Your picture didn't save. Please try again.") } await removeUpload('avatars', me.avatar_url); await reload(); say('details', 'Picture changed') } catch (e) { say('details', (e as Error).message, true) }
  }
  async function password(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: String(new FormData(form).get('password')) })
    if (error) return say('password', error.code === 'same_password' ? 'That is already your password.' : error.code === 'weak_password' ? 'Choose a stronger password.' : "The password didn't change. Please try again.", true)
    form.reset(); say('password', 'Password changed')
  }
  return <div className="grid gap-5">
    <h1 className="text-3xl">Settings</h1>
    <section className="print grid gap-4 p-5"><h2 className="text-lg">Your profile</h2>
      <div className="flex items-center gap-4"><Avatar person={me} size={72} /><label className="btn quiet cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-accent">Change picture<input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => { void picture(e.target.files?.[0]); e.target.value = '' }} /></label></div>
      <form onSubmit={save} className="grid gap-4"><label><span className="label">Name</span><input className="field" name="name" defaultValue={me.full_name} required maxLength={60} pattern=".*\S.*" autoComplete="name" /></label><label><span className="label">Username</span><input className="field" name="username" defaultValue={me.username} required maxLength={20} autoCapitalize="none" /></label><label><span className="label">About you</span><textarea className="field" name="bio" rows={3} maxLength={300} defaultValue={me.bio ?? ''} /></label>{shown('details')}<button className="btn justify-self-start" disabled={busy}>Save details</button></form></section>
    <section className="print p-5"><h2 className="mb-4 text-lg">Password</h2><form onSubmit={password} className="grid gap-4"><label><span className="label">New password (at least 8 characters)</span><input className="field" type="password" name="password" minLength={8} required autoComplete="new-password" /></label>{shown('password')}<button className="btn justify-self-start" disabled={busy}>Change password</button></form></section>
    <section className="print flex flex-wrap items-center justify-between gap-3 p-5"><p className="wrap-anywhere">Logged in as {me.email}</p><button className="btn quiet" onClick={() => void supabase.auth.signOut({ scope: 'local' }).then(() => location.assign('/login'))}>Log out</button></section>
    <p><Link className="link" href={`/u/${me.username}`}>See your profile</Link></p>
  </div>
}
