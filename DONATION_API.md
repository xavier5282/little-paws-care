# Donation API contract and setup

The donation experience is served by the included Node.js API and PostgreSQL database. The browser does not store submissions or include payment credentials/account numbers. Deploy the site and API on the same origin behind HTTPS.

## Run locally

1. Install Node.js 22.9+ and PostgreSQL.
2. Copy `.env.example` to `.env`, then set `DATABASE_URL` and generate separate random values for `ADMIN_API_TOKEN`, `DONATION_HASH_KEY`, and `DONATION_ENCRYPTION_KEY`. The encryption key must be 64 hexadecimal characters.
3. Keep `.env` out of source control and restrict access to the database and backup files. Back up the encryption key securely; encrypted donor data cannot be recovered without it.
4. Run `npm install`, `npm run migrate`, and `npm start`. The migration enables bKash Send Money to `01601103327` unless a bKash setting already exists. Confirm the receiving number is correct and controlled by your campaign before accepting donations.

Generate a 32-byte hexadecimal value with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Use the generated value for the encryption key and separate generated values for the hash/admin secrets. Set `DATABASE_SSL=true` when the PostgreSQL host requires TLS. Set `TRUST_PROXY=true` only when the app is behind one trusted reverse proxy. Terminate public HTTPS at the hosting platform or reverse proxy.

The admin API uses a server-only bearer token in `ADMIN_API_TOKEN`. Configure the minimum and public receiving instructions with authenticated `PUT /api/admin/settings/minimum-amount` and `PUT /api/admin/payment-methods/:id`; do not put that token in the frontend. The seeded bKash setting can be changed through the admin endpoint.

## Public payment configuration

`GET /api/donations/config` returns only active, public receiving instructions:

```json
{
  "minimumAmount": 50,
  "methods": [
    {
      "id": "bkash",
      "active": true,
      "type": "manual",
      "action": "send_money",
      "recipient": "ADMIN_CONFIGURED_OFFICIAL_NUMBER",
      "instructions": {
        "en": ["Use the verified recipient account shown above."],
        "bn": ["উপরে দেখানো যাচাইকৃত অ্যাকাউন্ট ব্যবহার করুন।"]
      }
    }
  ]
}
```

`id` is one of `bkash`, `nagad`, `rocket`, `upay`, `card`, or `bank`. Manual methods must have `type: "manual"`, an allowed action (`send_money` or `bank_transfer`), and a configured public `recipient`. Confirm recipient ownership before accepting donations. Do not return secrets, API keys, PINs, OTPs, or private admin data. Inactive and unsupported methods are shown as unavailable.

## Submit for admin verification

`POST /api/donations` accepts JSON:

```json
{
  "donorName": "Optional name or null",
  "mobile": "01XXXXXXXXX",
  "amount": 100,
  "method": "bkash",
  "transactionId": "PROVIDER_TRX_ID",
  "message": null,
  "anonymous": false
}
```

The site sends a random `Idempotency-Key` header. The API independently validates and normalizes inputs, enforces the configured minimum, rate-limits submissions, and enforces a unique keyed transaction hash per payment provider. Donor name, mobile, transaction ID, message, and anonymity preference are authenticated-encrypted in PostgreSQL; idempotency and transaction matching use hashes. An anonymous submission omits the donor name, but still includes the mobile number for private verification; anonymous status must be respected in public reports.

Only after durable storage, return HTTP `202` with:

```json
{ "status": "pending", "reference": "SERVER_GENERATED_REFERENCE" }
```

The UI deliberately shows only **Pending verification** for this response; it must never infer a successful/verified payment from a donor submission. Return `409` for a duplicate transaction ID. Admin verification and status changes must be performed server-side.

The browser currently supports configured manual MFS/bank instructions only. Card gateways (SSLCommerz, shurjoPay, or direct merchant APIs) remain unavailable until a server-side payment-session and verified callback/webhook flow is implemented. Do not mark a donation verified based only on a donor-provided TrxID.
