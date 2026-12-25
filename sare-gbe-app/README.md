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
6. `supabase/migrations/006_customer_request_archiving.sql`
7. `supabase/migrations/007_archive_role_guard.sql`
8. `supabase/migrations/008_air_freight_tariffs.sql`
9. `supabase/migrations/009_cargo_verification_adjustments.sql`
10. `supabase/migrations/010_tariff_admin_improvements.sql`
11. `supabase/migrations/011_editable_airport_hub_assignments.sql`
12. `supabase/migrations/012_workspace_redesign_backend.sql`

Migration 004 configures private receipt and proof-of-delivery buckets, payment reservation and confirmation functions, bank-transfer rejection, and shipment milestone updates. Migration 005 replaces the payment confirmation function with a corrected version that avoids a PL/pgSQL column/variable name collision and preserves idempotent AWB generation. Migration 006 adds customer request archiving, blocks removal while payments are pending or confirmed, hides archived requests from the pricing queue, and adds database-side role and archive checks to quote creation and payment reservation. Migration 007 tightens the archive RPC so only authenticated `shipper` accounts can archive requests. Existing projects that have applied migration 006 should apply migration 007 next. Migration 008 adds carrier-specific volumetric divisors, hub-to-zone assignments, default route rate cards, weight brackets, configurable surcharges and the database function used to save an instant quotation. Migration 009 adds physical cargo verification, balance collection, Paystack and bank-transfer refund tracking, and delays AWB issuance for instant quotations until the verified amount is settled. Migration 010 adds staff-defined weight bracket names, safe pricing-zone deactivation and removal, activation readiness checks, and atomic activation that replaces an existing active default card for the same route. Migration 011 adds editable airport hub assignments, including safe moving and unassigning. Route cards are automatically deactivated when their zone loses its last assigned airport hub. Migration 012 adds the server-side quote calculator, operations KPI views, flight manifests and assignment RPCs, actor-aware tariff permissions, audit row snapshots, and Realtime publication for shipment and payment changes.

Configure Supabase Auth URL settings:

- Site URL: the deployed application origin.
- Redirect URL: `http://localhost:3000/auth/callback` for local development.
- Add the exact production callback URL, for example `https://your-domain.example/auth/callback`.

The production origin in `APP_URL` must match the deployed site. Review the Supabase email templates and password-recovery flow before opening registration to customers.

For local customer-account testing only, the Supabase Email provider's **Confirm email** option may be temporarily disabled in Authentication > Sign In / Providers > Email. With confirmation disabled, new sign-ups receive a session immediately and the application sends them to the customer dashboard. This setting implicitly confirms submitted email addresses without proving mailbox ownership. Re-enable it before public launch. A separate email address (or a supported plus-address alias) is required for a second Auth account; the same exact email cannot be registered twice.


### Staff roles

New profiles are created with the `shipper` role. Staff roles are `pricing_desk`, `ops_agent`, `finance` and `admin`. Each profile has one role. Use separate user accounts for customer activity and staff duties. A user assigned a staff role sees the Operations link and can enter the staff areas permitted by that role, even if that same account also owns a customer request.

The customer workspace is reserved for the `shipper` role. Staff roles (`pricing_desk`, `ops_agent`, `finance`, and `admin`) use the Operations workspace and cannot open customer shipment or quotation routes. Customer accounts cannot open Operations. Staff navigation and operations links are limited to each role. Pricing is limited to `pricing_desk` and `admin`. Dispatch is limited to `ops_agent` and `admin`. Finance is limited to `finance` and `admin`. Administrators can access all staff sections but use a separate shipper account to test the customer experience. The route guard, navigation and sensitive server actions enforce these restrictions. Assign staff roles only through a trusted administrative process in Supabase. Never expose the Supabase secret key or allow a customer-facing form to set a role.


## Customer and staff authentication

The public `/login` page is for customers. It supports Google OAuth, email/password, account creation, and email sign-in links. New public registrations receive the `shipper` role through the database profile trigger. Public customer authentication callbacks reject staff roles.

Google sign-in requires configuration in both Google Cloud and Supabase:

1. Create a Google OAuth client in Google Cloud Console.
2. Add the Supabase project's callback URL, `https://<project-ref>.supabase.co/auth/v1/callback`, to the Google OAuth client's authorised redirect URIs.
3. In Supabase Dashboard, open Authentication > Providers > Google and enable the provider. Enter the Google client ID and client secret.
4. In Supabase Authentication URL Configuration, allow `http://localhost:3000/auth/callback` for local development and the exact production `/auth/callback` URL when deployed.
5. Keep `APP_URL` set to the application origin used by the browser.

The private staff sign-in route is `/staff/sign-in`. It is intentionally not linked from the public website. Staff accounts cannot self-register. An administrator must create or invite each staff user and assign one of the approved staff roles in `public.profiles`. Staff sign-in uses email/password followed by required authenticator-app MFA (TOTP). The first successful staff sign-in sends the employee to `/staff/mfa` to enrol an authenticator. Subsequent staff sign-ins require a current six-digit code.

The application checks Supabase's authenticator assurance level and requires `aal2` for Operations routes and sensitive pricing, finance and dispatch server actions. Staff pages are marked `noindex`, but the URL being unlisted is not considered a security control. Role and MFA checks remain enforced by the application.

Staff account recovery, lost-authenticator recovery and administrator-issued invitations should be managed through a trusted administrator process. Do not enable public staff registration or expose staff role assignment to customer forms.

## Paystack setup

Configure the Paystack webhook URL as:

`https://your-domain.example/api/webhooks/paystack`

Subscribe to `charge.success`, `charge.failed`, `refund.pending`, `refund.processing`, `refund.processed`, `refund.failed` and `refund.needs-attention`. The successful-charge handler verifies the reference, amount, NGN currency and payment timestamp before confirming the database payment. For new instant quotations, this confirms the initial payment and moves the request into airport cargo verification. The AWB is not issued until the verified amount is settled. Legacy manually priced RFQs retain their previous payment behaviour. A signed failed-charge event releases only a still-pending Paystack attempt so the customer can retry. Refund lifecycle events update partial-refund status, and an AWB is issued only after a refund is reported as processed. Duplicate notifications are safe because database confirmation is idempotent.

### Webhook signature setup

Paystack's current recommended signature is `Paystack-Signature`, signed with a separate webhook signing secret beginning `whsec_`. Generate a test-mode signing secret in Paystack Dashboard > Developers > API configuration > Webhook signing secrets, then set it as `PAYSTACK_WEBHOOK_SECRET` in `.env.local`.

The handler verifies the timestamped signature against the raw request body, checks the five-minute timestamp window, and supports multiple `v1` signatures during secret rotation. It accepts the deprecated `X-Paystack-Signature` with `PAYSTACK_SECRET_KEY` only while the newer header is absent. Once your endpoint receives `Paystack-Signature`, do not remove `PAYSTACK_WEBHOOK_SECRET`. Keep the API secret key for Paystack API calls such as transaction initialisation.

Test and live modes have separate webhook signing secrets. Use test credentials and test webhooks before switching to live credentials. Do not paste signing secrets or API keys into chat, source code, screenshots, or Git.

For local development, use a temporary HTTPS tunnel such as ngrok and set the Paystack webhook endpoint to the tunnel URL plus `/api/webhooks/paystack`. Keep both the Next.js server and tunnel running during tests.


## Air-freight tariff setup and instant quotations

After applying migrations 008, 009 and 010, sign in to the staff workspace with a `pricing_desk` or `admin` account and open **Tariff manager**. Configure the pricing zones, assign airport hubs to zones, add the air carrier with its volumetric divisor and weight-rounding rules, create a rate card for each origin/destination zone pair, add non-overlapping named weight brackets (for example Mini, Standard, Medium or Bulk Cargo), and add required documentation and airport-handling charges. Add any optional pickup, delivery, insurance or special-cargo surcharges that apply. The activation checklist shows each requirement. Activating a new default card automatically retires the previous default for the same route. Customers receive an instant quote only when an active default rate card covers the route and their chargeable weight.

The quote calculator uses the greater of actual and volumetric weight, applies the selected carrier's divisor (5,000 or 6,000), minimum billable weight and rounding increment, then prices the shipment using the matching weight bracket. The quote and pricing snapshot are saved with the request. No tariff values are seeded, so the system will not invent prices for routes that have not been configured.

Customers must acknowledge the weight and dimension verification policy before requesting a quote. The acceptance timestamp and policy version are recorded with the RFQ. Migration 009 adds the airport intake workflow. Migration 010 lets staff name and rename weight brackets, displays the reasons a rate card is not yet ready, and supports zone deactivation or deletion when no historical customer quotes depend on it. Ops staff record the verified dimensions and weight, and the system recalculates the final charge using the original quotation's saved tariff snapshot. A positive difference is collected as a separate payment. A lower final charge triggers a partial Paystack refund or a Finance-managed bank-transfer refund. For instant quotations, the AWB is created only after the final amount is settled. Paystack refund webhooks update the refund status. Do not use live payments until migrations 008, 009 and 010 have been applied and the complete success, balance and refund paths have been tested in the configured Paystack environment.

## Customer request archiving

Customers can remove eligible unbooked requests from their active list. This is a soft archive, not a permanent deletion. Related quotes, payment attempts and audit records are retained. Requests with pending or confirmed payments, or an issued shipment/AWB, cannot be archived. Archived requests are excluded from the customer's active list and the staff pricing queue.

## Payments and shipment handling

- Paystack payment references are reserved against the customer's own accepted RFQ.
- The database reuses an existing pending reference to prevent duplicate payment attempts.
- The dashboard hides payment actions while a Paystack attempt is pending and refreshes the status while waiting for the webhook.
- The direct payment page also blocks a second checkout while an attempt is pending.
- Failed-charge webhooks release only pending Paystack attempts, allowing a retry.
- Legacy manually priced requests receive an AWB after verified payment. Instant air-freight quotations first require airport weight and dimension verification, then settlement of any balance or completion of any refund before an AWB is issued.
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

Tests cover air-freight chargeable-weight calculation, tariff brackets, surcharges and VAT, Paystack webhook signature verification, Paystack transaction verification responses, and customer/staff workspace access rules. The application still needs environment-backed integration tests for Supabase Auth, Storage, database RPCs and Paystack webhook delivery.

## Pricing policy

The current quotation action calculates VAT at 7.5%. Confirm the applicable tax treatment and the business's pricing policy with the finance/accounting team before using the platform for live quotations.

## Security reminders

- Never commit `.env.local`, API keys, webhook signing secrets, service-role keys or database credentials.
- Keep Supabase secret keys and Paystack API/webhook secrets on the server.
- Keep private Storage buckets private.
- Apply database migrations before deploying code that depends on their functions or buckets.
- Test payment success, failed initialisation, duplicate webhooks, expired quotes, failed charge retry, rejected transfers and role restrictions in a non-production environment.
