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
- `npx wrangler secret put RAZORPAY_KEY_ID`
- `npx wrangler secret put RAZORPAY_KEY_SECRET`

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

Use Razorpay test credentials during development. Configure the webhook signing secret as `RAZORPAY_KEY_SECRET`. Never expose the secret key in frontend code.

## Admin

Administrator accounts are created only by a server operator. For local development, the one-time `npm run admin:create` command securely provisions an account while the local Worker is running. Public registration is intentionally unavailable, and no default username or password is created.

## Validation

Run `npm run build` and `npm run lint` before deployment.
