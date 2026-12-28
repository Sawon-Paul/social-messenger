// Shared helpers for the browser tests: runs the built app on demo data in Chrome.
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

export async function check(run, { port = '3100', out = 'tests/out', ignore = [] } = {}) {
  mkdirSync(out, { recursive: true })
  const app = spawn(process.execPath, ['demo/run.mjs', '--built'], { env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'inherit'] })
  const base = `http://localhost:${port}`; let bad = 0
  const ok = (name, pass, detail = '') => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : detail) }
  const axe = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
  let browser
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(base, { redirect: 'manual' }); break } catch { await new Promise((r) => setTimeout(r, 250)) } }
    browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
    const open = async (phone, extra = {}) => {
      const ctx = await browser.newContext({ baseURL: base, viewport: phone ? { width: 375, height: 780 } : { width: 1360, height: 860 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', permissions: ['clipboard-write', 'clipboard-read'], ...extra })
      ctx.setDefaultTimeout(9000)
      const page = await ctx.newPage()
      page.on('pageerror', (e) => ok('no page errors', false, e.message))
      page.on('console', (m) => { if (m.type() === 'error' && !ignore.some((x) => x.test(m.text()))) ok('no console errors', false, `${page.url()} ${m.text().slice(0, 300)}`) })
      page.on('dialog', (d) => d.accept())
      return page
    }
    const look = async (page, name, full = true) => {
      await page.waitForTimeout(350); await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: `${out}/${name}.png`, fullPage: full })
      ok(`${name}: fits the screen`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      await page.evaluate(axe); const v = await page.evaluate(async () => (await axe.run()).violations.map((x) => `${x.id} (${x.nodes.length}): ${x.nodes[0].target} ${x.nodes[0].any[0]?.message ?? ''}`))
      ok(`${name}: accessible`, !v.length, v.join('\n       '))
    }
    await run({ open, look, ok, base, browser })
  } catch (e) { ok('finished', false, e.stack?.slice(0, 900)) }
  await browser?.close(); app.kill(); console.log(bad ? `${bad} failed` : 'All checks passed'); process.exit(bad ? 1 : 0)
}
