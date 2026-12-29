const {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual
} = require("node:crypto");

function getSecret(name, minimumLength = 32) {
  const secret = process.env[name];
  if (!secret || Buffer.byteLength(secret) < minimumLength) {
    throw new Error(`${name} must be configured with at least ${minimumLength} bytes.`);
  }
  return secret;
}

function encryptionKey() {
  const key = Buffer.from(getSecret("DONATION_ENCRYPTION_KEY", 64), "hex");
  if (key.length !== 32) throw new Error("DONATION_ENCRYPTION_KEY must be 64 hexadecimal characters.");
  return key;
}

function encryptPrivateData(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return { ciphertext, iv, tag: cipher.getAuthTag() };
}

function decryptPrivateData(ciphertext, iv, tag) {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plaintext.toString("utf8"));
}

function hashValue(value, secretName) {
  return createHmac("sha256", getSecret(secretName))
    .update(value, "utf8")
    .digest("hex");
}

function hashIdempotencyKey(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function secretMatches(candidate, expected) {
  const candidateHash = createHash("sha256").update(candidate || "").digest();
  const expectedHash = createHash("sha256").update(expected || "").digest();
  return timingSafeEqual(candidateHash, expectedHash) && Boolean(candidate) && Boolean(expected);
}

module.exports = {
  decryptPrivateData,
  encryptPrivateData,
  hashIdempotencyKey,
  hashValue,
  secretMatches
};
