// Edge, Chrome or Chromium without a window, always with its own temporary profile: the user's browser is never touched.
import { writeFileSync, readFileSync, existsSync, mkdtempSync, rmSync, readdirSync, lstatSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { tmpdir, homedir } from 'node:os'
import { join, delimiter } from 'node:path'
import { pathToFileURL } from 'node:url'

const run = promisify(execFile)
const TIME_LIMIT = 90_000

// BLOODHOUND_BROWSER names the program; when it is set, nothing else is tried.
export const findBrowser = (env = process.env, platform = process.platform) => {
  if (env.BLOODHOUND_BROWSER) return existsSync(env.BLOODHOUND_BROWSER) ? env.BLOODHOUND_BROWSER : null
  let list
  if (platform === 'win32') {
    const roots = [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean)
    list = ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe', 'Chromium/Application/chrome.exe'].flatMap(p => roots.map(r => join(r, p)))
  } else if (platform === 'darwin') {
    list = ['Google Chrome', 'Microsoft Edge', 'Chromium'].flatMap(n => ['', homedir()].map(r => `${r}/Applications/${n}.app/Contents/MacOS/${n}`))
  } else {
    const dirs = (env.PATH ?? '').split(delimiter).filter(Boolean)
    list = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].flatMap(n => dirs.map(d => join(d, n)))
  }
  return list.find(existsSync) ?? null
}

const PREFIX = 'bloodhound-report-', DAY = 86_400_000
// A killed run leaves its folder. Only real folders older than a day go: a younger one may be in use, and a link is never followed.
export const sweep = (dir = tmpdir(), now = Date.now()) => {
  for (const name of readdirSync(dir)) {
    if (!name.startsWith(PREFIX)) continue
    const path = join(dir, name)
    try {
      const s = lstatSync(path)
      if (s.isDirectory() && now - s.mtimeMs > DAY) rmSync(path, { recursive: true, force: true })
    } catch { /* gone already, or held: a next run tries again */ }
  }
}

// Runs `use` with a printer; the temporary folder with the profiles is removed afterwards, also after an error.
export const withBrowser = async (browser, use) => {
  try { sweep() } catch { /* a temp folder that cannot be listed: printing goes on */ }
  const work = mkdtempSync(join(tmpdir(), PREFIX))
  let turn = 0
  const open = async (html, args) => {
    const n = ++turn, file = join(work, `${n}.html`)
    writeFileSync(file, html)
    return run(browser, ['--headless', `--user-data-dir=${join(work, 'profile-' + n)}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', ...args, pathToFileURL(file).href],
      { maxBuffer: 1e8, encoding: 'utf8', timeout: TIME_LIMIT, killSignal: 'SIGKILL', windowsHide: true })
  }
  try {
    return await use({
      print: async html => {
        const pdf = join(work, `${turn + 1}.pdf`)
        await open(html, [`--print-to-pdf=${pdf}`, '--no-pdf-header-footer', '--generate-pdf-document-outline'])
        return readFileSync(pdf)
      },
      // The page after its scripts ran.
      dom: async html => (await open(html, ['--virtual-time-budget=5000', '--dump-dom'])).stdout,
    })
  } finally {
    // The browser can hold a file for a moment after it ends.
    try { rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }) } catch { /* left in the temp folder */ }
  }
}

// The browser writes every link target into the PDF as plain text: page and height on it. That is enough to see where everything landed.
export const TOP = 26, BOTTOM = 297 - 23
export const places = pdf => {
  const s = pdf.toString('latin1')
  const objects = Object.fromEntries([...s.matchAll(/(?:^|\n)(\d+) 0 obj\s([\s\S]*?)endobj/g)].map(m => [m[1], m[2]]))
  const walk = id => /\/Type\s*\/Pages\b/.test(objects[id]) ? [...objects[id].match(/\/Kids\s*\[([^\]]*)\]/)[1].matchAll(/(\d+) 0 R/g)].flatMap(m => walk(m[1])) : [id]
  const order = walk(s.match(/\/Type\s*\/Catalog[\s\S]*?\/Pages (\d+) 0 R/)[1]), at = {}
  for (const m of s.matchAll(/\/([\w-]+)\s*\[(\d+) 0 R\s*\/XYZ\s+[\d.-]+\s+([\d.-]+)/g)) at[m[1]] = { page: order.indexOf(m[2]) + 1, mm: TOP + 297 - m[3] / 72 * 25.4 }
  // Every link rectangle starts at the left margin of 23 mm at least; the probe stands 20 mm further.
  const probe = [...s.matchAll(/\/Rect \[([\d.]+)/g)].some(m => Math.abs(m[1] - 43 / 25.4 * 72) < .6)
  return { at, count: order.length, probe }
}
