#![no_std]

//! CrewPay: invoice links that auto-split a Stellar token payment.
//!
//! A creator registers an invoice on-chain: a total amount, the token to
//! pay in (e.g. the USDC Stellar Asset Contract), and 1-10 recipients with
//! percentage shares in basis points (10_000 = 100%). When a payer calls
//! `pay_invoice`, the contract transfers each recipient their share directly
//! from the payer in a single atomic transaction, so nobody has to trust
//! one person to forward everyone else's money.
//!
//! Shares are floored integer divisions; leftover dust goes to the last
//! recipient so payouts always sum to exactly the invoice total. The web
//! UI uses the same rule, so its preview matches on-chain payouts.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env,
    String, Vec,
};

const BPS_TOTAL: u32 = 10_000;
const MAX_RECIPIENTS: u32 = 10;
// Keep invoice entries alive well past the hackathon judging window.
const TTL_THRESHOLD: u32 = 500_000;
const TTL_EXTEND_TO: u32 = 1_000_000;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    InvalidRecipients = 2,
    InvalidSplit = 3,
    InvoiceNotFound = 4,
    AlreadyPaid = 5,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Recipient {
    pub address: Address,
    /// Share in basis points: 7_000 = 70%.
    pub bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Invoice {
    pub creator: Address,
    pub title: String,
    /// Total in the token's smallest unit (7 decimals for Stellar assets).
    pub amount: i128,
    /// Token contract address, e.g. the USDC Stellar Asset Contract.
    pub token: Address,
    pub recipients: Vec<Recipient>,
    pub paid: bool,
    pub payer: Option<Address>,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    NextId,
    Invoice(u64),
}

#[contractevent]
pub struct InvoiceCreated {
    #[topic]
    pub invoice_id: u64,
    pub creator: Address,
    pub amount: i128,
}

#[contractevent]
pub struct InvoicePaid {
    #[topic]
    pub invoice_id: u64,
    pub payer: Address,
    pub amount: i128,
}

#[contract]
pub struct CrewPay;

#[contractimpl]
impl CrewPay {
    /// Register a new invoice and return its id. The creator must authorize.
    pub fn create_invoice(
        env: Env,
        creator: Address,
        title: String,
        amount: i128,
        token: Address,
        recipients: Vec<Recipient>,
    ) -> Result<u64, Error> {
        creator.require_auth();

        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if recipients.is_empty() || recipients.len() > MAX_RECIPIENTS {
            return Err(Error::InvalidRecipients);
        }

        let mut total_bps: u32 = 0;
        for (index, recipient) in recipients.iter().enumerate() {
            if recipient.bps == 0 || recipient.bps > BPS_TOTAL {
                return Err(Error::InvalidSplit);
            }
            total_bps += recipient.bps;
            // Reject duplicate recipients so the split stays unambiguous.
            for other in recipients.iter().skip(index + 1) {
                if other.address == recipient.address {
                    return Err(Error::InvalidRecipients);
                }
            }
        }
        if total_bps != BPS_TOTAL {
            return Err(Error::InvalidSplit);
        }

        let invoice_id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextId)
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(&DataKey::NextId, &(invoice_id + 1));

        let invoice = Invoice {
            creator: creator.clone(),
            title,
            amount,
            token,
            recipients,
            paid: false,
            payer: None,
        };
        let key = DataKey::Invoice(invoice_id);
        env.storage().persistent().set(&key, &invoice);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);

        InvoiceCreated {
            invoice_id,
            creator,
            amount,
        }
        .publish(&env);

        Ok(invoice_id)
    }

    /// Pay an invoice: each recipient receives their share directly from
    /// the payer, atomically. The payer must authorize the transfers.
    pub fn pay_invoice(env: Env, payer: Address, invoice_id: u64) -> Result<(), Error> {
        payer.require_auth();

        let key = DataKey::Invoice(invoice_id);
        let mut invoice: Invoice = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(Error::InvoiceNotFound)?;
        if invoice.paid {
            return Err(Error::AlreadyPaid);
        }

        // Mark paid first; if any transfer fails the whole transaction
        // reverts, so the invoice can never be half-paid.
        invoice.paid = true;
        invoice.payer = Some(payer.clone());
        env.storage().persistent().set(&key, &invoice);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);

        let token_client = token::Client::new(&env, &invoice.token);
        let recipient_count = invoice.recipients.len();
        let mut allocated: i128 = 0;
        for (index, recipient) in invoice.recipients.iter().enumerate() {
            let share = if index as u32 == recipient_count - 1 {
                // Last recipient absorbs rounding dust.
                invoice.amount - allocated
            } else {
                invoice.amount * recipient.bps as i128 / BPS_TOTAL as i128
            };
            allocated += share;
            if share > 0 {
                token_client.transfer(&payer, &recipient.address, &share);
            }
        }

        InvoicePaid {
            invoice_id,
            payer,
            amount: invoice.amount,
        }
        .publish(&env);

        Ok(())
    }

    pub fn get_invoice(env: Env, invoice_id: u64) -> Result<Invoice, Error> {
        env.storage()
            .persistent()
            .get(&DataKey::Invoice(invoice_id))
            .ok_or(Error::InvoiceNotFound)
    }

    pub fn invoice_count(env: Env) -> u64 {
        env.storage()
            .instance()
            .get(&DataKey::NextId)
            .unwrap_or(0)
    }
}

mod test;
