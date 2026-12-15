import {
  parseAmountToUnits,
  formatUnits,
  percentToBps,
  splitAmount,
  isStellarAddress,
} from "./src/split.js";
import {
  connectWallet,
  restoreWallet,
  varialPairingLink,
  createInvoiceOnChain,
  payInvoiceOnChain,
} from "./src/stellar.js";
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
  return `${location.origin}${location.pathname}#invoice=${encodeInvoice(invoice)}`;
}

// --- Wallet connection.

function setWalletStatus(text, isError = false) {
  const status = $("#wallet-status");
  status.textContent = text;
  status.classList.toggle("error", isError);
}

function walletLabel() {
  return wallet?.kind === "phone" ? "Varial app" : "Freighter";
}

function showConnected() {
  $("#connect-wallet").textContent = wallet.kind === "extension"
    ? `Connected: ${shortAddress(wallet.address)}` : "Connect Freighter";
  $("#connect-phone").textContent = wallet.kind === "phone"
    ? `Connected: ${shortAddress(wallet.address)}` : "Connect wallet";
  $("#pairing-panel").hidden = true;
  setWalletStatus(`${walletLabel()} connected on Stellar Testnet.`);
  if (currentInvoice) showPayment(currentInvoice);
}

async function handleConnect(kind = "extension") {
  const button = kind === "phone" ? $("#connect-phone") : $("#connect-wallet");
  button.disabled = true;
  setWalletStatus(kind === "phone"
    ? "Connecting… preparing pairing code."
    : "Connecting… approve in Freighter if it pops up.");
  if (kind === "phone") {
    $("#pairing-open").textContent = "Preparing…";
    $("#pairing-open").removeAttribute("href");
    $("#pairing-panel").hidden = false;
  }
  try {
    wallet = await connectWallet(kind, (uri) => {
      // Same-phone pairing: deep link into Varial, with copy fallback.
      $("#pairing-open").textContent = "Open in Varial";
      $("#pairing-open").href = varialPairingLink(uri);
      setWalletStatus("Pairing ready — tap Open in Varial and approve there.");
      $("#pairing-copy").onclick = async () => {
        try { await navigator.clipboard.writeText(uri); } catch { /* manual copy */ }
        $("#pairing-copy").textContent = "Copied ✓";
      };
      $("#pairing-panel").hidden = false;
    }, (stage) => {
      // Show exactly which step we're on, so a stall is diagnosable
      // from a screenshot-free description on a phone.
      const label = {
        loading: "Loading wallet connection…",
        relay: "Contacting pairing service…",
        pairing: "Generating pairing code…",
      }[stage];
      if (label) {
        $("#pairing-open").textContent = label;
        setWalletStatus(`Connecting… ${label}`);
      }
    });
    showConnected();
  } catch (err) {
    wallet = null;
    $("#pairing-panel").hidden = true;
    setWalletStatus(err.message, true);
  } finally {
    button.disabled = false;
  }
}

$("#connect-wallet").addEventListener("click", () => handleConnect("extension"));
$("#connect-phone").addEventListener("click", () => handleConnect("phone"));

// Phone-wallet sessions persist; restore one silently on load.
restoreWallet().then((restored) => {
  if (restored && !wallet) { wallet = restored; showConnected(); }
}).catch(() => {});

// --- Recipient rows in the create form.

function addRecipientRow({ name = "", address = "", percent = "" } = {}) {
  const rows = $("#recipients");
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
  return [...$("#recipients").children].map((row) => ({
    name: row.querySelector(".r-name").value.trim(),
    address: row.querySelector(".r-address").value.trim(),
    percent: row.querySelector(".r-percent").value,
  }));
}

function updateSummary() {
  const summary = $("#split-summary");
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
  $("#invoice-list").innerHTML = invoices.map((invoice) => `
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
      if (invoice) showPayment(invoice, { scroll: true });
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
    $("#share-link").select();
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
  const mode = invoiceMode(invoice);
  const panel = $("#payment-panel");
  panel.hidden = false;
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
      : "Connect a wallet to pay on testnet";
    payButton.disabled = false;
    note.textContent =
      `Real Stellar testnet invoice #${invoice.onChainId}. The payer needs ` +
      "testnet USDC (plus a little testnet XLM for fees), and every " +
      "recipient needs a USDC trustline. Signing happens in your wallet — " +
      "CrewPay never sees your seed phrase.";
  } else {
    payButton.textContent = "Not payable — recreate with a wallet connected";
    payButton.disabled = true;
    note.textContent =
      "This invoice was saved locally before wallet wiring, so it doesn't " +
      "exist on-chain. Recreate it with a wallet connected and real " +
      "Stellar addresses to make it payable.";
  }
  if (scroll) panel.scrollIntoView({ behavior: "smooth", block: "start" });
}

// --- Events.

$("#add-recipient").addEventListener("click", () => addRecipientRow());
$("#amount").addEventListener("input", updateSummary);
$("#copy-link").addEventListener("click", (event) => {
  if (currentInvoice) copyText(shareLink(currentInvoice), event.currentTarget);
});

$("#create-form").addEventListener("submit", async (event) => {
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
          "Connect a wallet first (top of the page) to create a real " +
          "testnet invoice — or use demo IDs like demo-ada to try demo mode.",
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
    showPayment(invoice, { scroll: true });
  } catch (err) {
    error.textContent = err.message;
  }
});

$("#pay-button").addEventListener("click", async () => {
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

// --- Init: demo crew prefilled so the first invoice takes seconds to create.

addRecipientRow({ name: "You — developer", address: "demo-you", percent: 70 });
addRecipientRow({ name: "Designer", address: "demo-designer", percent: 20 });
addRecipientRow({ name: "Writer", address: "demo-writer", percent: 10 });
$("#title").value = "Website job";
$("#amount").value = "100";
updateSummary();
renderInvoices();

if (location.hash.startsWith("#invoice=")) {
  try {
    showPayment(decodeInvoice(location.hash.slice("#invoice=".length)), { scroll: true });
  } catch {
    // A malformed link just lands on the normal page.
  }
}
