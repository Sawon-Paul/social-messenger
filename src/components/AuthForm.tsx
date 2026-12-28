'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { usernameProblem } from '@/lib/social'

const TEXT = { login: ['Log in', 'Log in'], register: ['Create an account', 'Create account'], forgot: ['Forgotten password', 'Email me a link'] } as const
const WHY: Record<string, string> = {
  invalid_credentials: "That email and password don't match.", email_not_confirmed: 'Open the link we emailed you first, then log in.', user_already_exists: 'That email already has an account. Log in instead.',
  weak_password: 'Choose a stronger password.', over_email_send_rate_limit: 'Too many emails. Wait a few minutes and try again.',
}

export default function AuthForm({ mode }: { mode: keyof typeof TEXT }) {
  const linkProblem = useSearchParams().get('problem') === 'link', [title, button] = TEXT[mode]
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(linkProblem ? { text: 'That link has expired, or was opened in a different browser. Please try again.', bad: true } : null), [busy, setBusy] = useState(false)
  const { auth } = supabase

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget), get = (k: string) => String(form.get(k) ?? '').trim(), email = get('email').toLowerCase(), password = String(form.get('password') ?? '')
    const username = get('username').toLowerCase().replace(/^@/, ''), wrong = mode === 'register' ? usernameProblem(username) : null
    if (wrong) return setNote({ text: wrong, bad: true })
    setBusy(true); setNote(null)
    const back = `${location.origin}/auth/callback`
    const { error, data } = mode === 'login' ? await auth.signInWithPassword({ email, password })
      : mode === 'register' ? await auth.signUp({ email, password, options: { data: { full_name: get('name'), username }, emailRedirectTo: back } })
      : await auth.resetPasswordForEmail(email, { redirectTo: `${back}?next=/settings` })
    if (error) { setBusy(false); return setNote({ text: WHY[error.code ?? ''] ?? "That didn't work. Check your connection and try again.", bad: true }) }
    if (mode === 'forgot' || (mode === 'register' && !(data as { session?: unknown }).session)) { setBusy(false); return setNote({ text: mode === 'forgot' ? 'If that email has an account, a link is on its way. Open it in this browser.' : `Check ${email} for a link to finish signing up.` }) }
    location.assign('/')
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <main className="mx-auto grid w-full max-w-md content-center gap-5 p-6">
        <form onSubmit={submit} className="print grid gap-4 p-6 sm:p-8">
          <h1 className="text-3xl">{title}</h1>
          {mode === 'register' && <><label><span className="label">Name</span><input className="field" name="name" autoComplete="name" maxLength={60} required pattern=".*\S.*" /></label>
            <label><span className="label">Username</span><input className="field" name="username" autoComplete="username" autoCapitalize="none" maxLength={21} placeholder="small letters, numbers, _" required /></label></>}
          <label><span className="label">Email</span><input className="field" type="email" name="email" autoComplete="email" required /></label>
          {mode !== 'forgot' && <label><span className="label">{mode === 'login' ? 'Password' : 'Password (at least 8 characters)'}</span><input className="field" type="password" name="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? undefined : 8} required /></label>}
          {note && <p role={note.bad ? 'alert' : 'status'} className={`font-bold ${note.bad ? 'text-accent' : ''}`}>{note.text}</p>}
          <button className="btn" disabled={busy}>{busy ? 'One moment…' : button}</button>
          {mode !== 'forgot' && <button type="button" className="btn quiet" onClick={() => void auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/auth/callback` } })}>Continue with Google</button>}
        </form>
        <p className="flex flex-wrap justify-between gap-3">{mode === 'login' ? <><Link className="link" href="/register">Create an account</Link><Link className="link" href="/forgot-password">Forgot your password?</Link></> : <Link className="link" href="/login">Back to log in</Link>}</p>
      </main>
      <aside className="order-first flex flex-col justify-center gap-6 overflow-hidden pt-8 lg:order-none lg:py-0">
        <p className="px-6 text-4xl font-extrabold tracking-tight [font-stretch:125%] sm:text-6xl">ConnectHub</p>
        <div className="film -mr-10 lg:-rotate-3" aria-hidden="true"><div className="flex gap-2 pl-6">{['#ff8a3d,#5b1d3a', '#3aa6b9,#12324a', '#f4c542,#a33b1f', '#6ab187,#1c3b3a', '#d86c9b,#3c2360'].map((c, i) => <div key={c} className={`h-28 w-36 shrink-0 lg:h-56 lg:w-64 ${i > 2 ? 'hidden sm:block' : ''}`} style={{ background: `radial-gradient(circle at ${30 + i * 12}% 38%, #fff6 0 9%, #fff0 10%), linear-gradient(160deg, ${c})` }} />)}</div></div>
        <p className="hidden max-w-md px-6 text-xl lg:block">Photos and stories from your friends. Messages and calls when you’d rather talk.</p>
      </aside>
    </div>
  )
}
