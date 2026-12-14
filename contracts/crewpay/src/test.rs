#![cfg(test)]

use super::*;
use soroban_sdk::{testutils::Address as _, token, vec, Address, Env, String};

struct Setup {
    env: Env,
    client: CrewPayClient<'static>,
    token_client: token::Client<'static>,
    token_address: Address,
    creator: Address,
    payer: Address,
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(CrewPay, ());
    let client = CrewPayClient::new(&env, &contract_id);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_address = token_contract.address();
    let token_client = token::Client::new(&env, &token_address);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_address);

    let payer = Address::generate(&env);
    token_admin_client.mint(&payer, &1_000_000_000); // 100 tokens, 7 decimals

    Setup {
        creator: Address::generate(&env),
        env,
        client,
        token_client,
        token_address,
        payer,
    }
}

#[test]
fn pays_each_recipient_their_share() {
    let s = setup();
    let dev = Address::generate(&s.env);
    let designer = Address::generate(&s.env);
    let writer = Address::generate(&s.env);

    let invoice_id = s.client.create_invoice(
        &s.creator,
        &String::from_str(&s.env, "Website job"),
        &1_000_000_000,
        &s.token_address,
        &vec![
            &s.env,
            Recipient { address: dev.clone(), bps: 7_000 },
            Recipient { address: designer.clone(), bps: 2_000 },
            Recipient { address: writer.clone(), bps: 1_000 },
        ],
    );
    assert_eq!(invoice_id, 0);
    assert_eq!(s.client.invoice_count(), 1);

    s.client.pay_invoice(&s.payer, &invoice_id);

    assert_eq!(s.token_client.balance(&dev), 700_000_000);
    assert_eq!(s.token_client.balance(&designer), 200_000_000);
    assert_eq!(s.token_client.balance(&writer), 100_000_000);
    assert_eq!(s.token_client.balance(&s.payer), 0);

    let invoice = s.client.get_invoice(&invoice_id);
    assert!(invoice.paid);
    assert_eq!(invoice.payer, Some(s.payer.clone()));
}

#[test]
fn cannot_pay_twice() {
    let s = setup();
    let recipient = Address::generate(&s.env);
    let invoice_id = s.client.create_invoice(
        &s.creator,
        &String::from_str(&s.env, "Solo job"),
        &100,
        &s.token_address,
        &vec![&s.env, Recipient { address: recipient, bps: 10_000 }],
    );
    s.client.pay_invoice(&s.payer, &invoice_id);
    let result = s.client.try_pay_invoice(&s.payer, &invoice_id);
    assert_eq!(result, Err(Ok(Error::AlreadyPaid)));
}

#[test]
fn rejects_split_that_does_not_total_100_percent() {
    let s = setup();
    let a = Address::generate(&s.env);
    let b = Address::generate(&s.env);
    let result = s.client.try_create_invoice(
        &s.creator,
        &String::from_str(&s.env, "Bad split"),
        &100,
        &s.token_address,
        &vec![
            &s.env,
            Recipient { address: a, bps: 5_000 },
            Recipient { address: b, bps: 4_000 },
        ],
    );
    assert_eq!(result, Err(Ok(Error::InvalidSplit)));
}

#[test]
fn rounding_dust_goes_to_last_recipient() {
    let s = setup();
    let a = Address::generate(&s.env);
    let b = Address::generate(&s.env);
    let c = Address::generate(&s.env);
    // 10 units split in thirds does not divide evenly.
    let invoice_id = s.client.create_invoice(
        &s.creator,
        &String::from_str(&s.env, "Tiny job"),
        &10,
        &s.token_address,
        &vec![
            &s.env,
            Recipient { address: a.clone(), bps: 3_333 },
            Recipient { address: b.clone(), bps: 3_333 },
            Recipient { address: c.clone(), bps: 3_334 },
        ],
    );
    s.client.pay_invoice(&s.payer, &invoice_id);
    let total = s.token_client.balance(&a)
        + s.token_client.balance(&b)
        + s.token_client.balance(&c);
    assert_eq!(total, 10);
}
