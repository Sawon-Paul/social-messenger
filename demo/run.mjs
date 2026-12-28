// "npm run demo": starts the app with a local stand-in for Supabase and sample data. No keys needed.
import { spawn } from 'node:child_process'
import { startServer } from './server.mjs'
import seed from './seed.mjs'

const DB = 'http://127.0.0.1:54399', port = process.env.PORT ?? '3000'
export const env = {
  ...process.env, PORT: port, NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_SUPABASE_URL: DB, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'demo', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'demo',
  SUPABASE_URL: DB, SUPABASE_ANON_KEY: 'demo', SUPABASE_SERVICE_ROLE_KEY: 'demo', ...seed.env,
}
const next = (...args) => spawn(process.execPath, ['node_modules/next/dist/bin/next', ...args], { env, stdio: 'inherit' })
if (process.argv.includes('--build')) next('build').on('exit', (c) => process.exit(c ?? 1))
else {
  await startServer(seed)
  console.log(`\nDemo data is ready. Open http://localhost:${port}\n${seed.hint}\n`)
  next(process.argv.includes('--built') ? 'start' : 'dev', '-p', port).on('exit', (c) => process.exit(c ?? 0))
}
