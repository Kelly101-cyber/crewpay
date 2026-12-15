// Phone-wallet signing via WalletConnect v2 (Varial mobile app).
//
// Varial mobile connects to dApps over WalletConnect on stellar:testnet
// and implements stellar_signXDR (sign only; CrewPay submits the signed
// transaction itself, same as the extension path):
//   https://docs.walletconnect.com/wallets/chains/stellar
//   https://help.varialwallet.com/article/y848tzczm2-how-do-i-connect-to-dapps
// WalletConnect requires a Reown project ID (free, from
// https://cloud.reown.com) — see WALLETCONNECT_PROJECT_ID in config.js.
// Signing always happens inside the Varial app; this code never sees a
// seed phrase or private key. Testnet only.

import {
  WALLETCONNECT_PROJECT_ID,
  WALLETCONNECT_SIGN_CLIENT_FALLBACK_URL,
  WALLETCONNECT_SIGN_CLIENT_URL,
} from "./config.js";

export const WC_CHAIN_ID = "stellar:testnet";

let clientPromise = null;

function withTimeout(promise, ms, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms)),
  ]);
}
let activeSession = null; // { topic, address }

export function phoneWalletConfigured() {
  return Boolean(WALLETCONNECT_PROJECT_ID);
}

async function importSignClient() {
  try {
    return await import(WALLETCONNECT_SIGN_CLIENT_URL);
  } catch (primaryErr) {
    try {
      return await import(WALLETCONNECT_SIGN_CLIENT_FALLBACK_URL);
    } catch (fallbackErr) {
      throw new Error(
        "Couldn't load WalletConnect from either CDN. Check your " +
        `internet connection and try again. (${primaryErr.message}; ` +
        `${fallbackErr.message})`,
      );
    }
  }
}

async function loadClient(onStage) {
  if (!phoneWalletConfigured()) {
    throw new Error(
      "Phone-wallet connect isn't switched on yet: CrewPay needs a free " +
      "WalletConnect project ID (see src/config.js). Desktop users can " +
      "use Connect Freighter, and demo mode works for everyone.",
    );
  }
  if (!clientPromise) {
    clientPromise = (async () => {
      onStage?.("loading");
      const mod = await importSignClient();
      const SignClient = mod.default ?? mod.SignClient;
      onStage?.("relay");
      const client = await SignClient.init({
        projectId: WALLETCONNECT_PROJECT_ID,
        metadata: {
          name: "CrewPay",
          description:
            "Invoice links that auto-split a Stellar testnet payment " +
            "between collaborators.",
          url: location.origin,
          icons: [],
        },
      });
      client.on("session_delete", ({ topic }) => {
        if (activeSession?.topic === topic) activeSession = null;
      });
      return client;
    })().catch((err) => {
      clientPromise = null;
      throw err.message?.startsWith("Couldn't load WalletConnect")
        ? err
        : new Error(
          "Couldn't start WalletConnect. Check your internet connection " +
          `and try again. (${err.message})`,
        );
    });
  }
  const pending = clientPromise;
  try {
    return await withTimeout(pending, 20000,
      "WalletConnect is taking too long to load. Check your internet " +
      "connection, then refresh and try again. If it keeps happening, " +
      "the site domain may need allowlisting in the Reown project.");
  } catch (err) {
    // Don't keep a hung attempt around: the next tap must retry fresh
    // instead of waiting on the same stuck promise again.
    if (clientPromise === pending) clientPromise = null;
    throw err;
  }
}

function sessionAddress(session) {
  const accounts = session?.namespaces?.stellar?.accounts ?? [];
  const testnet = accounts.find((a) => a.startsWith(`${WC_CHAIN_ID}:`));
  return testnet ? testnet.slice(WC_CHAIN_ID.length + 1) : null;
}

/**
 * Restore a previous WalletConnect session (the sign client persists
 * sessions in localStorage). Returns { address, kind: "phone" } or null.
 */
export async function restorePhoneWallet() {
  if (!phoneWalletConfigured()) return null;
  try {
    const client = await loadClient();
    for (const session of client.session.getAll()) {
      const address = sessionAddress(session);
      if (address) {
        activeSession = { topic: session.topic, address };
        return { address, kind: "phone" };
      }
    }
  } catch {
    // A failed restore just means the user connects again manually.
  }
  return null;
}

/**
 * Pair with Varial mobile. `onPairingUri(uri)` is called with the wc:
 * pairing URI so the UI can offer an "Open in Varial" deep link and a
 * copy-the-code fallback (same-phone pairing: you can't scan your own
 * screen). Resolves to { address, kind: "phone" } once approved.
 */
export async function connectPhoneWallet(onPairingUri, onStage) {
  // One load only: check for an existing session on the same client
  // instead of restoring first (which used to stack a second full
  // timeout wait before pairing even started).
  const client = await loadClient(onStage);
  for (const session of client.session.getAll()) {
    const address = sessionAddress(session);
    if (address) {
      activeSession = { topic: session.topic, address };
      return { address, kind: "phone" };
    }
  }

  onStage?.("pairing");
  const { uri, approval } = await withTimeout(client.connect({
    requiredNamespaces: {
      stellar: {
        chains: [WC_CHAIN_ID],
        methods: ["stellar_signXDR"],
        events: ["accountsChanged", "chainChanged"],
      },
    },
  }), 20000,
    "Couldn't reach the WalletConnect relay. Check your internet " +
    "connection, then refresh and try again. If it keeps happening, " +
    "the site domain may need allowlisting in the Reown project.");
  if (uri && onPairingUri) onPairingUri(uri);

  let session;
  try {
    session = await approval();
  } catch (err) {
    throw new Error(
      "The phone-wallet connection wasn't approved. Open Varial, make " +
      "sure it's set to Test Net, and try connecting again. " +
      `(${err.message ?? err})`,
    );
  }
  const address = sessionAddress(session);
  if (!address) {
    throw new Error(
      "Varial connected but didn't share a testnet account. Switch " +
      "Varial to Test Net, disconnect CrewPay in the app, and reconnect.",
    );
  }
  activeSession = { topic: session.topic, address };
  return { address, kind: "phone" };
}

/** Deep link that opens Varial with the pairing URI (best effort). */
export function varialPairingLink(uri) {
  return `freighterwallet://wc?uri=${encodeURIComponent(uri)}`;
}

/**
 * Ask Varial mobile to sign a transaction XDR (stellar_signXDR).
 * Returns the signed XDR. The user approves inside the Varial app, so
 * the UI should tell them to switch to it.
 */
export async function signXdrWithPhoneWallet(xdr, address) {
  if (!activeSession) {
    const restored = await restorePhoneWallet();
    if (!restored) {
      throw new Error(
        "Your phone wallet isn't connected anymore. Tap Connect wallet " +
        "wallet and approve in Varial, then try again.",
      );
    }
  }
  if (activeSession.address !== address) {
    throw new Error(
      "The connected phone wallet account doesn't match this payment. " +
      "Reconnect with the right account in Varial and try again.",
    );
  }
  const client = await loadClient();
  let result;
  try {
    result = await client.request({
      topic: activeSession.topic,
      chainId: WC_CHAIN_ID,
      request: {
        method: "stellar_signXDR",
        params: {
          xdr,
          chain: WC_CHAIN_ID,
          account: `${WC_CHAIN_ID}:${address}`,
        },
      },
    });
  } catch (err) {
    const text = String(err?.message ?? err).toLowerCase();
    if (text.includes("reject") || text.includes("declined")) {
      throw new Error(
        "You cancelled the signature in Varial, so nothing was sent. " +
        "Tap the button again when you're ready to approve.",
      );
    }
    throw new Error(
      "Varial didn't sign the transaction. Make sure the app is set to " +
      `Test Net and try again. (${err?.message ?? err})`,
    );
  }
  const signedXdr = result?.signedXDR ?? result?.signedTxXdr;
  if (!signedXdr) {
    throw new Error("Varial returned an empty signature. Nothing was sent — please try again.");
  }
  return signedXdr;
}
