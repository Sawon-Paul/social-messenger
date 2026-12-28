'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bell, Images, MessageCircle, Users } from 'lucide-react'
import { useHub } from './Provider'
import { Avatar } from './ui'

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname(), { me, incoming, unread, notices, connected } = useHub(), messages = Object.values(unread).reduce((a, b) => a + b, 0)
  const links = [{ href: '/', label: 'Feed', Icon: Images, n: 0 }, { href: '/messages', label: 'Messages', Icon: MessageCircle, n: messages }, { href: '/friends', label: 'Friends', Icon: Users, n: incoming.length }, { href: '/notifications', label: 'Activity', Icon: Bell, n: notices }]
  const mine = path === `/u/${me.username}` || path === '/settings', chat = path === '/messages'
  const cell = (on: boolean) => `relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-sm font-bold md:min-h-12 md:flex-row md:justify-start md:gap-3 md:rounded-[3px] md:px-3 md:text-base ${on ? 'text-accent md:bg-tint' : 'hover:bg-tint'}`
  return (
    <div className="md:grid md:min-h-dvh md:grid-cols-[14rem_1fr]">
      <a href="#main" className="btn sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50">Skip to content</a>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-print pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:h-dvh md:border-t-0 md:border-r md:p-4">
        <p className="mb-5 hidden px-3 pt-2 text-xl font-extrabold tracking-tight [font-stretch:122%] md:block">ConnectHub</p>
        <ul className="grid grid-cols-5 md:grid-cols-1 md:gap-1">
          {links.map(({ href, label, Icon, n }) => <li key={href}><Link href={href} aria-current={path === href ? 'page' : undefined} className={cell(path === href)}><Icon size={22} aria-hidden />{label}{n > 0 && <span className="absolute top-1 left-1/2 ml-1 rounded-sm bg-(--button) px-1.5 text-xs leading-5 text-white md:static md:ml-auto">{n}<span className="sr-only"> new</span></span>}</Link></li>)}
          <li><Link href={`/u/${me.username}`} aria-current={mine ? 'page' : undefined} className={cell(mine)}><Avatar person={me} size={22} />You</Link></li>
        </ul>
      </nav>
      <main id="main" className={chat ? 'min-w-0' : 'mx-auto w-full max-w-2xl min-w-0 px-4 pt-5 pb-24 md:py-8'}>
        {!connected && <p role="status" className="print mb-4 p-3 font-bold">You’re offline. Reconnecting…</p>}
        {children}
      </main>
    </div>
  )
}
