# Freighter / Varial setup for CrewPay (testnet, fake money)

A noob-friendly walkthrough: install the wallet, switch to testnet, get
free test money, and test CrewPay end-to-end. Everything here uses
**Stellar testnet**, a practice network where the money is fake and free.
Nothing in this guide can spend real money if you follow the network
checks.

> **Name note:** Freighter was renamed **Varial** in October 2026. Same
> wallet, same accounts. CrewPay's button still says "Connect Freighter"
> because it uses the Freighter API, which keeps working.

## Phone-only path (Android, no laptop)

You don't need a computer. Install **Varial Wallet** from Google Play
(publisher: Stellar Development Foundation), create your wallet, and
switch it to **Test Net** — the safety rules above apply exactly the
same (write the seed phrase on paper, never share it).

CrewPay signs from your phone over **WalletConnect**, the standard way
mobile wallets talk to websites:

1. Open the CrewPay site in your phone browser (it must be hosted
   publicly, e.g. GitHub Pages — `localhost` links won't open on a phone).
2. Tap **Connect phone wallet**, then **Open in Varial**. If that
   doesn't jump into the app, tap **Copy pairing code**, open Varial,
   tap the QR-scanner icon (top right), and paste the code.
3. Approve the connection in Varial. Check it says **Test Net** and the
   account you expect.
4. Fund the account and add the USDC trustline (Steps 4–6 below work
   from the phone browser too), and prepare recipient accounts
   (Step 7) — in the app you can add extra accounts the same way.
5. Create/pay the invoice on the CrewPay site; when it asks you to
   approve, switch to Varial and confirm. Then switch back to the
   browser to see the receipt.

Notes: the connection is remembered, so you shouldn't have to pair
again on the same phone/browser. If CrewPay says phone connect "isn't
switched on yet", the site still needs its free WalletConnect project
ID configured (a one-time setup by the project owner, in
`src/config.js`).


## Plain-English definitions

- **Wallet** — an app or browser extension that holds your Stellar account and
  approves transactions. Think of it as your bank app.
- **Public address (`G…`)** — your account number. Safe to share; people
  use it to pay you.
- **Seed phrase / secret key** — the master key to the account. Anyone
  who has it owns the account. **Never share it, never type it into a
  website, never send it to anyone — including us.** CrewPay will never
  ask for it.
- **Testnet** — Stellar's practice network. Fake XLM, fake USDC, real
  behaviour. Perfect for hackathons.
- **Trustline** — your account saying "I accept this asset." On Stellar
  you must opt in before you can receive USDC. No trustline = payment
  fails.
- **Faucet** — a free tap that gives out fake test money.

## Safety rules (read first)

1. **Only install the wallet from official links** (below). Fake wallet
   extensions steal seed phrases. Check the publisher is the Stellar
   Development Foundation.
2. **Never share your seed phrase or secret key.** Not in chat, not in a
   form, not with "support". No legitimate app needs it.
3. **Testnet only for CrewPay.** Before approving anything in the wallet,
   check the popup says **Test Net**. If it says Mainnet/Public, stop
   and switch networks.
4. Write your seed phrase on paper and keep it somewhere private, even
   for a test wallet — it's good practice for later.

## Step 1 — Install the wallet

Use the official site or store listings:

- Varial website: <https://varialwallet.com>
  (linked from the Stellar Development Foundation's announcement:
  <https://stellar.org/blog/foundation-news/freighter-is-now-varial>)
- Chrome Web Store:
  <https://chromewebstore.google.com/detail/freighter/bcacfldlkkdogcmkkibnjlakofdplcbk>
- Firefox Add-ons:
  <https://addons.mozilla.org/en-US/firefox/addon/freighter/>
- Wallet docs: <https://docs.varialwallet.com/>

Install the extension for your browser (Chrome, Brave, or Firefox), then
pin it to the toolbar so you can find it.

## Step 2 — Create your wallet

1. Click the Varial/Freighter icon → **Create account** (wording may vary
   slightly by version).
2. Choose a password. This unlocks the wallet on this device only.
3. The wallet shows a **seed phrase** (12 or 24 words). Write it on
   paper, in order. Confirm it when asked.
4. You now have **Account 1** with a public address starting with `G…`.
   Copy it somewhere handy — you'll paste it into faucets. Sharing this
   address is safe.

## Step 3 — Switch to Test Net

1. Open the wallet and find the **network selector** (usually at the top,
   or under Settings → Network).
2. Choose **Test Net** (sometimes shown as "Test Network").
3. Leave it there for everything CrewPay-related. If you ever switch back
   to Mainnet for other things, switch back to Test Net before testing.

## Step 4 — Get free testnet XLM (Friendbot)

A brand-new Stellar account doesn't exist on the network until it's
funded. On testnet, **Friendbot** funds it for free with 10,000 fake XLM
(you need a little XLM to pay transaction fees).

Easiest way — Stellar Lab:

1. Go to the official account tools:
   <https://developers.stellar.org/docs/tools/lab/account>
   and open the **Fund Account** page from there (make sure the network
   selector says **Testnet**).
2. Paste your `G…` public address and click **Get lumens** /
   **Fund account with Friendbot**.

Or use the Friendbot URL directly in your browser, replacing the address:

```
https://friendbot.stellar.org/?addr=GYOUR_PUBLIC_ADDRESS_HERE
```

A successful response shows transaction JSON. Refresh the wallet — you
should see ~10,000 testnet XLM. (If it says the account already exists,
you're already funded; that's fine.)

## Step 5 — Add the testnet USDC trustline

CrewPay pays in testnet USDC, so your account must opt in to holding it.

1. Open the wallet → **Manage assets** / **Add asset** (exact labels vary
   by version).
2. Search for **USDC**, or add it manually with:
   - Asset code: `USDC`
   - Issuer: `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
3. **Check the issuer matches exactly**, character for character. Fake
   USDC assets with different issuers exist; the one above is Circle's
   testnet USDC issuer used by CrewPay.
4. Approve the trustline transaction in the wallet (check: **Test Net**).
   It costs a tiny amount of testnet XLM.

## Step 6 — Get free testnet USDC (Circle faucet)

1. Go to Circle's official testnet faucet: <https://faucet.circle.com/>
2. Choose **USDC** and network **Stellar Testnet**.
3. Paste your `G…` public address and submit (there's a captcha).
4. Wait a few seconds, refresh the wallet — you should receive
   **20 testnet USDC**.

Notes: the faucet is rate-limited (one request per asset/network per
address every couple of hours), and it only works if your USDC trustline
from Step 5 already exists. If the USDC doesn't arrive, check the
trustline first, then wait and retry.

## Step 7 — Prepare recipient accounts

Every person receiving a share needs their own account that can receive
USDC. For testing, create extra accounts in the same wallet
(**Add account** / **Create account** in the wallet menu), and for each
recipient:

1. Switch to that account, confirm **Test Net**.
2. Fund it with Friendbot XLM (Step 4).
3. Add the USDC trustline (Step 5). Recipients don't need faucet USDC —
   they'll receive it from the invoice payment.
4. Copy each recipient's `G…` address into a notes file with their name.

For a full CrewPay test you want **4 accounts total**: 1 payer (with
faucet USDC) + 3 recipients (funded + trustline). Keep the payer account
selected when you connect to CrewPay.

## Step 8 — Test CrewPay create + pay

1. Start the app from the repo folder:
   ```bash
   npm start
   ```
   Then open <http://localhost:4173>.
2. Click **Connect Freighter** (top right) and approve in the wallet.
   The page should show your address and confirm testnet. If it complains
   about the network, switch the wallet to Test Net and reconnect.
3. Create a small test invoice first:
   - Title: `Test invoice`, amount: `1` (USDC)
   - Recipients: your 3 recipient names + real `G…` addresses,
     percentages 70 / 20 / 10.
   - Click **Create payment link**, check the wallet popup says
     **Test Net**, and approve. The payment panel should show
     **"Testnet invoice #N"**.
4. Pay it: click **Pay 1 USDC on testnet and split it**, check
   **Test Net** in the popup, approve.
5. Verify:
   - The receipt line links to the transaction on Stellar Expert — open
     it and confirm it succeeded.
   - Switch to each recipient account in the wallet and check their USDC
     balance went up by 0.7 / 0.2 / 0.1 USDC.
6. If that works, you're ready for the real demo numbers (10 USDC,
   70/20/10) — see [DEMO.md](DEMO.md). Remember each invoice can only be
   paid once; create a fresh one for the recording.

## Troubleshooting

| Problem | Likely cause and fix |
|---|---|
| CrewPay says wallet not found | Extension not installed, or you're in a different browser/profile. Install from Step 1 links, refresh the page. |
| Wrong network warning | Wallet is on Mainnet. Switch to **Test Net**, refresh, reconnect. Never sign CrewPay transactions on Mainnet. |
| Faucet USDC never arrives | Missing USDC trustline (Step 5), wrong network selected on the faucet (must be **Stellar Testnet**), or rate limit — wait and retry. |
| Payment fails | A recipient lacks the USDC trustline or XLM funding, or the payer has less USDC than the invoice total. The app checks trustlines before paying and says what's missing. |
| "Already paid" | That invoice was already settled. Create a new invoice. |
| Balance looks empty | You're viewing a different account or network in the wallet. Check account name + Test Net. |
| Anything asks for your seed phrase | **Stop. It's a scam.** Close the tab. CrewPay and faucets only ever need your public `G…` address. |
