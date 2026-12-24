# Sáré-gbé Express

Sáré-gbé Express is an air-freight request, quotation, payment and shipment-management application. The active application is in `sare-gbe-app/`. The separate `sare-gbe/` directory is an earlier Vite prototype.

## Stack

- Next.js App Router, React and TypeScript
- Tailwind CSS
- Supabase Auth, PostgreSQL and private Storage
- Paystack for online payments

## Local development

Use Node.js 22 LTS.

```bash
cd sare-gbe-app
npm ci
cp .env.example .env.local
npm run dev
```

Fill in the Supabase URL and keys in `.env.local`. Do not commit `.env.local`, any `.env.*` file containing credentials, or production data.

## Environment variables

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `SUPABASE_SECRET_KEY` | Server-only Supabase secret/service key |
| `APP_URL` | Canonical site origin used in authentication and payment callbacks |
| `PAYSTACK_SECRET_KEY` | Server-only Paystack API secret key |
| `PAYSTACK_WEBHOOK_SECRET` | Optional Paystack webhook signing secret (`whsec_...`), required once Paystack sends `Paystack-Signature` |
| `BANK_TRANSFER_BANK_NAME` | Optional bank transfer destination |
| `BANK_TRANSFER_ACCOUNT_NAME` | Optional beneficiary account name |
| `BANK_TRANSFER_ACCOUNT_NUMBER` | Optional beneficiary account number |

The three bank-transfer values must all be configured before customers see the bank-transfer option. Use real business account details only in the deployment environment, not in Git.

## Supabase setup

Apply the SQL migrations in order from the project root:

1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_send_quote.sql`
3. `supabase/migrations/003_bank_transfer.sql`
4. `supabase/migrations/004_workflow_hardening.sql`
5. `supabase/migrations/005_payment_confirmation_ambiguity_fix.sql`

Migration 004 configures private receipt and proof-of-delivery buckets, payment reservation and confirmation functions, bank-transfer rejection, and shipment milestone updates. Migration 005 replaces the payment confirmation function with a corrected version that avoids a PL/pgSQL column/variable name collision and preserves idempotent AWB generation. Existing projects that already applied migration 004 should apply migration 005 next.

Configure Supabase Auth URL settings:

- Site URL: the deployed application origin.
- Redirect URL: `http://localhost:3000/auth/callback` for local development.
- Add the exact production callback URL, for example `https://your-domain.example/auth/callback`.

The production origin in `APP_URL` must match the deployed site. Review the Supabase email templates and password-recovery flow before opening registration to customers.

### Staff roles

New profiles are created with the `shipper` role. Staff roles are `pricing_desk`, `ops_agent`, `finance` and `admin`.

Assign staff roles only through a trusted administrative process in Supabase. Never expose the Supabase secret key or allow a customer-facing form to set a role.

## Paystack setup

Configure the Paystack webhook URL as:

`https://your-domain.example/api/webhooks/paystack`

Subscribe to both `charge.success` and `charge.failed`. The successful-charge handler verifies the reference, amount, NGN currency and payment timestamp before confirming the database payment and issuing an AWB. A signed failed-charge event releases only a still-pending Paystack attempt so the customer can retry. Duplicate success notifications are safe because database confirmation is idempotent.

### Webhook signature setup

Paystack's current recommended signature is `Paystack-Signature`, signed with a separate webhook signing secret beginning `whsec_`. Generate a test-mode signing secret in Paystack Dashboard > Developers > API configuration > Webhook signing secrets, then set it as `PAYSTACK_WEBHOOK_SECRET` in `.env.local`.

The handler verifies the timestamped signature against the raw request body, checks the five-minute timestamp window, and supports multiple `v1` signatures during secret rotation. It accepts the deprecated `X-Paystack-Signature` with `PAYSTACK_SECRET_KEY` only while the newer header is absent. Once your endpoint receives `Paystack-Signature`, do not remove `PAYSTACK_WEBHOOK_SECRET`. Keep the API secret key for Paystack API calls such as transaction initialisation.

Test and live modes have separate webhook signing secrets. Use test credentials and test webhooks before switching to live credentials. Do not paste signing secrets or API keys into chat, source code, screenshots, or Git.

For local development, use a temporary HTTPS tunnel such as ngrok and set the Paystack webhook endpoint to the tunnel URL plus `/api/webhooks/paystack`. Keep both the Next.js server and tunnel running during tests.

## Payments and shipment handling

- Paystack payment references are reserved against the customer's own accepted RFQ.
- The database reuses an existing pending reference to prevent duplicate payment attempts.
- The dashboard hides payment actions while a Paystack attempt is pending and refreshes the status while waiting for the webhook.
- The direct payment page also blocks a second checkout while an attempt is pending.
- Failed-charge webhooks release only pending Paystack attempts, allowing a retry.
- A shipment is marked paid and booked, and an AWB is generated, only after verified payment confirmation.
- Bank-transfer receipts are stored in the private `receipts` bucket.
- Only finance/admin staff can review bank-transfer requests.
- Only ops/admin staff can move shipments through the dispatch milestones.
- Proof of delivery is stored in the private `proof-of-delivery` bucket and is required before marking a shipment delivered.

Bank-transfer account details are not embedded in source code. Configure them as environment variables before enabling that payment method.

## Checks

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Tests cover chargeable-weight calculation and Paystack webhook signature verification. The application still needs environment-backed integration tests for Supabase Auth, Storage, database RPCs and Paystack webhook delivery.

## Pricing policy

The current quotation action calculates VAT at 7.5%. Confirm the applicable tax treatment and the business's pricing policy with the finance/accounting team before using the platform for live quotations.

## Security reminders

- Never commit `.env.local`, API keys, webhook signing secrets, service-role keys or database credentials.
- Keep Supabase secret keys and Paystack API/webhook secrets on the server.
- Keep private Storage buckets private.
- Apply database migrations before deploying code that depends on their functions or buckets.
- Test payment success, failed initialisation, duplicate webhooks, expired quotes, failed charge retry, rejected transfers and role restrictions in a non-production environment.
