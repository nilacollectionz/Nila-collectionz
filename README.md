# Nila Collectionz

Premium cotton saree e-commerce application built with React, Vite, TypeScript, Cloudflare Workers, Hono, SQLite Durable Object, Cloudflare R2 and Razorpay.

## Local setup

1. Install Node.js 22 or later.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and replace placeholders.
4. Create an R2 bucket named `nila-collectionz-product-images`.
5. Configure a public R2 custom domain and set `R2_PUBLIC_URL`.
6. Run `npm run dev` for the frontend and Worker together. The dev runner creates missing local admin signing and setup secrets in the git-ignored `.dev.vars` file.
7. In a second terminal, run `npm run admin:create` to create the first local administrator. Enter a username and a strong password when prompted; password input is hidden. This one-time setup does not create or change an account if an administrator already exists.

## Cloudflare secrets

Run:

- `npx wrangler secret put JWT_SECRET`
- `npx wrangler secret put ADMIN_COOKIE_SECRET`
- `npx wrangler secret put ADMIN_USERNAME`
- `npx wrangler secret put ADMIN_PASSWORD`
- `npx wrangler secret put RAZORPAY_KEY_SECRET`
- `npx wrangler secret put RAZORPAY_WEBHOOK_SECRET`

`JWT_SECRET` signs administrator session cookies; `ADMIN_COOKIE_SECRET` is an optional dedicated signing secret. `ADMIN_USERNAME` and `ADMIN_PASSWORD` are used only to create the first administrator when the production Durable Object has no administrator records. The Worker hashes the password with bcrypt before storing it. Existing Durable Object administrator accounts are authoritative and are never overwritten by these environment secrets; changing the secrets does not reset an existing account.

Set `RAZORPAY_KEY_ID` and `R2_PUBLIC_URL` as non-sensitive Worker variables in the Cloudflare dashboard. Use the Razorpay Test Mode Key ID with its matching Test Mode `RAZORPAY_KEY_SECRET` while validating checkout. The Wrangler configuration preserves dashboard-managed variables during deployments.

## SQLite Durable Object

The Worker stores products, orders, settings, contact messages and administrator data in a Cloudflare SQLite Durable Object. No external database or connection string is required.

## Deployment

1. Create the R2 bucket and custom domain.
3. Add secrets with Wrangler.
4. Update the production domain in `public/robots.txt` and `public/sitemap.xml`.
5. Run `npm run build`.
6. Run `npx wrangler deploy`.
7. Configure a Cloudflare custom domain/DNS record for the Worker.
8. Configure the Razorpay webhook URL as `/api/payments/webhook`.

## Razorpay

Use Razorpay Test Mode credentials during development and checkout verification. `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` must come from the same Razorpay account and mode; the Key ID is returned to the browser checkout, while the Key Secret remains server-side. Configure the separate webhook signing secret as `RAZORPAY_WEBHOOK_SECRET`. Never expose or commit the Key Secret or webhook secret.

## Admin

Administrator accounts are created only by a server operator. For local development, the one-time `npm run admin:create` command securely provisions an account while the local Worker is running. In production, the configured `ADMIN_USERNAME` and `ADMIN_PASSWORD` bootstrap the first account only when the Durable Object has no administrator records. Public registration is intentionally unavailable, and no default username or password is created. Each successful login receives a separate session, so signing in from another computer does not invalidate existing sessions.

## Website policies

The four public policy routes are permanent static pages sourced from `src/policy-content.ts`; they do not depend on administrator publishing or database records. Checkout requires customer acceptance of all four static policy versions, and the Worker records the accepted policy references and server-side timestamp on each order. Increment `POLICY_VERSION` and update `POLICY_EFFECTIVE_DATE` when changing the published policy text.

## Validation

Run `npm run build` and `npm run lint` before deployment.
