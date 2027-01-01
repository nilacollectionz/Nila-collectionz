import { createRemoteJWKSet, customFetch, errors, jwtVerify } from 'jose'

export type AdminAuthEnvironment = {
 JWT_SECRET?: string
 CF_ACCESS_AUD?: string
 CF_ACCESS_TEAM_DOMAIN?: string
 ADMIN_ALLOWED_EMAILS?: string
 CF_ACCESS_LOCAL_DEV_BYPASS?: string
}

export type AdminSessionClaims = {
 iss: 'nila-collection-admin'
 aud: 'nila-admin-api'
 sub: string
 role: 'Administrator'
 jti: string
 iat: number
 nbf: number
 exp: number
}

export type CloudflareAccessConfiguration = {
 issuer: string
 audience: string
 allowedEmails: ReadonlySet<string>
}

export type VerifiedCloudflareAccessIdentity = {
 subject: string
 email: string
}

type RemoteFetch = (
 url: string,
 options: { headers: Headers; method: 'GET'; redirect: 'manual'; signal: AbortSignal },
) => Promise<Response>

const encoder = new TextEncoder()
const adminIssuer = 'nila-collection-admin'
const adminAudience = 'nila-admin-api'
const adminSessionLifetimeSeconds = 8 * 60 * 60
const productionAdminOrigin = 'https://nilacollectionz.in'
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const accessJwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

const base64UrlEncode = (bytes: Uint8Array) => {
 let binary = ''
 for (const byte of bytes) binary += String.fromCharCode(byte)
 return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

const base64UrlDecode = (value: string) => {
 if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid base64url value')
 const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
 const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4))
 return Uint8Array.from(binary, character => character.charCodeAt(0))
}

const decodeJson = <T>(value: string): T => JSON.parse(new TextDecoder().decode(base64UrlDecode(value))) as T

const hmacKey = async (secret: string) => crypto.subtle.importKey(
 'raw',
 encoder.encode(secret),
 { name: 'HMAC', hash: 'SHA-256' },
 false,
 ['sign', 'verify']
)

const parseAccessIssuer = (value: string | undefined) => {
 if (!value) return null
 try {
  const parsed = new URL(value.trim())
  if (
   parsed.protocol !== 'https:' ||
   !parsed.hostname.endsWith('.cloudflareaccess.com') ||
   parsed.pathname !== '/' ||
   parsed.search ||
   parsed.hash ||
   parsed.username ||
   parsed.password
  ) return null
  return parsed.origin
 } catch {
  return null
 }
}

export function configuredCloudflareAccess(environment: AdminAuthEnvironment): CloudflareAccessConfiguration | null {
 const issuer = parseAccessIssuer(environment.CF_ACCESS_TEAM_DOMAIN)
 const audience = environment.CF_ACCESS_AUD?.trim() || ''
 const allowedEmails = new Set((environment.ADMIN_ALLOWED_EMAILS || '')
  .split(',')
  .map(email => email.trim().toLowerCase())
  .filter(email => emailPattern.test(email)))
 if (!issuer || !audience || audience.length > 1024 || /\s/.test(audience) || !allowedEmails.size) return null
 return { issuer, audience, allowedEmails }
}

export function configuredAdminSessionSecret(environment: AdminAuthEnvironment) {
 const secret = environment.JWT_SECRET?.trim() || ''
 return encoder.encode(secret).length >= 32 ? secret : null
}

export function isAllowedAdminEmail(email: string, allowedEmails: ReadonlySet<string>) {
 const normalizedEmail = email.trim().toLowerCase()
 return emailPattern.test(normalizedEmail) && allowedEmails.has(normalizedEmail)
}

export function isCanonicalAdminOrigin(origin: string) {
 try {
  const parsed = new URL(origin)
  return parsed.origin === productionAdminOrigin ||
   (parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname))
 } catch {
  return false
 }
}

const isLoopbackAdminOrigin = (origin: string) => {
 try {
  const parsed = new URL(origin)
  return parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
 } catch {
  return false
 }
}

const isAdminPath = (pathname: string) =>
 pathname === '/admin' || pathname.startsWith('/admin/') ||
 pathname === '/api/admin' || pathname.startsWith('/api/admin/')

export function classifyAdminPath(pathname: string) {
 let candidate = pathname
 let protectedPath = false
 let canonical = true
 for (;;) {
  const normalized = candidate.replace(/\\/g, '/').replace(/\/{2,}/g, '/')
  if (isAdminPath(normalized)) {
   protectedPath = true
   canonical &&= normalized === pathname
  }
  if (!candidate.includes('%')) break
  try {
   const decoded = decodeURIComponent(candidate)
   if (decoded === candidate) break
   candidate = decoded
   canonical = false
  } catch {
   if (isAdminPath(normalized)) protectedPath = true
   canonical = false
   break
  }
 }
 return { protected: protectedPath, canonical: protectedPath && canonical }
}

export class CloudflareAccessKeysUnavailable extends Error {
 constructor() {
  super('Cloudflare Access signing keys are unavailable')
  this.name = 'CloudflareAccessKeysUnavailable'
 }
}

const getRemoteJwks = (issuer: string, fetcher?: RemoteFetch) => {
 const url = new URL('/cdn-cgi/access/certs', issuer)
 const options = { cacheMaxAge: 10 * 60 * 1000, cooldownDuration: 30 * 1000, timeoutDuration: 5 * 1000 }
 const guardedFetch: RemoteFetch = async (target, requestOptions) => {
  let response: Response
  try {
   response = await (fetcher || fetch)(target, requestOptions)
  } catch {
   throw new CloudflareAccessKeysUnavailable()
  }
  if (response.status !== 200) throw new CloudflareAccessKeysUnavailable()
  const body = await response.clone().json().catch(() => null) as { keys?: unknown } | null
  if (!body || !Array.isArray(body.keys) || !body.keys.length) throw new CloudflareAccessKeysUnavailable()
  return response
 }
 if (fetcher) return createRemoteJWKSet(url, { ...options, [customFetch]: guardedFetch })
 let jwks = accessJwksCache.get(issuer)
 if (!jwks) {
  jwks = createRemoteJWKSet(url, { ...options, [customFetch]: guardedFetch })
  accessJwksCache.set(issuer, jwks)
 }
 return jwks
}

export async function verifyCloudflareAccessJwt(
 token: string,
 configuration: CloudflareAccessConfiguration,
 options: { now?: number; fetcher?: RemoteFetch } = {},
): Promise<VerifiedCloudflareAccessIdentity | null> {
 if (!token || token.length > 16_384) return null
 const now = options.now ?? Math.floor(Date.now() / 1000)
 try {
  const { payload, protectedHeader } = await jwtVerify(token, getRemoteJwks(configuration.issuer, options.fetcher), {
   issuer: configuration.issuer,
   audience: configuration.audience,
   algorithms: ['RS256'],
   requiredClaims: ['exp', 'iat'],
   clockTolerance: 5,
   currentDate: new Date(now * 1000),
  })
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
  if (
   protectedHeader.alg !== 'RS256' ||
   typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 255 ||
   !Number.isSafeInteger(payload.iat) || Number(payload.iat) > now + 5 ||
   !Number.isSafeInteger(payload.exp) || Number(payload.exp) <= Number(payload.iat) ||
   (payload.nbf !== undefined && (!Number.isSafeInteger(payload.nbf) || Number(payload.nbf) > now + 5)) ||
   !isAllowedAdminEmail(email, configuration.allowedEmails)
  ) return null
  return { subject: payload.sub, email }
 } catch (error) {
  if (error instanceof CloudflareAccessKeysUnavailable) throw error
  if (error instanceof errors.JOSEError) {
   if (error.code.startsWith('ERR_JWKS') && error.code !== 'ERR_JWKS_NO_MATCHING_KEY') {
    throw new CloudflareAccessKeysUnavailable()
   }
   return null
  }
  throw new CloudflareAccessKeysUnavailable()
 }
}

export function createCloudflareAccessMiddleware(verify = verifyCloudflareAccessJwt) {
 return async (c: any, next: () => Promise<void>) => {
  const requestUrl = new URL(c.req.url)
  const path = classifyAdminPath(requestUrl.pathname)
  if (!path.protected) {
   await next()
   return
  }
  if (!path.canonical || !isCanonicalAdminOrigin(requestUrl.origin)) return c.json({ error: 'Forbidden' }, 403)
  if (isLoopbackAdminOrigin(requestUrl.origin) && c.env.CF_ACCESS_LOCAL_DEV_BYPASS === 'true') {
   await next()
   return
  }
  const configuration = configuredCloudflareAccess(c.env)
  if (!configuration) return c.json({ error: 'Admin access is not configured' }, 503)
  const assertion = c.req.header('Cf-Access-Jwt-Assertion')
  if (!assertion) return c.json({ error: 'Cloudflare Access authorization is required' }, 403)
  let identity: VerifiedCloudflareAccessIdentity | null
  try {
   identity = await verify(assertion, configuration)
  } catch {
   return c.json({ error: 'Cloudflare Access verification is unavailable' }, 503)
  }
  if (!identity) return c.json({ error: 'Forbidden' }, 403)
  await next()
 }
}

export const requireCloudflareAccess = createCloudflareAccessMiddleware()

export async function createAdminSessionJwt(secret: string, claims: AdminSessionClaims) {
 const header = base64UrlEncode(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })))
 const payload = base64UrlEncode(encoder.encode(JSON.stringify(claims)))
 const signingInput = `${header}.${payload}`
 const key = await hmacKey(secret)
 const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput)))
 return `${signingInput}.${base64UrlEncode(signature)}`
}

export async function verifyAdminSessionJwt(
 secret: string,
 token: string | undefined,
 now = Math.floor(Date.now() / 1000),
): Promise<AdminSessionClaims | null> {
 if (!token || token.length > 4096) return null
 const [encodedHeader, encodedPayload, encodedSignature, extra] = token.split('.')
 if (!encodedHeader || !encodedPayload || !encodedSignature || extra !== undefined) return null
 try {
  const header = decodeJson<{ alg?: string; typ?: string }>(encodedHeader)
  if (header.alg !== 'HS256' || header.typ !== 'JWT') return null
  const key = await hmacKey(secret)
  const valid = await crypto.subtle.verify('HMAC', key, base64UrlDecode(encodedSignature), encoder.encode(`${encodedHeader}.${encodedPayload}`))
  if (!valid) return null
  const claims = decodeJson<AdminSessionClaims>(encodedPayload)
  if (
   claims.iss !== adminIssuer || claims.aud !== adminAudience ||
   typeof claims.sub !== 'string' || !claims.sub ||
   typeof claims.jti !== 'string' || claims.jti.length < 16 ||
   claims.role !== 'Administrator' ||
   !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.nbf) || !Number.isSafeInteger(claims.exp) ||
   claims.nbf > now || claims.iat > now + 60 || claims.exp <= now ||
   claims.exp <= claims.iat || claims.exp - claims.iat > adminSessionLifetimeSeconds
  ) return null
  return claims
 } catch {
  return null
 }
}

export const ADMIN_SESSION_LIFETIME_SECONDS = adminSessionLifetimeSeconds
export const ADMIN_SESSION_ISSUER = adminIssuer
export const ADMIN_SESSION_AUDIENCE = adminAudience
