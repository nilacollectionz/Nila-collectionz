import test from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { exportJWK, SignJWT } from 'jose'
import {
  ADMIN_SESSION_AUDIENCE,
  ADMIN_SESSION_ISSUER,
  ADMIN_SESSION_LIFETIME_SECONDS,
  CloudflareAccessKeysUnavailable,
  classifyAdminPath,
  configuredAdminSessionSecret,
  configuredCloudflareAccess,
  createAdminSessionJwt,
  createCloudflareAccessMiddleware,
  isAllowedAdminEmail,
  isCanonicalAdminOrigin,
  verifyAdminSessionJwt,
  verifyCloudflareAccessJwt,
} from './admin-auth.ts'

const now = 1_800_000_000
const adminSecret = 'a'.repeat(32)
const accessEnvironment = {
  CF_ACCESS_AUD: 'test-application-audience',
  CF_ACCESS_TEAM_DOMAIN: 'https://test-team.cloudflareaccess.com',
  ADMIN_ALLOWED_EMAILS: 'nitheshdeva97@gmail.com, nilacollection66@gmail.com',
}
const accessConfig = configuredCloudflareAccess(accessEnvironment)
assert.ok(accessConfig)

const generateSigningKey = async () => {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: Uint8Array.of(1, 0, 1), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )
  return { ...pair, jwk: { ...await exportJWK(pair.publicKey), kid: 'access-test-key', use: 'sig', alg: 'RS256' } }
}

const accessKeys = await generateSigningKey()
const fetchKeys = keys => async (url, options) => {
  assert.equal(url, 'https://test-team.cloudflareaccess.com/cdn-cgi/access/certs')
  assert.equal(options.method, 'GET')
  return new Response(JSON.stringify({ keys }), {
    status: 200,
    headers: { 'cache-control': 'public, max-age=300', 'content-type': 'application/json' },
  })
}

const accessToken = async (keyPair, overrides = {}, header = {}) => {
  const payload = {
    iss: accessConfig.issuer,
    aud: accessConfig.audience,
    sub: 'access-subject-123',
    email: 'nitheshdeva97@gmail.com',
    iat: now,
    nbf: now,
    exp: now + 600,
    ...overrides,
  }
  return new SignJWT(payload).setProtectedHeader({ alg: 'RS256', kid: 'access-test-key', typ: 'JWT', ...header }).sign(keyPair.privateKey)
}

test('Access configuration fails closed and validates its issuer and audience', () => {
  assert.ok(configuredCloudflareAccess(accessEnvironment))
  assert.equal(configuredCloudflareAccess({ ...accessEnvironment, CF_ACCESS_AUD: '' }), null)
  assert.equal(configuredCloudflareAccess({ ...accessEnvironment, CF_ACCESS_TEAM_DOMAIN: 'http://test-team.cloudflareaccess.com' }), null)
  assert.equal(configuredCloudflareAccess({ ...accessEnvironment, CF_ACCESS_TEAM_DOMAIN: 'https://attacker.example' }), null)
  assert.equal(configuredCloudflareAccess({ ...accessEnvironment, ADMIN_ALLOWED_EMAILS: '' }), null)
  assert.equal(configuredAdminSessionSecret({ JWT_SECRET: 'short' }), null)
  assert.equal(configuredAdminSessionSecret({ JWT_SECRET: adminSecret }), adminSecret)
  assert.equal(isAllowedAdminEmail('NITHESHDEVA97@gmail.com', accessConfig.allowedEmails), true)
  assert.equal(isAllowedAdminEmail('NILACOLLECTION66@gmail.com', accessConfig.allowedEmails), true)
  assert.equal(isAllowedAdminEmail('nitheshdeva97+other@gmail.com', accessConfig.allowedEmails), false)
})

test('admin path classifier protects canonical and encoded aliases and rejects ambiguous paths', () => {
  for (const pathname of ['/admin', '/admin/', '/admin/orders', '/api/admin', '/api/admin/orders']) {
    assert.deepEqual(classifyAdminPath(pathname), { protected: true, canonical: true })
  }
  for (const pathname of [
    '/%61dmin',
    '/api/%61dmin/products',
    '/api/admin%2Forders',
    '/api/admin//orders',
    '/api/%25252561dmin/orders',
  ]) {
    assert.deepEqual(classifyAdminPath(pathname), { protected: true, canonical: false })
  }
  assert.deepEqual(classifyAdminPath('/api/products'), { protected: false, canonical: false })
  assert.deepEqual(classifyAdminPath('/products/cotton-saree'), { protected: false, canonical: false })
})

test('Access JWT verifies signature, issuer, audience, timestamps, and authorized signed email', async () => {
  const token = await accessToken(accessKeys)
  assert.deepEqual(await verifyCloudflareAccessJwt(token, accessConfig, { now, fetcher: fetchKeys([accessKeys.jwk]) }), {
    subject: 'access-subject-123',
    email: 'nitheshdeva97@gmail.com',
  })
  const rotatedKey = await generateSigningKey()
  const rotatedJwk = { ...rotatedKey.jwk, kid: 'access-rotated-key' }
  const rotatedToken = await accessToken(rotatedKey, {}, { kid: 'access-rotated-key' })
  assert.deepEqual(await verifyCloudflareAccessJwt(rotatedToken, accessConfig, {
    now,
    fetcher: fetchKeys([accessKeys.jwk, rotatedJwk]),
  }), {
    subject: 'access-subject-123',
    email: 'nitheshdeva97@gmail.com',
  })

  const wrongAudience = await accessToken(accessKeys, { aud: 'another-application' })
  assert.equal(await verifyCloudflareAccessJwt(wrongAudience, accessConfig, { now, fetcher: fetchKeys([accessKeys.jwk]) }), null)
  const wrongIssuer = await accessToken(accessKeys, { iss: 'https://attacker.cloudflareaccess.com' })
  assert.equal(await verifyCloudflareAccessJwt(wrongIssuer, accessConfig, { now, fetcher: fetchKeys([accessKeys.jwk]) }), null)
  const expired = await accessToken(accessKeys, { iat: now - 600, nbf: now - 600, exp: now - 10 })
  assert.equal(await verifyCloudflareAccessJwt(expired, accessConfig, { now, fetcher: fetchKeys([accessKeys.jwk]) }), null)
  const notYetValid = await accessToken(accessKeys, { nbf: now + 10 })
  assert.equal(await verifyCloudflareAccessJwt(notYetValid, accessConfig, { now, fetcher: fetchKeys([accessKeys.jwk]) }), null)
  const futureIssued = await accessToken(accessKeys, { iat: now + 10, nbf: now })
  assert.equal(await verifyCloudflareAccessJwt(futureIssued, accessConfig, { now, fetcher: fetchKeys([accessKeys.jwk]) }), null)
  const unauthorizedEmail = await accessToken(accessKeys, { email: 'other@example.com' })
  assert.equal(await verifyCloudflareAccessJwt(unauthorizedEmail, accessConfig, { now, fetcher: fetchKeys([accessKeys.jwk]) }), null)

  const wrongKey = await generateSigningKey()
  const badSignature = await accessToken(wrongKey)
  assert.equal(await verifyCloudflareAccessJwt(badSignature, accessConfig, { now, fetcher: fetchKeys([accessKeys.jwk]) }), null)
  assert.equal(await verifyCloudflareAccessJwt('not-a-jwt', accessConfig, { now, fetcher: fetchKeys([accessKeys.jwk]) }), null)
})

test('unavailable Access signing keys fail closed as an availability error', async () => {
  const token = await accessToken(accessKeys)
  await assert.rejects(
    verifyCloudflareAccessJwt(token, accessConfig, {
      now,
      fetcher: async () => new Response('unavailable', { status: 503 }),
    }),
    CloudflareAccessKeysUnavailable,
  )
})

test('Access middleware protects admin page, admin API, and login while leaving public routes public', async () => {
  const middleware = createCloudflareAccessMiddleware((token, config) =>
    verifyCloudflareAccessJwt(token, config, { now, fetcher: fetchKeys([accessKeys.jwk]) }),
  )
  const app = new Hono()
  app.use('*', middleware)
  const requireAppSession = async (c, next) => {
    if (['/api/admin/login', '/api/admin/logout'].includes(c.req.path)) return next()
    if (c.req.header('x-test-admin-session') !== 'valid') return c.json({ error: 'Unauthorized' }, 401)
    return next()
  }
  app.use('/api/admin', requireAppSession)
  app.use('/api/admin/*', requireAppSession)
  app.get('/admin', c => c.text('admin page'))
  app.get('/admin/orders', c => c.text('admin orders'))
  app.get('/api/admin', c => c.text('admin API root'))
  app.get('/api/admin/login', c => c.text('existing login'))
  app.get('/api/admin/orders', c => c.text('private orders'))
  app.get('/api/products', c => c.text('public products'))

  const request = (path, env = accessEnvironment, headers = {}) =>
    app.request(`https://nilacollectionz.in${path}`, { headers }, env)
  assert.equal((await request('/api/products', {})).status, 200)
  assert.equal((await request('/admin')).status, 403)
  assert.equal((await request('/admin/')).status, 403)
  assert.equal((await request('/admin/orders')).status, 403)
  assert.equal((await request('/api/admin')).status, 403)
  assert.equal((await request('/api/admin/orders')).status, 403)
  assert.equal((await request('/api/admin/orders/')).status, 403)

  const token = await accessToken(accessKeys)
  const accessHeaders = { 'Cf-Access-Jwt-Assertion': token }
  assert.equal((await request('/api/admin/login', accessEnvironment, accessHeaders)).status, 200)
  assert.equal((await request('/api/admin/orders', accessEnvironment, accessHeaders)).status, 401)
  assert.equal((await request('/api/admin/orders', accessEnvironment, {
    ...accessHeaders,
    'x-test-admin-session': 'valid',
  })).status, 200)
  assert.equal((await app.request('https://worker.example.workers.dev/api/admin/orders', {
    headers: accessHeaders,
  }, accessEnvironment)).status, 403)
  assert.equal((await app.request('https://nilacollectionz.in/api/admin%2Forders', {
    headers: accessHeaders,
  }, accessEnvironment)).status, 403)
})

test('local Access bypass requires a loopback origin and a server-side development binding', async () => {
  const app = new Hono()
  app.use('*', createCloudflareAccessMiddleware())
  app.get('/admin', c => c.text('admin page'))
  app.get('/api/admin/orders', c => c.text('admin orders'))
  assert.equal((await app.request('http://127.0.0.1/admin', {}, {
    CF_ACCESS_LOCAL_DEV_BYPASS: 'true',
  })).status, 200)
  assert.equal((await app.request('http://127.0.0.1/admin', {
    headers: { 'CF_ACCESS_LOCAL_DEV_BYPASS': 'true' },
  }, {})).status, 503)
  assert.equal((await app.request('https://nilacollectionz.in/admin', {}, {
    CF_ACCESS_LOCAL_DEV_BYPASS: 'true',
  })).status, 503)
})

test('application admin JWT remains independent and revocable session checks remain compatible', async () => {
  const issuedAt = Math.floor(Date.now() / 1000)
  const claims = {
    iss: ADMIN_SESSION_ISSUER,
    aud: ADMIN_SESSION_AUDIENCE,
    sub: 'admin-user-id',
    role: 'Administrator',
    jti: 'admin-session-id-123456',
    iat: issuedAt,
    nbf: issuedAt,
    exp: issuedAt + ADMIN_SESSION_LIFETIME_SECONDS,
  }
  const token = await createAdminSessionJwt(adminSecret, claims)
  assert.deepEqual(await verifyAdminSessionJwt(adminSecret, token, issuedAt), claims)
  assert.equal(await verifyAdminSessionJwt(`${adminSecret}x`, token, issuedAt), null)
  assert.equal(await verifyAdminSessionJwt(adminSecret, token, issuedAt + ADMIN_SESSION_LIFETIME_SECONDS), null)
  assert.equal(isCanonicalAdminOrigin('https://nila-collectionz.nilacollection66.workers.dev'), false)
  assert.equal(isCanonicalAdminOrigin('https://www.nilacollectionz.in'), false)
})
