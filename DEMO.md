# CrewPay — 2-minute demo script

Goal: show one client payment being split automatically between three
collaborators on Stellar testnet, in under 2 minutes, in plain English.

**Golden rule:** only claim what is on screen. If you end up recording the
demo-mode fallback, say so out loud — judges reward honesty, and the
contract + tests in the repo back up the real flow.

---

## Pre-recording checklist (do all of this before pressing record)

### Accounts and money (testnet = fake money)

- [ ] **Payer account** in Freighter/Varial, switched to **Test Net**,
      funded with testnet XLM (Friendbot) **and at least 10 testnet USDC**
      (Circle faucet gives 20 USDC per request — see
      [FREIGHTER-SETUP.md](FREIGHTER-SETUP.md)).
- [ ] **Three recipient accounts**, each:
  - [ ] funded with a little testnet XLM (Friendbot), so the account exists;
  - [ ] has a **USDC trustline** for issuer
        `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
        (without it, they cannot receive USDC and the payment will fail);
  - [ ] public address (`G…`) copied into a notes file, labelled
        Developer / Designer / Writer. **Public addresses only — never
        secret keys or seed phrases.**
- [ ] Payer also has the USDC trustline (needed to hold the faucet USDC).
- [ ] Do one **practice run** end-to-end before recording: create a
      1 USDC invoice, pay it, confirm all three recipients received their
      share. Fix problems now, not on camera.
- [ ] Note each recipient's USDC balance before the demo payment, so you
      can show the change afterwards (optional but convincing).

### Browser and screen

- [ ] App running: `npm start`, open <http://localhost:4173>.
- [ ] Browser zoom ~110–125% so text is readable in the video.
- [ ] Close unrelated tabs; hide bookmarks bar; turn off notifications
      (Do Not Disturb). Nothing on screen should show a seed phrase,
      secret key, password, or personal email.
- [ ] Freighter/Varial unlocked, on **Test Net**, payer account selected.
- [ ] Have these tabs ready (in this order):
  1. CrewPay app (fresh load, scrolled to top)
  2. Contract on Stellar Lab:
     <https://lab.stellar.org/r/testnet/contract/CDV33GDJ7U6PIQ536PY7JUNHKAZEIG76VJBOQKBUYCPYW45H2OPJYKOS>
  3. GitHub repo: <https://github.com/Kelly101-cyber/crewpay>
- [ ] The dashboard already shows the seeded demo invoice
      ("Website relaunch (demo)", marked DEMO) — that's fine, it proves
      demo mode is labelled. Don't click it during the main take.
- [ ] Microphone test: record 10 seconds, play it back.

### Demo numbers (use exactly these)

- Title: `Website job`
- Amount: **10 USDC** (fits inside one 20 USDC faucet claim)
- Split: Developer **70%** (7 USDC) / Designer **20%** (2 USDC) /
  Writer **10%** (1 USDC)

---

## The script (2:00 total)

### 0:00–0:20 — The problem

**On screen:** CrewPay homepage, hero section visible. Don't click yet.

**Say:**
> "Hi, I'm [your name], and this is CrewPay. When a small team does a job
> together, the client usually pays one person, and everyone else has to
> trust that person to forward their share. CrewPay fixes that: the client
> pays once, and a Stellar smart contract splits the money automatically."

### 0:20–0:45 — Connect and create the invoice

**Clicks:**
1. Click **Connect Freighter** (top right). Approve the connection in the
   wallet popup. Point at the wallet status showing your address on testnet.
2. In the form, type title `Website job`, amount `10`.
3. Replace the three demo recipient rows with the real recipient names and
   `G…` addresses, percentages 70 / 20 / 10. (Paste from your notes file —
   don't type addresses by hand.)
4. Pause half a second on the split summary showing 100% and
   "7 / 2 / 1 USDC".

**Say:**
> "I'm connected with my Freighter wallet on Stellar testnet — fake money,
> real network behaviour. I create an invoice for 10 USDC and set the
> split: 70 percent to the developer, 20 to the designer, 10 to the
> writer. Everyone can see the split before anyone pays."

### 0:45–1:05 — Register it on-chain

**Clicks:**
1. Click **Create payment link**.
2. In the Freighter popup, check it says **Test Net**, then approve.
3. Wait for the payment panel to appear showing **"Testnet invoice #N"**
   and the share link. Click **Copy**.

**Say:**
> "Creating the invoice registers it in our Soroban contract on testnet —
> I approve that in my wallet. Now I have one payment link I can send to
> the client. The split is locked into the contract, so nobody can change
> it afterwards."

### 1:05–1:35 — The client pays once

**Clicks:**
1. Scroll to the payment panel (it should already be in view). Point at
   the three shares: 7 / 2 / 1 USDC.
2. Click **Pay 10 USDC on testnet and split it**.
3. In the Freighter popup, check **Test Net** again, then approve.
4. Wait for the receipt line with the Stellar Expert link.

**Say:**
> "Now the client side. They open the link, see exactly who gets what,
> and pay once. That single payment calls the contract, which sends
> 7 USDC to the developer, 2 to the designer, and 1 to the writer —
> atomically, meaning either everyone gets paid or nobody does."

### 1:35–2:00 — Proof and close

**Clicks:**
1. Click the **view transaction on Stellar Expert** receipt link. Show the
   successful transaction briefly (don't scroll around hunting).
2. Switch to the contract tab (Stellar Lab) for 3–4 seconds.
3. End back on the CrewPay page showing the paid invoice.

**Say:**
> "Here's the public receipt on Stellar Expert, and the contract itself
> on testnet — anyone can verify this. CrewPay is built with a Soroban
> contract and a no-build-step web app, the code and tests are on GitHub,
> and demo invoices are clearly labelled so nothing is faked. One client
> payment — your whole crew gets paid. Thanks for watching."

**Stop recording.** Check the video end-to-end before uploading:
readable text, audible voice, no secrets on screen, under 2 minutes
(a few seconds over is fine; 3 minutes is not).

---

## Fallback: demo-mode path (if wallet, RPC, or faucet fails on the day)

Use this only if the real testnet flow genuinely won't work after the
practice run. It still shows the full product experience, honestly.

1. Load the app fresh. The form is prefilled with demo IDs
   (`demo-you`, `demo-designer`, `demo-writer`), title `Website job`,
   amount `100`, split 70/20/10.
2. Click **Create payment link**. Show the payment panel and split.
3. Click **Pay 100 USDC and split it (DEMO)**. Show the paid state and
   the `DEMO-…` receipt.

**Say this, word for word, so there's no misunderstanding:**
> "For this recording I'm using CrewPay's demo mode, which simulates the
> payment in the browser — that's why the receipt says DEMO. The real
> flow signs with Freighter and settles through our contract, which is
> already deployed and verified on Stellar testnet."

Then spend the remaining time on proof instead of clicks:
- Contract on Stellar Lab (link above).
- GitHub repo: point at `contracts/crewpay/src/lib.rs` and the passing
  tests described in the README (split payouts, double-payment
  rejection, rounding dust).
- `DEPLOYMENT.md` for the contract ID and verification.

Never present a demo receipt as an on-chain transaction, and never edit
the video to hide the DEMO label.

---

## If something breaks mid-take

| Problem | Fix |
|---|---|
| Wallet popup doesn't appear | Unlock Freighter/Varial, refresh the page, reconnect. |
| "Wrong network" / mainnet warning | Switch wallet to **Test Net**, refresh, reconnect. Never sign on mainnet for this demo. |
| Payment fails: missing trustline | A recipient (or payer) lacks the USDC trustline. Add it per [FREIGHTER-SETUP.md](FREIGHTER-SETUP.md), then retry with a new invoice. |
| Payer has no USDC | Claim from Circle's faucet (Stellar Testnet, 20 USDC). Check the trustline exists first. |
| RPC/CDN unreachable | Wait a minute and retry; if it persists, record the fallback path above. |
| Invoice already paid | Create a fresh invoice — each invoice can only be paid once, by design. |
