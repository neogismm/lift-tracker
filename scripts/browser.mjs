#!/usr/bin/env node
// Headless browser for throwaway scripts that check the local app, using a Playwright that is
// already installed (no dependency, no disk search). Local URLs only, never production or its database.
// `node scripts/browser.mjs` prints the paths it found.
//
//   import { openApp, settled } from '<repo>/scripts/browser.mjs'
//   const { page, errors, close } = await openApp() // dev server on :5173, demo data
//   await page.getByRole('navigation').waitFor() // wait for content, never a fixed sleep
//   await settled(page) // fonts loaded, animations done
//   await page.screenshot({ path: 'today.png' })
//   console.log(errors); await close()
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const INSTALL_HINT =
  'Install it with `npm install -g @playwright/mcp`, then install its Chromium with ' +
  '`npx playwright install chromium` (same Playwright version), or set PLAYWRIGHT_CORE to a playwright-core folder.'

const subdirs = (dir) => {
  try {
    return readdirSync(dir).map((name) => join(dir, name))
  } catch {
    return []
  }
}

// Read npm's prefix from where it is configured; `npm root -g` costs a whole npm start-up.
function globalRoots() {
  let npmrcPrefix
  try {
    const npmrc = readFileSync(join(homedir(), '.npmrc'), 'utf8')
    npmrcPrefix = /^\s*prefix\s*=\s*(.+?)\s*$/m.exec(npmrc)?.[1].replace(/^(~|\$\{HOME\})/, homedir())
  } catch {
    // No ~/.npmrc.
  }
  const nodePrefix = process.platform === 'win32' ? dirname(process.execPath) : dirname(dirname(process.execPath))
  const prefixes = [process.env.npm_config_prefix, process.env.NPM_CONFIG_PREFIX, npmrcPrefix, nodePrefix]
  return [...new Set(prefixes.filter(Boolean))].map((prefix) =>
    join(prefix, process.platform === 'win32' ? 'node_modules' : 'lib/node_modules'),
  )
}

function candidates() {
  const env = process.env.PLAYWRIGHT_CORE
  return [
    ...(env ? [resolve(env)] : []),
    fileURLToPath(new URL('../node_modules/playwright-core', import.meta.url)),
    ...globalRoots().flatMap((root) => [
      join(root, '@playwright/mcp/node_modules/playwright-core'),
      join(root, 'playwright-core'),
    ]),
    ...subdirs(join(homedir(), '.npm/_npx')).map((dir) => join(dir, 'node_modules/playwright-core')),
  ].filter((dir) => existsSync(join(dir, 'package.json')))
}

// The binary inside one build folder such as chromium-1234/ or chromium_headless_shell-1234/.
function binaryIn(build) {
  const names = [
    'chrome-headless-shell',
    'chrome-headless-shell.exe',
    'headless_shell',
    'chrome',
    'chrome.exe',
    'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  ]
  return subdirs(build)
    .flatMap((dir) => names.map((name) => join(dir, name)))
    .find((file) => existsSync(file))
}

const revision = (dir) => Number(dir.slice(dir.lastIndexOf('-') + 1))

function newestBinary(browsersDir, pattern) {
  return subdirs(browsersDir)
    .filter((dir) => pattern.test(dir))
    .sort((a, b) => revision(b) - revision(a))
    .map(binaryIn)
    .find(Boolean)
}

let found

// Prefer a copy whose own headless shell is installed (a plain headless launch works), then one
// whose full Chromium is, then any copy driving the newest build there is.
function resolvePlaywright() {
  if (found) return found
  const require = createRequire(import.meta.url)
  const copies = []
  for (const core of candidates()) {
    try {
      const { chromium } = require(core)
      const full = chromium.executablePath()
      // .../<browsers folder>/chromium-<revision>/<platform>/chrome
      const match = /^(.*)[\\/]chromium-(\d+)[\\/]/.exec(full)
      const browsersDir = match?.[1]
      const shell = match && binaryIn(join(browsersDir, `chromium_headless_shell-${match[2]}`))
      copies.push({ core, chromium, browsersDir, shell, full })
    } catch {
      // Broken or incompatible copy; try the next one.
    }
  }

  let copy = copies.find((c) => c.shell)
  if (copy) return (found = { ...copy, executable: copy.shell, launch: {} })
  copy = copies.find((c) => existsSync(c.full))
  if (copy) return (found = { ...copy, executable: copy.full, launch: { executablePath: copy.full } })
  for (const c of copies) {
    if (!c.browsersDir) continue
    const executable =
      newestBinary(c.browsersDir, /[\\/]chromium_headless_shell-\d+$/) ??
      newestBinary(c.browsersDir, /[\\/]chromium-\d+$/)
    if (executable) return (found = { ...c, executable, launch: { executablePath: executable } })
  }
  throw new Error(
    copies.length
      ? `Found playwright-core (${copies[0].core}) but no installed Chromium build. ${INSTALL_HINT}`
      : `playwright-core not found. ${INSTALL_HINT}`,
  )
}

/** The ffmpeg that Playwright downloads next to its browsers, or null. */
export function ffmpegPath() {
  let browsersDir
  try {
    browsersDir = resolvePlaywright().browsersDir
  } catch {
    return null
  }
  const builds = subdirs(browsersDir ?? '')
    .filter((dir) => /[\\/]ffmpeg-\d+$/.test(dir))
    .sort((a, b) => revision(b) - revision(a))
  return (
    builds
      .flatMap((dir) => ['ffmpeg-linux', 'ffmpeg-mac', 'ffmpeg-win64.exe'].map((name) => join(dir, name)))
      .find((file) => existsSync(file)) ?? null
  )
}

function isLocal(url) {
  try {
    const { protocol, hostname } = new URL(url)
    return (protocol === 'http:' || protocol === 'https:') && LOCAL_HOSTS.has(hostname)
  } catch {
    return false
  }
}

// Chromium itself can't look up any other host, whatever asks (redirects, workers, WebSockets), so
// nothing here can reach production or its database. Exercise pictures are the one exception.
const NETWORK_ARGS = [
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1, EXCLUDE [::1], EXCLUDE raw.githubusercontent.com',
  '--no-proxy-server',
]

// Reports what was blocked, and keeps the page where it is when something navigates it elsewhere.
async function guardNavigation(context, errors) {
  context.on('requestfailed', (request) => {
    if (/^(https?|wss?):/.test(request.url()) && !isLocal(request.url())) errors.push(`blocked request to ${request.url()}`)
  })
  await context.route(
    (url) => !isLocal(url.href),
    (route) => (route.request().isNavigationRequest() ? route.abort('aborted') : route.continue()),
  )
}

/**
 * Opens the local app in headless Chromium at a phone size. Other options (deviceScaleFactor,
 * hasTouch, …) go to the browser context. `errors` collects page errors and console errors.
 */
export async function openApp({ url = 'http://127.0.0.1:5173/?demo', width = 390, height = 844, ...options } = {}) {
  if (!isLocal(url)) throw new Error(`openApp only opens localhost, 127.0.0.1 or [::1], not ${url}`)
  const { chromium, launch } = resolvePlaywright()
  const browser = await chromium.launch({ ...launch, headless: true, args: NETWORK_ARGS })
  const close = () => browser.close()
  try {
    // A service worker would answer requests out of the navigation guard's sight.
    const context = await browser.newContext({ viewport: { width, height }, ...options, serviceWorkers: 'block' })
    context.setDefaultTimeout(3000)
    context.setDefaultNavigationTimeout(15000)
    const errors = []
    context.on('weberror', (e) => errors.push(`page error: ${e.error().message}`))
    context.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console error: ${m.text()}`)
    })
    await guardNavigation(context, errors)
    const page = await context.newPage()
    await page.goto(url)
    return { browser, page, errors, close }
  } catch (error) {
    await close()
    throw error
  }
}

/** Resolves once fonts are loaded and no finite animation or transition is running (at most ~2s). */
export async function settled(page) {
  const idle = page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    const running = () =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity)
    await document.fonts.ready
    // Two frames, so that styles just applied have started their transitions.
    for (await frame(); running().length; await frame()) {
      await Promise.allSettled(running().map((a) => a.finished))
    }
  })
  // Timed here, not in the page, whose clock a script may have paused.
  let timer
  const deadline = new Promise((done) => (timer = setTimeout(done, 2000)))
  await Promise.race([idle, deadline]).finally(() => clearTimeout(timer))
  idle.catch(() => {}) // the page may close while it still waits
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { core, executable } = resolvePlaywright()
    console.log(`playwright-core  ${core}\nchromium         ${executable}\nffmpeg           ${ffmpegPath() ?? 'not found'}`)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
