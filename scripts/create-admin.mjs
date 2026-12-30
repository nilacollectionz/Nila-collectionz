import { existsSync, readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { StringDecoder } from 'node:string_decoder'
import { createInterface } from 'node:readline/promises'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const devVarsPath = resolve(projectRoot, '.dev.vars')

function localSecret(name) {
  if (!existsSync(devVarsPath)) return ''
  for (const line of readFileSync(devVarsPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(new RegExp(`^\\s*${name}\\s*=\\s*(.*?)\\s*$`))
    if (!match) continue
    const value = match[1]
    return value.replace(/^(['"])(.*)\1$/, '$2')
  }
  return ''
}

function promptHidden(label) {
  const input = process.stdin
  if (!input.isTTY || typeof input.setRawMode !== 'function') {
    return Promise.reject(new Error('Run this command in an interactive terminal so passwords can be entered without echo.'))
  }

  return new Promise((resolvePrompt, rejectPrompt) => {
    const decoder = new StringDecoder('utf8')
    let value = ''
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      input.off('data', onData)
      input.setRawMode(false)
      process.stdout.write('\n')
    }
    const onData = chunk => {
      for (const character of decoder.write(chunk)) {
        if (character === '\u0003' || character === '\u0004') {
          finish()
          rejectPrompt(new Error('Administrator setup cancelled.'))
          return
        }
        if (character === '\r' || character === '\n') {
          finish()
          resolvePrompt(value)
          return
        }
        if (character === '\b' || character === '\u007f') {
          value = Array.from(value).slice(0, -1).join('')
        } else if (character >= ' ') {
          value += character
        }
      }
    }

    process.stdout.write(label)
    input.setRawMode(true)
    input.resume()
    input.on('data', onData)
  })
}

async function main() {
  const setupToken = localSecret('ADMIN_SETUP_TOKEN')
  if (!/^[a-f0-9]{64}$/i.test(setupToken)) {
    throw new Error('No local setup token found. Start the app with `npm run dev`, then retry.')
  }
  if (!process.stdin.isTTY) {
    throw new Error('Run this command in an interactive terminal so passwords can be entered without echo.')
  }

  const prompts = createInterface({ input: process.stdin, output: process.stdout })
  let username
  try {
    username = (await prompts.question('Admin username (3-32 letters, numbers, dots, underscores or hyphens): ')).trim().toLowerCase()
  } finally {
    prompts.close()
  }
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
    throw new Error('Username must be 3-32 letters, numbers, dots, underscores or hyphens.')
  }

  let password = ''
  let confirmation = ''
  try {
    password = await promptHidden('Password (12-72 UTF-8 bytes; input hidden): ')
    confirmation = await promptHidden('Confirm password (input hidden): ')
    const passwordBytes = Buffer.byteLength(password, 'utf8')
    if (passwordBytes < 12 || passwordBytes > 72) {
      throw new Error('Password must contain 12-72 UTF-8 bytes.')
    }
    if (password !== confirmation) throw new Error('Passwords do not match.')
    if (new Set(['password123!', 'password123', 'admin12345678', 'qwerty123456', 'letmein123456', 'welcome12345']).has(password.toLowerCase())) {
      throw new Error('Choose a less common password.')
    }

    let response
    try {
      response = await fetch('http://127.0.0.1:8787/api/admin/setup', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${setupToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ username, password }),
        signal: AbortSignal.timeout(10000),
      })
    } catch {
      throw new Error('Cannot reach the local Worker at 127.0.0.1:8787. Start `npm run dev`, then retry.')
    }

    const result = await response.json().catch(() => null)
    if (response.status === 409) {
      throw new Error('An administrator account already exists. Existing accounts were not changed.')
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error('Local setup authorization failed. Restart `npm run dev`, then retry.')
    }
    if (!response.ok) {
      throw new Error(result?.error || `Administrator setup failed with HTTP ${response.status}.`)
    }

    console.log(`Administrator "${username}" created. Sign in at http://localhost:5173/admin/login.`)
  } finally {
    password = ''
    confirmation = ''
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Administrator setup failed.')
  process.exitCode = 1
})
