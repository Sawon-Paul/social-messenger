import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const OPEN = ['/login', '/register', '/forgot-password']

// Keeps the sign-in fresh, and shows the app only to people who are logged in.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      },
    },
  })
  const { data: { user } } = await supabase.auth.getUser()
  const { pathname } = request.nextUrl
  const go = (to: string) => { const redirect = NextResponse.redirect(new URL(to, request.url)); response.cookies.getAll().forEach((c) => redirect.cookies.set(c)); return redirect }
  if (!user && !OPEN.includes(pathname) && pathname !== '/auth/callback') return go('/login')
  if (user && OPEN.includes(pathname)) return go('/')
  return response
}

export const config = { matcher: ['/((?!_next/static|_next/image|.*\\.svg$).*)'] }
