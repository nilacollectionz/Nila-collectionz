# Nila Collectionz

Premium cotton saree e-commerce application built with React, Vite, TypeScript, Cloudflare Workers, Hono, SQLite Durable Object, Cloudflare R2 and Razorpay.

## Local setup

1. Install Node.js 22 or later.
2. Run `npm install`.
3. Copy `.dev.vars.example` to `.dev.vars` and configure the local administrator credentials. The example enables a loopback-only Access bypass for local Worker testing; the dev runner creates a missing local `JWT_SECRET`.
4. Create an R2 bucket named `nila-collectionz-product-images`.
5. Configure a public R2 custom domain and set `R2_PUBLIC_URL`.
6. Run `npm run dev` for the frontend and Worker together, then access the local admin at `http://127.0.0.1:8787/admin`.

## Cloudflare authentication configuration

Configure these values in the Cloudflare dashboard for the `nila-collectionz` Worker:

- `CF_ACCESS_TEAM_DOMAIN`: `https://square-boat-bcc7.cloudflareaccess.com`
- `CF_ACCESS_AUD`: the Access application's Audience (AUD) tag; obtain it from the Access application and do not hardcode it in source or Wrangler config.
- `ADMIN_ALLOWED_EMAILS`: `nitheshdeva97@gmail.com,nilacollection66@gmail.com`
- `JWT_SECRET`: a randomly generated value with at least 32 bytes.
- `ADMIN_USERNAME` and `ADMIN_PASSWORD`: existing application administrator credentials.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`: existing payment configuration.

Create or retain a Cloudflare Access self-hosted application for `nilacollectionz.in` protecting `/admin*` and `/api/admin*`, including nested routes and trailing slashes. Configure its Google identity provider and an allow policy limited to the two addresses above. The Access session can remain 24 hours; application administrator sessions remain separate and expire after eight hours. Keep `CF_ACCESS_AUD`, `JWT_SECRET`, administrator credentials, and payment secrets out of frontend code, GitHub, and logs.

The Wrangler config keeps `keep_vars` enabled and does not declare dashboard-managed Access variables, so deployment will not replace the configured AUD or team-domain values. Set local values in `.dev.vars`; `CF_ACCESS_LOCAL_DEV_BYPASS=true` is only honored for loopback HTTP origins and is never read from request headers or query parameters. Do not configure this bypass in production.

Set `RAZORPAY_KEY_ID` and `R2_PUBLIC_URL` as Worker variables in the Cloudflare dashboard. Use the Razorpay Test Mode Key ID with its matching Test Mode secret while validating checkout.

## SQLite Durable Object

The Worker stores products, orders, settings, contact messages and administrator data in a Cloudflare SQLite Durable Object. No external database or connection string is required.

## Deployment

1. Create the R2 bucket and custom domain.
2. Add secrets with Wrangler.
3. Keep the canonical public domain set to `https://nilacollectionz.in`.
4. Run `npm run build`.
5. Review the build and Worker route changes before running `npx wrangler deploy`.
6. Configure a Cloudflare custom domain/DNS record for the Worker.
7. Configure the Razorpay webhook URL as `/api/payments/webhook`.

## Razorpay

Use Razorpay Test Mode credentials during development and checkout verification. `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` must come from the same Razorpay account and mode; the Key ID is returned to the browser checkout, while the Key Secret remains server-side. Configure the separate webhook signing secret as `RAZORPAY_WEBHOOK_SECRET`. Never expose or commit the Key Secret or webhook secret.

## Admin

Cloudflare Access is the outer authentication layer for `/admin` and `/api/admin`. Before any protected admin route runs, the Worker verifies the `Cf-Access-Jwt-Assertion` signature against the Access team's rotating JWKS, then validates issuer, configured audience, time claims, and the signed email against `ADMIN_ALLOWED_EMAILS`. Missing configuration fails closed; public storefront routes and public APIs do not require Access.

After Access succeeds, the existing username/password page remains available. The Worker issues the separate eight-hour Secure, HttpOnly application session only after valid administrator credentials. Every privileged admin API operation requires both the verified Access JWT and the application session. Normal application logout revokes the app session; **Full security logout** also redirects to Cloudflare Access's logout endpoint to revoke the Access session.

Local development uses the explicit `CF_ACCESS_LOCAL_DEV_BYPASS=true` setting from `.dev.vars.example`; it only applies to `localhost`, `127.0.0.1`, or `[::1]` over HTTP. It cannot be activated by a request header, query parameter, or on a production hostname. The application no longer initiates Google OAuth; Google authentication is handled by the Cloudflare Access policy.

## Website policies

The four public policy routes are permanent static pages sourced from `src/policy-content.ts`; they do not depend on administrator publishing or database records. Checkout requires customer acceptance of all four static policy versions, and the Worker records the accepted policy references and server-side timestamp on each order. Increment `POLICY_VERSION` and update `POLICY_EFFECTIVE_DATE` when changing the published policy text.

## Public SEO

The Worker renders initial page metadata and crawlable public content for the homepage, collections, published product pages, About, Contact, and policy routes. Product metadata and Product/Offer/Breadcrumb structured data use published product fields and current price/availability. Unknown or unpublished product slugs return HTTP 404. Search/filter variants, transaction pages, and non-canonical hosts are marked `noindex`; administrator auth and API behavior are unchanged.

`https://nilacollectionz.in/robots.txt` and `/sitemap.xml` are Worker-generated. The sitemap includes published products and only categories with published products. `/google-merchant-feed.xml` is an optional live RSS feed; it does not invent GTINs, MPNs, ratings, or item condition. Check Merchant Center diagnostics for products missing required data. Public images continue to use existing R2 URLs; no original images are replaced.

For Google Search Console, verify `nilacollectionz.in` with a DNS TXT record in Cloudflare DNS (use the value issued by Search Console; do not commit it), then submit `https://nilacollectionz.in/sitemap.xml`. Use URL Inspection on the homepage, collections, and representative products. Monitor indexing reports, Core Web Vitals, and search performance. Domain verification and indexing must be completed in Google's dashboard.

For Merchant Center, claim and verify the site, configure the actual India shipping and return information in Merchant Center, and add `https://nilacollectionz.in/google-merchant-feed.xml` as a scheduled feed. Resolve feed and policy diagnostics there; no campaign is created by the site. GA4 is not activated: a measurement ID and an appropriate consent mechanism have not been provided.

## Validation

Run `npm run build` and `npm run lint` before deployment.
