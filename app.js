import {
  parseAmountToUnits,
  formatUnits,
  percentToBps,
  splitAmount,
  isStellarAddress,
} from "./src/split.js";
import {
  connectWallet,
  createInvoiceOnChain,
  payInvoiceOnChain,
  probeExtension,
  restoreWallet,
  varialPairingLink,
} from "./src/stellar.js";
import { chooseConnectMode } from "./src/connect-mode.js";
import { txExplorerUrl } from "./src/config.js";

const STORAGE_KEY = "crewpay.invoices.v1";
const MAX_RECIPIENTS = 4;

const $ = (selector) => document.querySelector(selector);

const seedInvoices = [
  {
    id: "demo-website-relaunch",
    mode: "demo",
    title: "Website relaunch (demo)",
    amount: "250",
    status: "paid",
    txId: "DEMO-SEEDED-RECEIPT",
    recipients: [
      { name: "Ada — developer", address: "demo-ada", bps: 6000 },
      { name: "Bola — designer", address: "demo-bola", bps: 3000 },
      { name: "Chidi — copywriter", address: "demo-chidi", bps: 1000 },
    ],
  },
];

let invoices = loadInvoices();
let currentInvoice = null;
let wallet = null; // { address, kind: "extension" | "phone" } once connected

function loadInvoices() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(saved) && saved.length > 0) return saved;
  } catch {
    // Corrupt storage falls through to the seeded demo.
  }
  return JSON.parse(JSON.stringify(seedInvoices));
}

function saveInvoices() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(invoices));
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function shortAddress(address) {
  return address.length > 14 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}

/** "demo" invoices simulate payment; "testnet" invoices live on-chain. */
function invoiceMode(invoice) {
  if (invoice.mode) return invoice.mode;
  // Invoices saved before wallet wiring: infer from recipient addresses.
  return invoice.recipients.some((r) => r.address.startsWith("demo-"))
    ? "demo"
    : "local";
}

function modeBadge(invoice) {
  const mode = invoiceMode(invoice);
  if (mode === "demo") return `<span class="status demo">DEMO</span>`;
  if (mode === "testnet") {
    return `<span class="status testnet">Testnet invoice #${escapeHtml(invoice.onChainId ?? "?")}</span>`;
  }
  return `<span class="status demo">Local only</span>`;
}

// --- Share links: the invoice travels inside the URL, no backend needed yet.
// Testnet invoices include their on-chain id, so whoever opens the link can
// pay the real contract invoice.

function encodeInvoice(invoice) {
  const bytes = new TextEncoder().encode(JSON.stringify(invoice));
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeInvoice(encoded) {
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

function shareLink(invoice) {
  // Payment links live on pay.html, whatever page created the invoice.
  // Works at a domain root and under a subpath (e.g. GitHub Pages /crewpay/).
  const dir = location.pathname.slice(0, location.pathname.lastIndexOf("/") + 1);
  return `${location.origin}${dir}pay.html#invoice=${encodeInvoice(invoice)}`;
}

// --- Wallet connection.
//
// One button, top-right, two real paths:
// - "extension": Freighter extension (desktop, or Mises on a phone).
// - "phone": Varial mobile app over WalletConnect (normal mobile
//   Chrome, which cannot run extensions) — pairing panel below the
//   header with an "Open in Varial" deep link + copy-the-code fallback.
// Extension presence always wins so the proven Mises route is untouched.

function syncExtensionPresent() {
  return Boolean(window.freighter || window.freighterApi);
}

function detectConnectMode() {
  return chooseConnectMode({
    extensionPresent: syncExtensionPresent(),
    coarsePointer: window.matchMedia("(pointer: coarse)").matches,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    viewportWidth: window.innerWidth,
  });
}

let connectMode = detectConnectMode();
let extensionProbe = null; // cached probeExtension() promise

function connectButtonLabel() {
  return connectMode === "phone" ? "Connect wallet" : "Connect Freighter";
}

function applyConnectMode() {
  const button = $("#connect-wallet");
  if (button && !wallet) button.textContent = connectButtonLabel();
}

// Some extension browsers (Mises) may not set window.freighter before
// our script runs. Probe with the freighter-api check in the background
// and flip to the extension path if it answers; handleConnect also
// awaits this probe so a fast tap can't start pairing by mistake.
function probeForExtension() {
  if (connectMode === "extension") return Promise.resolve(true);
  if (!extensionProbe) {
    extensionProbe = probeExtension().then((present) => {
      if (present && connectMode === "phone" && !wallet) {
        connectMode = "extension";
        applyConnectMode();
      }
      return present;
    });
  }
  return extensionProbe;
}

function setWalletStatus(text, isError = false) {
  const status = $("#wallet-status");
  if (!status) return;
  status.textContent = text;
  status.classList.toggle("error", isError);
}

function walletLabel() {
  return wallet?.kind === "phone" ? "the Varial app" : "Freighter";
}

function showConnected() {
  const button = $("#connect-wallet");
  if (button) {
    button.textContent = `Connected: ${shortAddress(wallet.address)}`;
  }
  setWalletStatus(wallet.kind === "phone"
    ? "Wallet connected on Stellar Testnet."
    : "Freighter connected on Stellar Testnet.");
  hidePairingPanel();
  if (currentInvoice) showPayment(currentInvoice);
}

// --- Phone pairing panel.

const PAIRING_STAGES = {
  loading: "Loading wallet connection…",
  relay: "Contacting pairing service…",
  pairing: "Generating pairing code…",
  ready: "Pairing ready — open Varial and approve the connection.",
};

let pairingUri = null;

function showPairingPanel(stageText) {
  const panel = $("#pairing-panel");
  if (!panel) return;
  $("#pairing-stage").textContent = stageText;
  $("#pairing-error").textContent = "";
  $("#pairing-feedback").textContent = "";
  panel.hidden = false;
}

function hidePairingPanel() {
  const panel = $("#pairing-panel");
  if (panel) panel.hidden = true;
}

function setPairingStage(stage) {
  const el = $("#pairing-stage");
  if (el && PAIRING_STAGES[stage]) el.textContent = PAIRING_STAGES[stage];
}

function onPairingUri(uri) {
  pairingUri = uri;
  const open = $("#pairing-open");
  if (open) {
    open.href = varialPairingLink(uri);
    open.hidden = false;
  }
  const copy = $("#pairing-copy");
  if (copy) copy.hidden = false;
  setPairingStage("ready");
}

function showPairingError(message) {
  const panel = $("#pairing-panel");
  if (!panel || panel.hidden) {
    // User closed the panel mid-attempt: surface the error in the
    // status line instead of reopening it uninvited.
    setWalletStatus(message, true);
    return;
  }
  $("#pairing-stage").textContent = "";
  $("#pairing-error").textContent =
    `${message} Tap Connect wallet to try again.`;
  // The old pairing code is stale once an attempt fails.
  pairingUri = null;
  const open = $("#pairing-open");
  if (open) open.hidden = true;
  const copy = $("#pairing-copy");
  if (copy) copy.hidden = true;
}

async function copyPairingCode() {
  if (!pairingUri) return;
  const button = $("#pairing-copy");
  const feedback = $("#pairing-feedback");
  let copied = false;
  try {
    await navigator.clipboard.writeText(pairingUri);
    copied = true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = pairingUri;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    try { copied = document.execCommand("copy"); } catch { copied = false; }
    textarea.remove();
  }
  if (copied) {
    if (feedback) {
      feedback.textContent =
        "Pairing code copied — paste it into Varial's QR scanner.";
    }
    if (button) {
      button.textContent = "Code copied ✓";
      setTimeout(() => { button.textContent = "Copy pairing code"; }, 2500);
    }
  } else if (feedback) {
    feedback.textContent =
      "Couldn't copy automatically — tap Open in Varial instead.";
  }
}

$("#pairing-close")?.addEventListener("click", hidePairingPanel);
$("#pairing-copy")?.addEventListener("click", copyPairingCode);

async function handleConnect() {
  const button = $("#connect-wallet");
  if (button) button.disabled = true;
  try {
    // Extension wins even on a phone: wait for the background probe
    // before starting WalletConnect pairing.
    if (connectMode === "phone") await probeForExtension();

    if (connectMode === "phone") {
      setWalletStatus("");
      showPairingPanel(PAIRING_STAGES.loading);
      wallet = await connectWallet("phone", onPairingUri, setPairingStage);
    } else {
      hidePairingPanel();
      setWalletStatus("Connecting… approve in Freighter if it pops up.");
      wallet = await connectWallet("extension");
    }
    showConnected();
  } catch (err) {
    wallet = null;
    if (connectMode === "phone") {
      showPairingError(err.message);
    } else {
      setWalletStatus(err.message, true);
    }
  } finally {
    if (button) {
      button.disabled = false;
      if (!wallet) button.textContent = connectButtonLabel();
    }
  }
}

$("#connect-wallet")?.addEventListener("click", handleConnect);

// Label the button for this browser, check for a late-appearing
// extension, and restore a previous phone-wallet session — only on
// the phone path, so extension users are never hijacked.
applyConnectMode();
probeForExtension().then(async () => {
  if (connectMode !== "phone" || wallet) return;
  const restored = await restoreWallet().catch(() => null);
  if (restored && !wallet && connectMode === "phone") {
    wallet = restored;
    showConnected();
  }
});

// --- Recipient rows in the create form.

function addRecipientRow({ name = "", address = "", percent = "" } = {}) {
  const rows = $("#recipients");
  if (!rows || !$("#recipient-template")) return; // create page only
  if (rows.children.length >= MAX_RECIPIENTS) return;
  const row = $("#recipient-template").content.firstElementChild.cloneNode(true);
  row.querySelector(".r-name").value = name;
  row.querySelector(".r-address").value = address;
  row.querySelector(".r-percent").value = percent;
  row.querySelector(".remove").addEventListener("click", () => {
    row.remove();
    updateSummary();
  });
  row.addEventListener("input", updateSummary);
  rows.append(row);
  updateSummary();
}

function readRecipients() {
  const rows = $("#recipients");
  if (!rows) return [];
  return [...rows.children].map((row) => ({
    name: row.querySelector(".r-name").value.trim(),
    address: row.querySelector(".r-address").value.trim(),
    percent: row.querySelector(".r-percent").value,
  }));
}

function updateSummary() {
  const summary = $("#split-summary");
  if (!summary || !$("#amount")) return; // create page only
  const recipients = readRecipients();
  const totalPercent = recipients.reduce((sum, r) => sum + (Number(r.percent) || 0), 0);
  const amount = $("#amount").value;
  let preview = "";
  try {
    if (amount && totalPercent === 100) {
      const shares = splitAmount(
        parseAmountToUnits(amount),
        recipients.map((r) => percentToBps(r.percent)),
      );
      preview = " → " + shares.map((s) => `${formatUnits(s)} USDC`).join(" / ");
    }
  } catch {
    preview = "";
  }
  summary.textContent = `Split total: ${totalPercent}%${totalPercent === 100 ? " ✓" : " (must be 100%)"}${preview}`;
}

// --- Rendering.

function splitListHtml(invoice) {
  const shares = splitAmount(
    parseAmountToUnits(invoice.amount),
    invoice.recipients.map((r) => r.bps),
  );
  return invoice.recipients.map((recipient, i) => `
    <li>
      <span>${escapeHtml(recipient.name)}<br />
        <span class="who">${escapeHtml(shortAddress(recipient.address))} · ${recipient.bps / 100}%</span>
      </span>
      <strong>${formatUnits(shares[i])} USDC</strong>
    </li>`).join("");
}

function renderInvoices() {
  const list = $("#invoice-list");
  if (!list) return; // dashboard page only
  list.innerHTML = invoices.map((invoice) => `
    <article class="card invoice-card">
      <h3>${escapeHtml(invoice.title)}</h3>
      <p class="meta">${escapeHtml(invoice.amount)} USDC · ${invoice.recipients.length} people</p>
      <span class="status ${invoice.status}">${invoice.status === "paid" ? "Paid" : "Awaiting payment"}</span>${modeBadge(invoice)}
      <ul class="split-list">${splitListHtml(invoice)}</ul>
      <div class="invoice-actions">
        <button type="button" class="ghost" data-open="${escapeHtml(invoice.id)}">Open payment page</button>
        <button type="button" class="ghost" data-copy="${escapeHtml(invoice.id)}">Copy link</button>
      </div>
    </article>`).join("");

  document.querySelectorAll("[data-open]").forEach((button) => {
    button.addEventListener("click", () => {
      const invoice = invoices.find((inv) => inv.id === button.dataset.open);
      if (invoice) location.href = shareLink(invoice); // pay.html#invoice=…
    });
  });
  document.querySelectorAll("[data-copy]").forEach((button) => {
    button.addEventListener("click", async () => {
      const invoice = invoices.find((inv) => inv.id === button.dataset.copy);
      if (invoice) await copyText(shareLink(invoice), button);
    });
  });
}

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    if (button) {
      const original = button.textContent;
      button.textContent = "Copied ✓";
      setTimeout(() => { button.textContent = original; }, 1500);
    }
  } catch {
    // Clipboard can be unavailable (e.g. file://); the link stays visible to copy manually.
    $("#share-link")?.select();
    $("#result-share-link")?.select();
  }
}

function receiptHtml(invoice) {
  if (!invoice.txId) return "";
  if (invoice.txId.startsWith("DEMO")) {
    return `Receipt: ${escapeHtml(invoice.txId)} (demo receipt — simulated, not an on-chain transaction)`;
  }
  return `Receipt: <a href="${txExplorerUrl(invoice.txId)}" target="_blank" rel="noopener">view transaction on Stellar Expert</a> (${escapeHtml(invoice.txId.slice(0, 12))}…)`;
}


let lastSuccessKey = null;

/**
 * Animated success indicator, shown only for a genuinely paid invoice
 * (status set after on-chain confirmation, or after the labelled demo
 * simulation). Keyed by invoice + receipt so rerenders don't replay it.
 */
function renderPaymentSuccess(invoice, mode) {
  const box = $("#payment-success");
  if (!box) return; // pay page only
  if (invoice.status !== "paid") {
    box.hidden = true;
    box.innerHTML = "";
    lastSuccessKey = null;
    return;
  }
  const key = `${invoice.id}:${invoice.txId ?? ""}`;
  const animate = key !== lastSuccessKey;
  lastSuccessKey = key;
  const isDemo = mode === "demo";
  box.hidden = false;
  box.className = `payment-success${isDemo ? " is-demo" : ""}${animate ? "" : " no-anim"}`;
  box.innerHTML = `
    <svg class="success-svg" viewBox="0 0 52 52" aria-hidden="true">
      <circle class="success-ring" cx="26" cy="26" r="23" pathLength="100"/>
      <path class="success-tick" d="M15 27l7.5 7.5L37 19" pathLength="100"/>
    </svg>
    <div>
      <strong>${isDemo ? "Demo payment simulated" : "Payment successfully distributed."}</strong>
      <span>${isDemo
        ? "DEMO — simulated in this browser, not an on-chain transaction. No funds moved."
        : "Confirmed on Stellar testnet — every share was sent in one transaction."}</span>
    </div>`;
}

function showPayment(invoice, { scroll = false } = {}) {
  currentInvoice = invoice;
  const panel = $("#payment-panel");
  if (!panel) return; // pay page only
  const mode = invoiceMode(invoice);
  panel.hidden = false;
  const empty = $("#pay-empty");
  if (empty) empty.hidden = true;
  $("#payment-title").textContent = invoice.title;
  $("#payment-amount").textContent = `${invoice.amount} USDC`;
  $("#payment-splits").innerHTML = splitListHtml(invoice);
  $("#share-link").value = shareLink(invoice);
  $("#payment-receipt").innerHTML = receiptHtml(invoice);
  renderPaymentSuccess(invoice, mode);
  $("#payment-splits").classList.toggle("just-paid", invoice.status === "paid");

  const payButton = $("#pay-button");
  const note = $("#payment-note");
  if (invoice.status === "paid") {
    payButton.textContent = mode === "demo"
      ? "Paid ✓ (DEMO — simulated)"
      : "Paid ✓ — everyone received their share";
    payButton.disabled = true;
    note.textContent = mode === "testnet" && invoice.payer
      ? `Paid on Stellar testnet by ${shortAddress(invoice.payer)}.`
      : "";
  } else if (mode === "demo") {
    payButton.textContent = `Pay ${invoice.amount} USDC and split it (DEMO)`;
    payButton.disabled = false;
    note.textContent = "Demo mode — simulated in your browser. No wallet is used and no funds move.";
  } else if (mode === "testnet") {
    payButton.textContent = wallet
      ? `Pay ${invoice.amount} USDC on testnet and split it`
      : `${connectButtonLabel()} to pay on testnet`;
    payButton.disabled = false;
    note.textContent =
      `Real Stellar testnet invoice #${invoice.onChainId}. The payer needs ` +
      "testnet USDC (plus a little testnet XLM for fees), and every " +
      "recipient needs a USDC trustline. Signing happens in your wallet — " +
      "CrewPay never sees your seed phrase.";
  } else {
    payButton.textContent = "Not payable — recreate with wallet connected";
    payButton.disabled = true;
    note.textContent =
      "This invoice was saved locally before wallet wiring, so it doesn't " +
      "exist on-chain. Recreate it with your wallet connected and real " +
      "Stellar addresses to make it payable.";
  }
  if (scroll) panel.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** After creating on create.html: show the share-link result card. */
function showCreatedInvoice(invoice) {
  currentInvoice = invoice;
  const result = $("#create-result");
  if (!result) {
    showPayment(invoice, { scroll: true });
    return;
  }
  const mode = invoiceMode(invoice);
  $("#create-result-title").textContent =
    `${invoice.title} — ${invoice.amount} USDC`;
  $("#create-result-badge").textContent = mode === "demo"
    ? "DEMO — simulated"
    : `Testnet invoice #${invoice.onChainId ?? "?"}`;
  $("#create-result-note").textContent = mode === "demo"
    ? "Demo invoice — paying it simulates the split in the browser and moves no funds. Share the link or open the payment page to try it."
    : "Created on Stellar testnet. Share the link with whoever is paying — they connect their wallet on the payment page and every share is sent in one transaction.";
  $("#result-share-link").value = shareLink(invoice);
  $("#result-open-payment").href = shareLink(invoice);
  result.hidden = false;
  result.scrollIntoView({ behavior: "smooth", block: "start" });
}

// --- Events. Every lookup is guarded: each page loads the same app.js.

$("#add-recipient")?.addEventListener("click", () => addRecipientRow());
$("#amount")?.addEventListener("input", updateSummary);
$("#copy-link")?.addEventListener("click", (event) => {
  if (currentInvoice) copyText(shareLink(currentInvoice), event.currentTarget);
});
$("#result-copy-link")?.addEventListener("click", (event) => {
  if (currentInvoice) copyText(shareLink(currentInvoice), event.currentTarget);
});

$("#create-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const error = $("#form-error");
  const createButton = $("#create-button");
  error.textContent = "";
  try {
    const title = $("#title").value.trim();
    const amount = $("#amount").value.trim();
    if (!title) throw new Error("Give the invoice a title.");
    const amountUnits = parseAmountToUnits(amount);
    if (amountUnits <= 0n) throw new Error("Amount must be greater than zero.");

    const recipients = readRecipients().map((recipient) => {
      if (!recipient.name) throw new Error("Every recipient needs a name.");
      const isDemo = recipient.address.startsWith("demo-");
      if (!isDemo && !isStellarAddress(recipient.address)) {
        throw new Error(`“${recipient.address || "(empty)"}” doesn't look like a Stellar address (G… or C…, 56 characters). For a demo, use an ID like demo-ada.`);
      }
      return { name: recipient.name, address: recipient.address, bps: percentToBps(recipient.percent) };
    });
    // Throws with a clear message if the split doesn't total 100%.
    splitAmount(amountUnits, recipients.map((r) => r.bps));

    const isDemo = recipients.some((r) => r.address.startsWith("demo-"));
    if (isDemo && recipients.some((r) => !r.address.startsWith("demo-"))) {
      throw new Error("Don't mix demo IDs with real Stellar addresses — use all demo IDs for demo mode, or all real addresses for a testnet invoice.");
    }

    const invoice = {
      id: `inv-${Date.now().toString(36)}`,
      mode: isDemo ? "demo" : "testnet",
      title,
      amount,
      status: "unpaid",
      recipients,
    };

    if (!isDemo) {
      if (!wallet) {
        throw new Error(
          `Tap ${connectButtonLabel()} first (top of the page) to create a ` +
          "real testnet invoice — or use demo IDs like demo-ada to try demo mode.",
        );
      }
      createButton.disabled = true;
      createButton.textContent = `Creating on testnet… approve in ${walletLabel()}`;
      try {
        const { invoiceId, txHash } = await createInvoiceOnChain({
          wallet,
          title,
          amountUnits,
          recipients,
        });
        invoice.onChainId = invoiceId;
        invoice.createTxHash = txHash;
        invoice.creator = wallet.address;
      } finally {
        createButton.disabled = false;
        createButton.textContent = "Create payment link";
      }
    }

    invoices.unshift(invoice);
    saveInvoices();
    renderInvoices();
    showCreatedInvoice(invoice);
  } catch (err) {
    error.textContent = err.message;
  }
});

$("#pay-button")?.addEventListener("click", async () => {
  if (!currentInvoice || currentInvoice.status === "paid") return;
  const invoice = currentInvoice;
  const mode = invoiceMode(invoice);
  const payButton = $("#pay-button");
  const note = $("#payment-note");

  if (mode === "demo") {
    payButton.disabled = true;
    payButton.textContent = "Splitting payment… (DEMO)";
    // Simulated settlement for demo invoices only.
    setTimeout(() => {
      invoice.status = "paid";
      invoice.txId = `DEMO-${Date.now().toString(36).toUpperCase()}`;
      if (!invoices.some((inv) => inv.id === invoice.id)) {
        invoices.unshift(invoice);
      }
      saveInvoices();
      renderInvoices();
      showPayment(invoice);
    }, 900);
    return;
  }

  if (mode !== "testnet") return;

  if (!wallet) {
    await handleConnect();
    if (wallet) showPayment(invoice);
    return;
  }

  payButton.disabled = true;
  payButton.textContent = `Paying on testnet… approve in ${walletLabel()}`;
  note.textContent = `Checking balances and trustlines, then asking ${walletLabel()} to sign.`;
  try {
    const { txHash } = await payInvoiceOnChain({
      wallet,
      invoiceId: invoice.onChainId,
      recipients: invoice.recipients,
      amountUnits: parseAmountToUnits(invoice.amount),
    });
    invoice.status = "paid";
    invoice.txId = txHash;
    invoice.payer = wallet.address;
    if (!invoices.some((inv) => inv.id === invoice.id)) {
      invoices.unshift(invoice);
    }
    saveInvoices();
    renderInvoices();
    showPayment(invoice);
  } catch (err) {
    note.textContent = err.message;
    payButton.disabled = false;
    payButton.textContent = `Pay ${invoice.amount} USDC on testnet and split it`;
  }
});

// --- Init, per page: create form prefilled, dashboard list rendered,
// payment panel filled from the share-link hash.

if ($("#create-form")) {
  // Demo crew prefilled so the first invoice takes seconds to create.
  addRecipientRow({ name: "You — developer", address: "demo-you", percent: 70 });
  addRecipientRow({ name: "Designer", address: "demo-designer", percent: 20 });
  addRecipientRow({ name: "Writer", address: "demo-writer", percent: 10 });
  $("#title").value = "Website job";
  $("#amount").value = "100";
  updateSummary();
}
renderInvoices();

if (location.hash.startsWith("#invoice=")) {
  if ($("#payment-panel")) {
    try {
      showPayment(decodeInvoice(location.hash.slice("#invoice=".length)));
    } catch {
      // A malformed link falls through to the empty state below.
      const empty = $("#pay-empty");
      if (empty) empty.hidden = false;
    }
  } else {
    // Old share links pointed at the landing page (or another page
    // without a payment panel): forward to pay.html with the same hash.
    location.replace(`pay.html${location.hash}`);
  }
} else {
  const empty = $("#pay-empty");
  if (empty) empty.hidden = false;
}
