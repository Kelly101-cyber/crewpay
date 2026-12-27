# CrewPay — Stellar Hacks: Full Orbit submission draft

> Draft for the submission form. Replace every `[TODO: …]` placeholder
> before submitting. Target: submit **28 December 2026**, ahead of the
> 29 December 2026, 21:00 Lagos deadline.

## Project name

CrewPay

## One-liner

Invoice links that auto-split a Stellar stablecoin payment between
collaborators — the client pays once, everyone gets their share
automatically.

## Problem

Freelancers and small teams constantly split client payments: a developer,
a designer, and a writer finish a job together, but the client pays one
person, and the others have to trust that person to forward their shares.
That means delays, awkward reminders, arguments about amounts, and no
shared proof of who was paid what. Existing invoicing tools record the
split; they don't enforce it.

## Solution

CrewPay turns the split into the payment itself. The team lead creates an
invoice link with the total amount and each collaborator's percentage. The
client opens the link, sees exactly who gets what, and pays once in USDC.
A Soroban smart contract then transfers every recipient their share
directly from the payer in a single atomic transaction — either everyone
is paid, or no one is — and produces a public, verifiable receipt.

## How it works

1. **Create** — Connect your wallet on testnet (Freighter extension, or
   Varial on mobile Chrome), enter the title,
   total amount, and 1–10 recipients with percentage shares totalling
   100%. Creating the invoice registers it in the CrewPay contract
   (`create_invoice`) and produces a shareable payment link containing the
   on-chain invoice id.
2. **Share** — Send the link to the client. The split is transparent
   before payment and locked in the contract afterwards.
3. **Pay** — The client connects their wallet and pays once
   (`pay_invoice`). The contract sends each recipient their share of
   testnet USDC in the same transaction. Shares are floored integer
   divisions with rounding dust going to the last recipient, so payouts
   always sum to exactly the invoice total — and the web UI preview uses
   the identical rule, so what you see is what settles.
4. **Verify** — The app shows the transaction hash with a Stellar Expert
   link. Anyone can check the contract and the payment on-chain.

The app also has a clearly labelled **demo mode** (demo recipient IDs,
simulated payment, `DEMO-…` receipt) so judges can explore the full flow
in seconds without a wallet — demo state is never presented as on-chain.

## Tech stack

- **Smart contract:** Rust + Soroban SDK 30 (`contracts/crewpay`),
  `create_invoice` / `pay_invoice` / `get_invoice` / `invoice_count`,
  with unit tests covering split payouts, double-payment rejection,
  invalid splits, and rounding dust.
- **Asset:** Circle USDC on Stellar testnet, transferred through its
  Stellar Asset Contract (SEP-41). Issuer:
  `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`.
- **Frontend:** Vanilla HTML/CSS/JS, no build step. Stellar SDK and
  Freighter API load lazily from pinned CDN builds, so demo mode works
  even if the CDN is unreachable.
- **Wallet:** Single adaptive connect button on Stellar testnet —
  **Connect Freighter** where the extension is present, **Connect wallet**
  (Varial over WalletConnect) in normal mobile Chrome — with an explicit
  network check before signing.
- **Tests:** Node unit tests for the split/amount logic (integer units,
  7 decimals — no floating-point money), Rust unit tests for the contract.

## Links

- **Public repo:** https://github.com/Kelly101-cyber/crewpay
- **Contract (Stellar testnet):**
  `CDV33GDJ7U6PIQ536PY7JUNHKAZEIG76VJBOQKBUYCPYW45H2OPJYKOS`
- **Contract explorer:**
  https://lab.stellar.org/r/testnet/contract/CDV33GDJ7U6PIQ536PY7JUNHKAZEIG76VJBOQKBUYCPYW45H2OPJYKOS
- **Demo video:** [TODO: paste demo video link after recording — see DEMO.md]
- **Live demo:** https://getcrewpay.vercel.app/ (demo mode works immediately; Freighter extension or Varial on mobile for the real testnet flow)
- **Proven testnet payment (15 December 2026):** 1 USDC invoice split
  70/20/10, created and paid through the live site; recipients received
  0.7 / 0.2 / 0.1 USDC.
  - Create: https://stellar.expert/explorer/testnet/tx/38754ad4dbb72f0eb5ea639b30ded93e1a68dd983616010a442fc3739d8496d8
  - Pay: https://stellar.expert/explorer/testnet/tx/3fcc522ba1a232d24ff1cabcac41541bd4de1a5c23ebf28391fbcf7265cac8ff

## Run it yourself (judges)

```bash
git clone https://github.com/Kelly101-cyber/crewpay
cd crewpay
npm start        # http://localhost:4173 — demo mode works immediately
npm test         # split-logic unit tests
cargo test       # contract unit tests (Rust 1.84+)
```

For the real testnet flow, follow `FREIGHTER-SETUP.md` in the repo
(install wallet → Test Net → Friendbot XLM → USDC trustline → Circle
faucet → create and pay an invoice).

## What's mocked or unfinished (honest status)

- **Demo mode is simulated.** Invoices with `demo-…` recipient IDs never
  touch the chain; the UI and receipts say DEMO.
- **Wallet flow proven end-to-end** on 15 December 2026 (see the create
  and pay transaction links above), signing via the Freighter extension.
  Mobile Chrome offers Varial pairing over WalletConnect; that path is
  implemented but not yet proven end-to-end on a real phone.
- **Testnet only.** Not audited; must not be used with real funds.
- No user accounts, email notifications, recurring invoices, fiat
  on/off-ramp, or invoice editing/cancellation after creation.
- Payer and recipients each need a USDC trustline; the app checks this
  before paying and explains what's missing, but doesn't create
  trustlines for recipients.
- Invoice data in the share link is readable by anyone with the link
  (amounts and addresses) — fine for a payment link, not private billing.

## Why Stellar

Stellar is built for payments: fast, cheap settlement, a native USDC
asset with a smart-contract interface (SAC/SEP-41), and Soroban contracts
that can move that asset atomically. CrewPay's whole value — one payment,
many recipients, public receipt, near-zero fees — is exactly the shape of
transaction Stellar does best, and it works for collaborators anywhere in
the world without bank accounts in the same country.

## Roadmap

1. Prove the mobile Varial pairing flow end-to-end on real phones and polish it.
2. Recipient onboarding help: one-click trustline setup and
   "you've been added to an invoice" claim links.
3. Invoice management: cancel/refund before payment, due dates,
   payment notifications.
4. More assets (EURC, XLM) and mainnet readiness: security review,
   contract audit, and fee sponsorship so clients don't need XLM.
5. Team workspaces: saved crews with default splits, recurring retainers,
   and exportable payment history for taxes/accounting.
