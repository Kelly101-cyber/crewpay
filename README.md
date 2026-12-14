# CrewPay

**One client payment. Your whole crew gets paid.**

CrewPay is an invoice link that auto-splits a Stellar stablecoin payment
between collaborators. A freelancer creates an invoice, sets the split
(e.g. 70% developer / 20% designer / 10% writer), and sends one link to the
client. The client pays once, and a Soroban smart contract sends everyone
their share in a single atomic transaction — with a public receipt. Nobody
has to trust one person to forward everyone else's money.

Built for **Stellar Hacks: Full Orbit** (submissions close 29 December 2026).

**Live demo:** https://kelly101-cyber.github.io/crewpay/

## How it works

1. **Create** an invoice: title, total amount, and 1–10 recipients with
   percentage shares that total 100%.
2. **Share** the payment link with the client. The split is visible before
   they pay — full transparency for everyone.
3. **Pay**: the client pays once. The contract transfers each recipient
   their share directly from the payer. Shares are floored integer
   divisions; rounding dust goes to the last recipient, so payouts always
   sum to exactly the invoice total.

## Status

- ✅ Web app: create invoices, shareable payment links, split preview,
  dashboard with a seeded demo invoice.
- ✅ Freighter wallet wiring (testnet): Connect Freighter button with
  network check; creating an invoice with real Stellar addresses registers
  it on-chain via `create_invoice` and stores the on-chain invoice id in
  the share link; paying calls `pay_invoice`, signed in Freighter, and
  shows the real transaction hash with a Stellar Expert link. Demo
  invoices (`demo-…` addresses) stay simulated and are labelled DEMO.
  ⚠️ Not yet tested end-to-end with a real wallet (see below).
- ✅ Phone-wallet signing (implemented, awaiting a real phone test):
  **Connect phone wallet** pairs with the Varial mobile app over
  WalletConnect v2 (`stellar:testnet`, `stellar_signXDR`), with an
  "Open in Varial" deep link and copy-the-pairing-code fallback for
  same-phone use; sessions persist across visits. Needs a free Reown
  project ID in `src/config.js` (`WALLETCONNECT_PROJECT_ID`) before it
  switches on, and the site hosted publicly (e.g. GitHub Pages) so a
  phone can open it. Desktop judges keep the extension path.
- ✅ Split logic (`src/split.js`) with unit tests, using integer units
  (7 decimals) to avoid floating-point errors. The contract uses the same
  rounding rule, so the UI preview matches on-chain payouts.
- ✅ Soroban contract (`contracts/crewpay`, soroban-sdk 30): `create_invoice`,
  `pay_invoice`, `get_invoice`. All 4 Rust unit tests pass, including
  split payouts, double-payment rejection, and rounding-dust handling.
- ✅ Deployed to **Stellar testnet** on 14 December 2026.
  Contract ID: `CDV33GDJ7U6PIQ536PY7JUNHKAZEIG76VJBOQKBUYCPYW45H2OPJYKOS`
  Verified by invoking `invoice_count`, which returned `0`.
  See [DEPLOYMENT.md](DEPLOYMENT.md) for details and invocation commands.
- ✅ Public repo: <https://github.com/Kelly101-cyber/crewpay>
- ⏳ Next: set the WalletConnect project ID + enable GitHub Pages,
  end-to-end wallet test by a human (extension and/or phone), record
  the demo video, and submit by 28 December 2026.

## Docs

- [FREIGHTER-SETUP.md](FREIGHTER-SETUP.md) — noob-friendly wallet setup:
  install Freighter/Varial, switch to Test Net, Friendbot XLM, USDC
  trustline, Circle faucet, and a first CrewPay test payment.
- [DEMO.md](DEMO.md) — 2-minute demo video script with exact clicks,
  spoken lines, a pre-recording checklist, and an honest demo-mode
  fallback if the wallet or network fails.
- [SUBMISSION.md](SUBMISSION.md) — draft hackathon submission text.
- [DEPLOYMENT.md](DEPLOYMENT.md) — testnet deployment record and
  contract invocation commands.

## Run the web app

No build step. The Stellar SDK and Freighter API load lazily from pinned
CDN builds (jsDelivr `+esm` bundles: `@stellar/stellar-sdk@17.5.0`,
`@stellar/freighter-api@6.0.1` — see `src/config.js`), so demo mode works
even if the CDN is unreachable. Tradeoff: real wallet actions need internet
access to the CDN and to Stellar testnet RPC/Horizon.

```bash
npm start        # serves http://localhost:4173
npm test         # split-logic unit tests (node --test)
```

## Test with Freighter (testnet, fake money)

Full step-by-step guide with safety warnings:
[FREIGHTER-SETUP.md](FREIGHTER-SETUP.md). Short version:

1. Install Freighter (now Varial), create a wallet, and switch it to
   **Test Net** (Settings → Network). Fund the account with testnet XLM.
2. Add a trustline for testnet USDC
   (issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`)
   and get testnet USDC from Circle's faucet. Every recipient needs a
   funded account with the same USDC trustline.
3. Open the app, tap **Connect Freighter**, and approve. It should show
   your address and confirm you're on testnet.
4. Replace the demo recipient IDs with real `G…` addresses, create the
   invoice, and approve the `create_invoice` transaction in Freighter.
   The payment page should show "Testnet invoice #N".
5. Pay it (same or another Freighter account with testnet USDC), approve
   in Freighter, and check the receipt link on Stellar Expert plus each
   recipient's USDC balance.

## Build and test the contract

Requires Rust 1.84+ with the `wasm32v1-none` target and the Stellar CLI:

```bash
rustup target add wasm32v1-none
cargo test                 # contract unit tests
stellar contract build     # builds the .wasm for deployment
```

## Project layout

```
index.html / styles.css / app.js   Web UI (vanilla JS, no build step)
src/config.js                      Network/contract/USDC constants (sourced)
src/stellar.js                     Wallet connect + contract invocation
src/walletconnect.js               Varial mobile (WalletConnect) signing
src/split.js                       Split/amount logic shared by UI + tests
test/split.test.js                 Unit tests for the split logic
contracts/crewpay/src/lib.rs       Soroban contract
contracts/crewpay/src/test.rs      Contract unit tests
DEPLOYMENT.md                      Testnet deployment record
FREIGHTER-SETUP.md                 Wallet setup + first test payment guide
DEMO.md                            2-minute demo script + fallback path
SUBMISSION.md                      Draft hackathon submission text
```

## Honest limitations (hackathon scope)

- Testnet only. This is not audited and must not be used for real funds.
- Demo invoices (`demo-…` addresses) are simulated in the browser and
  labelled DEMO; only invoices created with Freighter connected and real
  addresses exist on-chain.
- The wallet flows (extension + WalletConnect phone) are implemented
  against the official SDK/API docs but have not yet been exercised
  with a real wallet; the phone path also needs its WalletConnect
  project ID configured before it can connect.
- No accounts, fiat on/off-ramp, recurring invoices, or notifications.
- The payer and every recipient need a trustline for testnet USDC; the app
  checks this before paying and explains what's missing in plain English.
