const test = require("node:test");
const assert = require("node:assert/strict");
const { decryptPrivateData, encryptPrivateData, hashValue } = require("./security");
const { isValidMobile, validateDonation, validatePaymentMethod } = require("./validation");

const validDonation = {
  donorName: "Rabbit Friend",
  mobile: "01712345678",
  amount: 100,
  method: "bkash",
  transactionId: "TRX123456",
  message: "For hay",
  anonymous: false
};

test("validates Bangladesh mobile numbers in English and Bengali digits", () => {
  assert.equal(isValidMobile("01712345678"), true);
  assert.equal(isValidMobile("+8801712345678"), true);
  assert.equal(isValidMobile("০১৭১২৩৪৫৬৭৮"), true);
  assert.equal(isValidMobile("01112345678"), false);
});

test("validates minimum amount and required transaction fields on the server", () => {
  assert.equal(validateDonation(validDonation, 50).amount, 100);
  assert.equal(validateDonation({ ...validDonation, amount: 49 }, 50), null);
  assert.equal(validateDonation({ ...validDonation, transactionId: "bad!" }, 50), null);
});

test("anonymous submissions omit donor name but preserve verification details", () => {
  const donation = validateDonation({ ...validDonation, anonymous: true }, 50);
  assert.equal(donation.donorName, null);
  assert.equal(donation.mobile, validDonation.mobile);
});

test("payment methods require explicit, valid admin configuration", () => {
  assert.equal(validatePaymentMethod("bkash", {
    active: true,
    type: "manual",
    action: "send_money",
    recipient: "01700000000"
  }).active, true);
  assert.equal(validatePaymentMethod("nagad", {
    active: true,
    type: "manual",
    action: "send_money",
    recipient: " "
  }), null);
});

test("private donation values are authenticated-encrypted and transaction hashes are keyed", () => {
  process.env.DONATION_ENCRYPTION_KEY = "11".repeat(32);
  process.env.DONATION_HASH_KEY = "test-hash-secret-that-is-long-enough";
  const privateData = { mobile: "01712345678", transactionId: "TRX123456" };
  const encrypted = encryptPrivateData(privateData);
  assert.deepEqual(decryptPrivateData(encrypted.ciphertext, encrypted.iv, encrypted.tag), privateData);
  assert.notEqual(encrypted.ciphertext.toString("utf8"), JSON.stringify(privateData));
  assert.equal(hashValue("bkash:trx123456", "DONATION_HASH_KEY"), hashValue("bkash:trx123456", "DONATION_HASH_KEY"));
});
