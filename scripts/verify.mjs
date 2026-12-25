#!/usr/bin/env node
// Lift Tracker pre-commit checks: typecheck, lint, tests and a production build, all at once.
//
// The build goes to node_modules/.tmp/verify-dist, never dist/ (that is what gets deployed).
import { spawn } from 'node:child_process'
import { constants } from 'node:os'
import { join, resolve } from 'node:path'
import { stripVTControlCharacters } from 'node:util'

const root = resolve(import.meta.dirname, '..')
if (process.argv.length > 2) {
  console.error('verify: takes no arguments; it always runs every check.')
  process.exit(2)
}

const steps = [
  { name: 'typecheck', bin: 'tsc', args: ['-b'] },
  { name: 'lint', bin: 'oxlint', args: [] },
  { name: 'test', bin: 'vitest', args: ['run'] },
  { name: 'build', bin: 'vite', args: ['build', '--outDir', 'node_modules/.tmp/verify-dist', '--emptyOutDir'] },
]

// Each step leads its own process group, so one signal also reaches its workers.
const groups = new Set()
function killAll(signal) {
  for (const pid of groups) {
    try {
      process.kill(-pid, signal)
    } catch {
      // The group has already exited.
    }
  }
}

// `npm run verify | head` closes the pipe early; the checks still finish and set the exit code.
process.stdout.on('error', () => {})
process.stderr.on('error', () => {})

let interrupted
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT']) {
  process.on(signal, () => {
    if (interrupted) return
    interrupted = signal
    killAll('SIGTERM')
    setTimeout(() => killAll('SIGKILL'), 2000).unref()
  })
}
process.on('exit', () => {
  if (interrupted) killAll('SIGKILL')
})

function run(step) {
  const started = Date.now()
  const chunks = []
  return new Promise((done) => {
    let error
    const child = spawn(join(root, 'node_modules/.bin', step.bin), step.args, {
      cwd: root,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    if (child.pid) groups.add(child.pid)
    child.stdout?.on('data', (chunk) => chunks.push(chunk))
    child.stderr?.on('data', (chunk) => chunks.push(chunk))
    child.on('error', (e) => (error = e))
    child.on('close', (code, signal) => {
      // An interrupted step may leave a worker behind that ignored the first signal.
      if (!interrupted) groups.delete(child.pid)
      const ok = !error && code === 0
      const why = error ? error.message : signal ? `killed by ${signal}` : `exit ${code}`
      const seconds = ((Date.now() - started) / 1000).toFixed(1)
      console.log(`${step.name.padEnd(9)}  ${ok ? 'ok    ' : 'FAILED'}  ${seconds}s${ok ? '' : `  (${why})`}`)
      done({ ...step, ok, output: Buffer.concat(chunks).toString() })
    })
  })
}

const started = Date.now()
const results = await Promise.all(steps.map(run))

if (interrupted) {
  console.error(`verify: interrupted by ${interrupted}`)
  process.exitCode = 128 + constants.signals[interrupted]
} else {
  for (const { name, ok, output } of results) {
    const plain = stripVTControlCharacters(output)
    if (!ok) console.log(`\n--- ${name} output ---\n${output.trimEnd()}`)
    else if (name === 'test') console.log(`\n${plain.match(/^\s*(Test Files|Tests)\s.*$/gm)?.join('\n') ?? plain.trimEnd()}`)
    else if (name === 'lint' && /warning/i.test(plain) && !/\b0 warnings\b/.test(plain)) console.log(`\n${output.trimEnd()}`)
  }
  const failed = results.filter((result) => !result.ok).map((result) => result.name)
  const total = ((Date.now() - started) / 1000).toFixed(1)
  console.log(`\nverify: ${failed.length ? `FAILED (${failed.join(', ')})` : 'all passed'} in ${total}s`)
  process.exitCode = failed.length ? 1 : 0
}
