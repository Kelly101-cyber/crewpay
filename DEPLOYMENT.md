# CrewPay deployment

- **Network:** Stellar testnet (`Test SDF Network ; September 2015`) — testnet only, no real funds
- **Contract ID:** `CDV33GDJ7U6PIQ536PY7JUNHKAZEIG76VJBOQKBUYCPYW45H2OPJYKOS`
- **Contract alias:** `crewpay`
- **Deployer public address:** `GBJOJRFTOOFYR22U5VK6S7K5BW5TINCMJ4BO65A5B2BNKPU7W7NQ25BI`
- **Date deployed:** 14 December 2026
- **Wasm hash:** `c54b88df561d4b9262128c28511933a08654f013436eda3841bb104a3b5914ef`
- **Upload transaction:** `e9b7065ed159fc0b85e5bca8a151030725a3e91a21a1bffa6106d7c8ba704fa2`
- **Deploy transaction:** `ecbb86b080057cf0aff03b5acaba61569eaf71e167e6aaa8d4ee33d71bd6935b`
- **Explorer:** https://lab.stellar.org/r/testnet/contract/CDV33GDJ7U6PIQ536PY7JUNHKAZEIG76VJBOQKBUYCPYW45H2OPJYKOS

## Verification

Invoked `invoice_count` on the deployed contract immediately after
deployment; it returned `0` (no invoices created yet), confirming the
contract is live and responding on testnet.

## How to invoke

Read-only check (simulation, no transaction sent):

```bash
stellar contract invoke \
  --id CDV33GDJ7U6PIQ536PY7JUNHKAZEIG76VJBOQKBUYCPYW45H2OPJYKOS \
  --source-account <your-testnet-identity> \
  --network testnet \
  -- invoice_count
```

List all contract functions:

```bash
stellar contract invoke \
  --id CDV33GDJ7U6PIQ536PY7JUNHKAZEIG76VJBOQKBUYCPYW45H2OPJYKOS \
  --source-account <your-testnet-identity> \
  --network testnet \
  -- -h
```

The contract exposes `create_invoice`, `pay_invoice`, `get_invoice`, and
`invoice_count`. See `contracts/crewpay/src/lib.rs` for arguments and
semantics.

## Redeploying

```bash
stellar contract build
stellar keys generate crewpay-deployer --network testnet --fund
stellar contract deploy \
  --wasm target/wasm32v1-none/release/crewpay.wasm \
  --source-account crewpay-deployer \
  --network testnet \
  --alias crewpay
```

Note: the deployer identity's secret is stored only in the local Stellar
CLI config (`~/.config/stellar/identity/`) and is never committed to this
repository.
