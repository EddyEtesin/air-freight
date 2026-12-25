# Sáré-gbé

Sáré-gbé is a Nigerian air-freight booking and internal operations workspace built with Next.js, TypeScript, Tailwind CSS and Supabase.

## Local development

1. Enter the application directory:

   `cd sare-gbe-app`

2. Install dependencies:

   `npm ci`

3. Copy the environment template:

   `cp .env.example .env.local`

4. Add your Supabase and Paystack project credentials to `.env.local`.

5. Start the development server:

   `npm run dev`

Open [http://localhost:3000](http://localhost:3000).

## Environment variables

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `SUPABASE_SECRET_KEY` | Server-only Supabase secret key. Never expose this to the browser. |
| `PAYSTACK_PUBLIC_KEY` | Paystack public key |
| `PAYSTACK_SECRET_KEY` | Server-only Paystack secret key |
| `APP_URL` | Public application origin used by payment and email callbacks |
| `NEXT_PUBLIC_APP_URL` | Public application origin for client-side integrations |

## Supabase migrations

Apply the migrations in order from the Supabase SQL editor or the Supabase CLI:

1. `001_initial_schema.sql`
2. `002_send_quote.sql`
3. `003_bank_transfer.sql`
4. `004_staff_workspace.sql`
5. `005_staff_workflow_functions.sql`
6. `006_staff_hardening.sql`

**Important database change:** migration 004 upgrades the existing `public.shipments` table from an RFQ-keyed row to a shipment record with its own UUID primary key. The original `rfq_id` remains nullable and unique so existing customer RFQs continue to resolve to one AWB. Back up any live database before applying this migration to an existing production project.

Migration 005 seeds the initial Nigerian pricing zones and airport hubs for LOS, ABV, PHC, KAN, ENU, QUO, QOW and KAD. It does not seed carrier rates or commercial prices. Add your approved carriers, rate cards, weight brackets and surcharges in the staff Tariff Manager before calculating production quotes.

The migrations create the private `payment-receipts` Storage bucket, enable shipment and bank-transfer Realtime publication, install database audit triggers and add the staff RPC workflows. Migration 006 enables invoker-security on dashboard views, adds adjustment-invoice transfer reconciliation and keeps staff email addresses in profiles for the administrator roster.

## Staff roles

The existing `profiles.role` values remain the source of staff authorization:

- `pricing_desk`: overview, legacy requests and tariff management
- `ops_agent`: overview, cargo verification and dispatch
- `finance`: overview, transfer reconciliation and adjustment settlement
- `admin`: all staff modules, staff invitations, role management and audit logs

The `shipper` role remains for customer accounts. Staff accounts are created through the administrator-only Staff Access page using Supabase Auth invitations. The staff login does not offer public sign-up. While this remains a staff-only portal, disable **Allow new users to sign up** under Supabase Authentication settings. Supabase administrator invitations continue to work. Revisit that setting when the customer-facing registration flow is introduced. Do not expose service-role credentials in client code.

## Validation

`npm run lint`

`npm run typecheck`

`npm run build`

A GitHub Actions workflow runs all three checks on pushes to `main` and the staff workspace branch, and on pull requests targeting `main`.
