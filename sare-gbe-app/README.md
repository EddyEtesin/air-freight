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
| `PAYSTACK_SECRET_KEY` | Server-only Paystack secret key |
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

Migration 004 configures private receipt and proof-of-delivery buckets, payment reservation and confirmation functions, bank-transfer rejection, and shipment milestone updates.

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

Subscribe to the `charge.success` event. The webhook verifies the HMAC signature and confirms a payment only when the payment reference, amount, currency, method and recorded payment time are acceptable.

Use Paystack test credentials and test transactions before switching to live credentials.

## Payments and shipment handling

- Paystack payment references are reserved against the customer's own accepted RFQ.
- Bank-transfer receipts are stored in the private `receipts` bucket.
- Only finance/admin staff can review bank-transfer requests.
- A shipment AWB is created by the database confirmation function.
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

The unit tests cover the chargeable-weight calculation. The application still needs an environment-backed integration test for Supabase Auth, Storage, database RPCs and Paystack webhooks.

## Pricing policy

The current quotation action calculates VAT at 7.5%. Confirm the applicable tax treatment and the business's pricing policy with the finance/accounting team before using the platform for live quotations.

## Security reminders

- Never commit `.env.local`, API keys, service-role keys or database credentials.
- Keep Supabase secret keys and Paystack secret keys on the server.
- Keep private Storage buckets private.
- Apply database migrations before deploying code that depends on their functions or buckets.
- Test payment success, failed initialisation, duplicate webhooks, expired quotes, rejected transfers and role restrictions in a non-production environment.
