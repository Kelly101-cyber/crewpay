// Freighter (now Varial) wallet + Soroban contract calls on Stellar testnet.
//
// Signing always happens inside the wallet extension — this code never sees
// a seed phrase or private key. The Stellar SDK and Freighter API are loaded
// lazily from pinned CDN builds so demo mode works even if the CDN is down.
//
// Contract invocation follows the official Stellar docs flow:
// build tx -> rpc prepareTransaction (simulate + assemble) -> Freighter
// signTransaction -> rpc sendTransaction -> poll getTransaction.
//   https://developers.stellar.org/docs/build/guides/freighter/prompt-to-sign-tx
//   https://developers.stellar.org/docs/build/guides/transactions/simulateTransaction-Deep-Dive

import {
  NETWORK_PASSPHRASE,
  RPC_URL,
  HORIZON_URL,
  CREWPAY_CONTRACT_ID,
  USDC_ISSUER,
  USDC_CONTRACT_ID,
  STELLAR_SDK_URL,
  FREIGHTER_API_URL,
} from "./config.js";
import {
  connectPhoneWallet,
  restorePhoneWallet,
  signXdrWithPhoneWallet,
} from "./walletconnect.js";

export { varialPairingLink } from "./walletconnect.js";

let libsPromise = null;

function loadLibs() {
  if (!libsPromise) {
    libsPromise = Promise.all([
      import(STELLAR_SDK_URL),
      // Extension API is optional: phone-wallet users don't need it.
      import(FREIGHTER_API_URL).catch(() => null),
    ]).then(([sdk, freighterModule]) => ({
      sdk,
      // The CDN bundle exposes the API as the default export; the npm
      // package also has named exports. Support both shapes.
      freighter: freighterModule
        ? (freighterModule.default ?? freighterModule)
        : null,
    })).catch((err) => {
      libsPromise = null; // allow retry after a transient CDN failure
      throw new Error(
        "Couldn't load the Stellar libraries from the CDN. Check your " +
        `internet connection and try again. (${err.message})`,
      );
    });
  }
  return libsPromise;
}

/** Turn wallet/RPC/contract errors into plain-English messages. */
export function friendlyError(err) {
  const raw = String(err?.message ?? err ?? "");
  const text = raw.toLowerCase();

  if (text.includes("user declined") || text.includes("user rejected") ||
      text.includes("rejected") && text.includes("sign")) {
    return "You cancelled the signature in your wallet, so nothing was sent. " +
      "Tap the button again when you're ready to approve.";
  }
  if (text.includes("trustline") || text.includes("trust line") ||
      text.includes("no trust")) {
    return "Someone in this payment doesn't have a USDC trustline yet. " +
      "A trustline is how a Stellar account says \"I accept USDC\" — the " +
      "payer and every recipient need one for testnet USDC before paying.";
  }
  if (text.includes("insufficient") || text.includes("balance") ||
      text.includes("underfunded")) {
    return "Not enough balance. The payer needs enough testnet USDC to cover " +
      "the invoice, plus a little testnet XLM for network fees.";
  }
  if (text.includes("account not found") || text.includes("not found") &&
      text.includes("account")) {
    return "That Stellar account doesn't exist on testnet yet. Fund it with " +
      "testnet XLM first (Freighter can do this from its testnet screen).";
  }
  if (text.includes("already") && text.includes("paid")) {
    return "This invoice has already been paid on-chain, so it can't be paid again.";
  }
  if (text.includes("fetch") || text.includes("network") ||
      text.includes("timeout") || text.includes("rpc")) {
    return "Couldn't reach the Stellar testnet network. Check your internet " +
      "connection and try again in a moment.";
  }
  return raw || "Something went wrong. Please try again.";
}

/**
 * Connect a wallet on testnet. kind "extension" = Freighter/Varial
 * browser extension (desktop); kind "phone" = Varial mobile app over
 * WalletConnect, with onPairingUri(uri) for the same-phone deep link /
 * copy-code UI. Returns { address, kind }.
 */
export async function connectWallet(kind = "extension", onPairingUri, onStage) {
  if (kind === "phone") return connectPhoneWallet(onPairingUri, onStage);
  return connectExtensionWallet();
}

/**
 * Lightweight check: is the Freighter extension present in this browser?
 * Loads only the small freighter-api bundle (not the Stellar SDK) and
 * asks it — the same postMessage probe the library itself uses, so a
 * mobile browser running the extension (e.g. Mises) is detected even
 * when it doesn't set window.freighter. Resolves false on any failure
 * or after a short timeout; never throws.
 */
export async function probeExtension(timeoutMs = 2000) {
  try {
    const mod = await import(FREIGHTER_API_URL);
    const freighter = mod.default ?? mod;
    const result = await Promise.race([
      freighter.isConnected(),
      new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    return Boolean(result?.isConnected);
  } catch {
    return false;
  }
}

/** Restore a persisted phone-wallet session, if any. */
export async function restoreWallet() {
  return restorePhoneWallet();
}

async function connectExtensionWallet() {
  const { freighter } = await loadLibs();
  if (!freighter) {
    throw new Error(
      "Couldn't load the Freighter extension library. Check your " +
      "internet connection, then tap Connect Freighter again.",
    );
  }

  const connected = await freighter.isConnected().catch(() => ({ isConnected: false }));
  if (!connected.isConnected) {
    throw new Error(
      "Freighter doesn't seem to be installed in this browser. Install " +
      "the extension, create a wallet, switch it to Test Net, then tap " +
      "Connect Freighter again.",
    );
  }

  const access = await freighter.requestAccess();
  if (access.error || !access.address) {
    throw new Error(friendlyError(access.error?.message ?? "Freighter didn't share an address."));
  }

  const network = await freighter.getNetwork();
  if (network.error) {
    throw new Error(friendlyError(network.error.message));
  }
  if (network.networkPassphrase !== NETWORK_PASSPHRASE) {
    throw new Error(
      `Freighter is on the wrong network (${network.network || "unknown"}). ` +
      "CrewPay runs on Stellar Testnet only — open Freighter, " +
      "go to Settings → Network, choose Test Net, then connect again.",
    );
  }

  return { address: access.address, kind: "extension" };
}

async function assertStillOnTestnet(freighter) {
  const network = await freighter.getNetwork();
  if (network.error || network.networkPassphrase !== NETWORK_PASSPHRASE) {
    throw new Error(
      "Freighter is no longer on Stellar Testnet. Switch it back to " +
      "Test Net (Settings → Network) and try again. Nothing was sent.",
    );
  }
}

/**
 * Check (via Horizon) that the payer can cover `amountUnits` of testnet
 * USDC and that every G-address recipient has a USDC trustline.
 * Contract (C…) recipients don't need trustlines.
 */
export async function checkUsdcReadiness({ payer, recipients, amountUnits }) {
  async function accountBalances(address) {
    let response;
    try {
      response = await fetch(`${HORIZON_URL}/accounts/${address}`);
    } catch {
      throw new Error("Couldn't reach Stellar testnet to check balances. Check your connection and try again.");
    }
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error("Stellar testnet returned an error while checking balances. Try again in a moment.");
    }
    const account = await response.json();
    return account.balances ?? [];
  }

  function usdcBalance(balances) {
    const entry = balances.find(
      (b) => b.asset_code === "USDC" && b.asset_issuer === USDC_ISSUER,
    );
    return entry ? entry.balance : null;
  }

  const payerBalances = await accountBalances(payer);
  if (payerBalances === null) {
    throw new Error(
      "Your wallet account doesn't exist on testnet yet. Fund it with " +
      "testnet XLM first, then add a USDC trustline and get testnet USDC.",
    );
  }
  const payerUsdc = usdcBalance(payerBalances);
  if (payerUsdc === null) {
    throw new Error(
      "Your wallet doesn't have a testnet USDC trustline yet. Add USDC " +
      `(issuer ${USDC_ISSUER.slice(0, 6)}…) in your wallet, get some testnet ` +
      "USDC from Circle's faucet, then try paying again.",
    );
  }
  // Horizon balances are decimal strings with 7 places, same as our units.
  const [whole, fraction = ""] = payerUsdc.split(".");
  const payerUnits = BigInt(whole) * 10_000_000n +
    BigInt(fraction.padEnd(7, "0").slice(0, 7) || "0");
  if (payerUnits < BigInt(amountUnits)) {
    throw new Error(
      `Your wallet has ${payerUsdc} testnet USDC, which isn't enough for ` +
      "this invoice. Top up from Circle's testnet faucet and try again.",
    );
  }

  for (const recipient of recipients) {
    if (!recipient.address.startsWith("G")) continue;
    const balances = await accountBalances(recipient.address);
    if (balances === null || usdcBalance(balances) === null) {
      throw new Error(
        `${recipient.name} (${recipient.address.slice(0, 6)}…) can't receive ` +
        "testnet USDC yet — their account needs funding and a USDC " +
        "trustline first. Nothing was sent.",
      );
    }
  }
}

/**
 * Invoke a CrewPay contract function with Freighter signing.
 * `buildArgs(sdk)` returns the ScVal argument array.
 * Resolves to { txHash, returnValue } once the tx succeeds on testnet.
 */
async function invokeContract({ wallet, method, buildArgs }) {
  const source = wallet.address;
  const { sdk, freighter } = await loadLibs();
  if (wallet.kind !== "phone") await assertStillOnTestnet(freighter);

  const server = new sdk.rpc.Server(RPC_URL);
  const contract = new sdk.Contract(CREWPAY_CONTRACT_ID);

  let account;
  try {
    account = await server.getAccount(source);
  } catch (err) {
    throw new Error(friendlyError(err));
  }

  const tx = new sdk.TransactionBuilder(account, {
    fee: sdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...buildArgs(sdk)))
    .setTimeout(300)
    .build();

  // Simulate + assemble (footprint, auth, resource fee) in one step.
  let prepared;
  try {
    prepared = await server.prepareTransaction(tx);
  } catch (err) {
    throw new Error(friendlyError(err));
  }

  let signedXdr;
  if (wallet.kind === "phone") {
    // Varial mobile signs over WalletConnect; CrewPay submits, exactly
    // like the extension path.
    signedXdr = await signXdrWithPhoneWallet(prepared.toXDR(), source);
  } else {
    const signed = await freighter.signTransaction(prepared.toXDR(), {
      networkPassphrase: NETWORK_PASSPHRASE,
      address: source,
    });
    if (signed.error || !signed.signedTxXdr) {
      throw new Error(friendlyError(signed.error?.message ?? "Signing was cancelled."));
    }
    signedXdr = signed.signedTxXdr;
  }

  const signedTx = sdk.TransactionBuilder.fromXDR(
    signedXdr,
    NETWORK_PASSPHRASE,
  );

  let sendResponse;
  try {
    sendResponse = await server.sendTransaction(signedTx);
  } catch (err) {
    throw new Error(friendlyError(err));
  }
  if (sendResponse.status === "ERROR") {
    throw new Error(
      "Stellar testnet rejected the transaction. This usually means a " +
      "missing USDC trustline or not enough balance for fees.",
    );
  }
  if (sendResponse.status === "TRY_AGAIN_LATER") {
    throw new Error("Stellar testnet is busy right now. Wait a few seconds and try again.");
  }

  // Poll until the transaction lands (or fails).
  const hash = sendResponse.hash;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = await server.getTransaction(hash).catch(() => null);
    if (result?.status === "SUCCESS") {
      return {
        txHash: hash,
        returnValue: result.returnValue
          ? sdk.scValToNative(result.returnValue)
          : undefined,
      };
    }
    if (result?.status === "FAILED") {
      throw new Error(
        "The transaction failed on testnet. Common causes: missing USDC " +
        "trustline, not enough USDC/XLM balance, or the invoice was " +
        "already paid. No money moved.",
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(
    `The transaction was submitted (hash ${hash}) but hasn't confirmed ` +
    "yet. Check it on Stellar Expert before trying again, so you don't pay twice.",
  );
}

function recipientScVal(sdk, recipient) {
  // Soroban #[contracttype] structs encode as a map with symbol keys,
  // sorted by key: "address" before "bps".
  return sdk.xdr.ScVal.scvMap([
    new sdk.xdr.ScMapEntry({
      key: sdk.nativeToScVal("address", { type: "symbol" }),
      val: new sdk.Address(recipient.address).toScVal(),
    }),
    new sdk.xdr.ScMapEntry({
      key: sdk.nativeToScVal("bps", { type: "symbol" }),
      val: sdk.nativeToScVal(recipient.bps, { type: "u32" }),
    }),
  ]);
}

/** Create an invoice on-chain. Returns { invoiceId, txHash }. */
export async function createInvoiceOnChain({ wallet, title, amountUnits, recipients }) {
  const creator = wallet.address;
  const { txHash, returnValue } = await invokeContract({
    wallet,
    method: "create_invoice",
    buildArgs: (sdk) => [
      new sdk.Address(creator).toScVal(),
      sdk.nativeToScVal(title, { type: "string" }),
      sdk.nativeToScVal(BigInt(amountUnits), { type: "i128" }),
      new sdk.Address(USDC_CONTRACT_ID).toScVal(),
      sdk.xdr.ScVal.scvVec(recipients.map((r) => recipientScVal(sdk, r))),
    ],
  });
  if (returnValue === undefined) {
    throw new Error(
      `The invoice transaction succeeded (hash ${txHash}) but the contract ` +
      "didn't return an invoice id. Check the transaction on Stellar Expert.",
    );
  }
  return { invoiceId: String(returnValue), txHash };
}

/** Pay an on-chain invoice. Returns { txHash }. */
export async function payInvoiceOnChain({ wallet, invoiceId, recipients, amountUnits }) {
  const payer = wallet.address;
  await checkUsdcReadiness({ payer, recipients, amountUnits });
  const { txHash } = await invokeContract({
    wallet,
    method: "pay_invoice",
    buildArgs: (sdk) => [
      new sdk.Address(payer).toScVal(),
      sdk.nativeToScVal(BigInt(invoiceId), { type: "u64" }),
    ],
  });
  return { txHash };
}
