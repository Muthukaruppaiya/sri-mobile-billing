import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const serverDir = path.join(root, 'server')
const isWin = process.platform === 'win32'
const npmCmd = isWin ? 'npm.cmd' : 'npm'

/** @type {import('node:child_process').ChildProcess[]} */
const children = []

function start(label, args, cwd) {
  const child = spawn(npmCmd, args, {
    cwd,
    stdio: 'inherit',
    env: process.env,
    shell: isWin,
  })
  child.on('exit', (code, signal) => {
    if (signal) return
    if (code && code !== 0) {
      console.error(`[${label}] exited with code ${code}`)
      shutdown(code)
    }
  })
  children.push(child)
  return child
}

function shutdown(code = 0) {
  for (const child of children) {
    if (!child.killed) {
      try {
        if (isWin && child.pid) {
          spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', shell: true })
        } else {
          child.kill('SIGTERM')
        }
      } catch {
        /* ignore */
      }
    }
  }
  process.exit(code)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

console.log('Starting API + Web together…')
console.log('  API  → http://localhost:4000')
console.log('  Web  → http://localhost:5173')
console.log('Press Ctrl+C to stop both.\n')

start('api', ['run', 'dev'], serverDir)
start('web', ['run', 'dev:web'], root)
