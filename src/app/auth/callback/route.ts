import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Google sign-in and emailed links land here.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code'), next = request.nextUrl.searchParams.get('next')
  const { error } = code ? await (await createClient()).auth.exchangeCodeForSession(code) : { error: true }
  return NextResponse.redirect(new URL(error ? '/login?problem=link' : next === '/settings' ? next : '/', request.url))
}
