import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const devVarsPath = resolve(projectRoot, '.dev.vars')
const localVars = existsSync(devVarsPath) ? readFileSync(devVarsPath, 'utf8') : ''
const lines = localVars.trimEnd() ? localVars.trimEnd().split(/\r?\n/) : []
const isUsableSecret = value => Boolean(value && !/^(?:replace-with|placeholder|your[-_])/i.test(value))
const configuredValue = name => {
  const fromEnvironment = process.env[name]?.trim()
  if (fromEnvironment) return fromEnvironment
  const match = lines.find(line => new RegExp(`^\\s*${name}\\s*=`).test(line))
  return match?.slice(match.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2') || ''
}
const setLocalSecret = (name, value) => {
  const index = lines.findIndex(line => new RegExp(`^\\s*${name}\\s*=`).test(line))
  const entry = `${name}=${value}`
  if (index >= 0) lines[index] = entry
  else lines.push(entry)
}

let secretsChanged = false
if (!isUsableSecret(configuredValue('ADMIN_COOKIE_SECRET')) && !isUsableSecret(configuredValue('JWT_SECRET'))) {
  setLocalSecret('ADMIN_COOKIE_SECRET', randomBytes(32).toString('hex'))
  console.log('Created a random local admin signing secret in the git-ignored .dev.vars file.')
  secretsChanged = true
}
if (!isUsableSecret(configuredValue('ADMIN_SETUP_TOKEN'))) {
  setLocalSecret('ADMIN_SETUP_TOKEN', randomBytes(32).toString('hex'))
  console.log('Created a one-time local admin setup token in the git-ignored .dev.vars file.')
  secretsChanged = true
}
if (secretsChanged) {
  writeFileSync(devVarsPath, `${lines.join('\n')}\n`, { encoding: 'utf8', mode: 0o600 })
}

const run = (script, args = []) => spawn(process.execPath, [
  resolve(projectRoot, 'node_modules', script),
  ...args,
], { cwd: projectRoot, stdio: 'inherit' })

const worker = run('wrangler/bin/wrangler.js', [
  'dev',
  '--config',
  resolve(projectRoot, 'wrangler.jsonc'),
  '--port',
  '8787',
])
const vite = run('vite/bin/vite.js', process.argv.slice(2))

let stopping = false
const stop = (code = 0) => {
  if (stopping) return
  stopping = true
  process.exitCode = code
  worker.kill('SIGINT')
  vite.kill('SIGTERM')
}

worker.on('error', error => {
  console.error('Unable to start the Worker:', error)
  stop(1)
})
vite.on('error', error => {
  console.error('Unable to start Vite:', error)
  stop(1)
})
worker.on('exit', code => stop(code ?? 1))
vite.on('exit', code => stop(code ?? 1))

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
