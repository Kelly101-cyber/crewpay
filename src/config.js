// CrewPay network configuration. Testnet only — never point this at mainnet
// without a security audit.

export const NETWORK_PASSPHRASE = "Test SDF Network ; September 2015";
export const RPC_URL = "https://soroban-testnet.stellar.org";
export const HORIZON_URL = "https://horizon-testnet.stellar.org";

// Deployed CrewPay contract on Stellar testnet (see DEPLOYMENT.md).
export const CREWPAY_CONTRACT_ID =
  "CDV33GDJ7U6PIQ536PY7JUNHKAZEIG76VJBOQKBUYCPYW45H2OPJYKOS";

// Circle USDC on Stellar testnet.
// Classic asset issuer (used for trustlines):
//   USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
// Stellar Asset Contract (SEP-41) address below is what the CrewPay
// contract transfers through. Verified against the official Stellar
// developer docs, "x402 on Stellar" (Testnet USDC table) and
// "Cross-Chain USDC Transfers with CCTP" (USDC SAC addresses table):
//   https://developers.stellar.org/docs/build/agentic-payments/x402
//   https://developers.stellar.org/docs/tokens/cross-chain-transfers
export const USDC_ISSUER =
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
export const USDC_CONTRACT_ID =
  "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

// Pinned CDN builds (jsDelivr "+esm" bundles) so the site keeps its
// no-build-step setup. Loaded lazily via dynamic import, so demo mode
// still works if the CDN is unreachable.
// Note: Freighter was renamed Varial and @stellar/freighter-api's successor
// is @stellar/varial-sdk, but the official docs say dapps already using
// @stellar/freighter-api keep working:
//   https://developers.stellar.org/docs/build/guides/freighter/prompt-to-sign-tx
export const STELLAR_SDK_URL =
  "https://cdn.jsdelivr.net/npm/@stellar/stellar-sdk@17.5.0/+esm";
export const FREIGHTER_API_URL =
  "https://cdn.jsdelivr.net/npm/@stellar/freighter-api@6.0.1/+esm";

// Phone-wallet path: Varial mobile signs over WalletConnect v2
// (stellar:testnet, stellar_signXDR). WalletConnect requires a Reown
// project ID: sign up free at https://cloud.reown.com, create a project
// named CrewPay, allowlist the site's domain, and paste the project ID
// below. A project ID is a public client identifier, not a secret.
// Until it is set, "Connect wallet" explains that it isn't
// switched on yet; the desktop extension path is unaffected.
export const WALLETCONNECT_PROJECT_ID = "98e78958f3b90e5292c34b9ce4cefcbe";
export const WALLETCONNECT_SIGN_CLIENT_URL =
  "https://cdn.jsdelivr.net/npm/@walletconnect/sign-client@2.26.1/+esm";
// Fallback CDN for the same pinned version, tried automatically if the
// primary CDN can't be reached (some mobile networks block or stall it).
export const WALLETCONNECT_SIGN_CLIENT_FALLBACK_URL =
  "https://esm.sh/@walletconnect/sign-client@2.26.1";

export function txExplorerUrl(txHash) {
  return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
}

export function contractExplorerUrl() {
  return `https://lab.stellar.org/r/testnet/contract/${CREWPAY_CONTRACT_ID}`;
}
