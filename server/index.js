const path = require("node:path");
const { randomBytes } = require("node:crypto");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const helmet = require("helmet");
const { Pool } = require("pg");
const {
  decryptPrivateData,
  encryptPrivateData,
  hashIdempotencyKey,
  hashValue,
  secretMatches
} = require("./security");
const { validateDonation, validatePaymentMethod } = require("./validation");

const port = Number(process.env.PORT || 4173);
const adminToken = process.env.ADMIN_API_TOKEN;
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be a valid TCP port.");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
if (!adminToken || Buffer.byteLength(adminToken) < 32) throw new Error("ADMIN_API_TOKEN must be at least 32 bytes.");
if (process.env.NODE_ENV === "production" && process.env.DATABASE_SSL !== "true") {
  throw new Error("DATABASE_SSL=true is required in production.");
}
hashValue("startup-check", "DONATION_HASH_KEY");
encryptPrivateData({ startup: true });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : false,
  max: 10,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000
});
const app = express();
const projectRoot = path.resolve(__dirname, "..");

app.disable("x-powered-by");
app.set("trust proxy", process.env.TRUST_PROXY === "true" ? 1 : false);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      imgSrc: ["'self'", "data:"],
      mediaSrc: ["'self'"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"]
    }
  },
  referrerPolicy: { policy: "strict-origin-when-cross-origin" }
}));
app.use(express.json({ limit: "16kb", strict: true }));
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

const donationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many submission attempts. Try again later." }
});
const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false
});

function requireAdmin(req, res, next) {
  const authorization = req.get("authorization") || "";
  const candidate = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!secretMatches(candidate, adminToken)) return res.status(401).json({ error: "Unauthorized." });
  next();
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function makeReference() {
  return `LPC-${Date.now().toString(36).toUpperCase()}-${randomBytes(6).toString("hex").toUpperCase()}`;
}

function publicMethod(row) {
  return {
    id: row.id,
    active: row.active,
    type: row.type,
    action: row.action,
    recipient: row.recipient,
    instructions: row.instructions
  };
}

app.get("/api/healthz", asyncRoute(async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ status: "ok" });
}));

app.get("/api/donations/config", asyncRoute(async (_req, res) => {
  const [minimum, methods] = await Promise.all([
    pool.query("SELECT value FROM donation_settings WHERE key = 'minimumAmount'"),
    pool.query("SELECT id, active, type, action, recipient, instructions FROM payment_methods WHERE active = TRUE ORDER BY id")
  ]);
  if (!minimum.rowCount) return res.status(503).json({ error: "Donation settings are not initialized." });
  res.set("Cache-Control", "no-store");
  res.json({
    minimumAmount: minimum.rows[0].value,
    methods: methods.rows.map(publicMethod)
  });
}));

app.post("/api/donations", donationLimiter, asyncRoute(async (req, res) => {
  const idempotencyKey = req.get("Idempotency-Key") || "";
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) {
    return res.status(400).json({ error: "A valid Idempotency-Key header is required." });
  }

  const setting = await pool.query("SELECT value FROM donation_settings WHERE key = 'minimumAmount'");
  if (!setting.rowCount) return res.status(503).json({ error: "Donation settings are not initialized." });
  const donation = validateDonation(req.body, setting.rows[0].value);
  if (!donation) return res.status(400).json({ error: "Donation details are invalid." });

  const methodResult = await pool.query(
    "SELECT id, active, type, action FROM payment_methods WHERE id = $1",
    [donation.method]
  );
  const method = methodResult.rows[0];
  if (!method || !method.active || method.type !== "manual" ||
      !["send_money", "bank_transfer"].includes(method.action)) {
    return res.status(422).json({ error: "Selected payment method is not currently available." });
  }

  const idemHash = hashIdempotencyKey(idempotencyKey);
  const transactionHash = hashValue(
    `${donation.method}:${donation.transactionId.toLowerCase()}`,
    "DONATION_HASH_KEY"
  );
  const privateData = encryptPrivateData({
    donorName: donation.donorName,
    mobile: donation.mobile,
    transactionId: donation.transactionId,
    message: donation.message,
    anonymous: donation.anonymous
  });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const previous = await client.query(
      "SELECT reference, status FROM donations WHERE idempotency_hash = $1 FOR UPDATE",
      [idemHash]
    );
    if (previous.rowCount) {
      await client.query("COMMIT");
      if (previous.rows[0].status !== "pending") {
        return res.status(409).json({ error: "This submission has already been processed." });
      }
      return res.status(202).json({ status: "pending", reference: previous.rows[0].reference });
    }

    const inserted = await client.query(
      `INSERT INTO donations
        (reference, idempotency_hash, payment_method, transaction_hash, amount, private_data, private_data_iv, private_data_tag)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT DO NOTHING
       RETURNING reference`,
      [
        makeReference(),
        idemHash,
        donation.method,
        transactionHash,
        donation.amount,
        privateData.ciphertext,
        privateData.iv,
        privateData.tag
      ]
    );
    if (!inserted.rowCount) {
      const retry = await client.query(
        "SELECT reference, status FROM donations WHERE idempotency_hash = $1",
        [idemHash]
      );
      await client.query("COMMIT");
      if (retry.rowCount && retry.rows[0].status === "pending") {
        return res.status(202).json({ status: "pending", reference: retry.rows[0].reference });
      }
      return res.status(409).json({ error: "This transaction ID has already been submitted for this payment method." });
    }
    await client.query("COMMIT");
    res.status(202).json({ status: "pending", reference: inserted.rows[0].reference });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}));

app.get("/api/admin/settings", adminLimiter, requireAdmin, asyncRoute(async (_req, res) => {
  const [minimum, methods] = await Promise.all([
    pool.query("SELECT value, updated_at FROM donation_settings WHERE key = 'minimumAmount'"),
    pool.query("SELECT id, active, type, action, recipient, instructions, updated_at FROM payment_methods ORDER BY id")
  ]);
  res.set("Cache-Control", "no-store");
  res.json({ minimumAmount: minimum.rows[0]?.value ?? null, methods: methods.rows });
}));

app.put("/api/admin/settings/minimum-amount", adminLimiter, requireAdmin, asyncRoute(async (req, res) => {
  const amount = req.body?.minimumAmount;
  if (!Number.isSafeInteger(amount) || amount < 50 || amount > 2147483647) {
    return res.status(400).json({ error: "minimumAmount must be an integer from 50 through 2147483647." });
  }
  const result = await pool.query(
    `INSERT INTO donation_settings (key, value, updated_at)
     VALUES ('minimumAmount', $1, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
     RETURNING value, updated_at`,
    [amount]
  );
  res.json(result.rows[0]);
}));

app.put("/api/admin/payment-methods/:id", adminLimiter, requireAdmin, asyncRoute(async (req, res) => {
  const method = validatePaymentMethod(req.params.id, req.body);
  if (!method) return res.status(400).json({ error: "Payment method settings are invalid." });
  const result = await pool.query(
    `INSERT INTO payment_methods (id, active, type, action, recipient, instructions, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())
     ON CONFLICT (id) DO UPDATE SET
       active = EXCLUDED.active, type = EXCLUDED.type, action = EXCLUDED.action,
       recipient = EXCLUDED.recipient, instructions = EXCLUDED.instructions, updated_at = NOW()
     RETURNING id, active, type, action, recipient, instructions, updated_at`,
    [method.id, method.active, method.type, method.action, method.recipient, method.instructions]
  );
  res.set("Cache-Control", "no-store");
  res.json(result.rows[0]);
}));

app.get("/api/admin/donations", adminLimiter, requireAdmin, asyncRoute(async (req, res) => {
  const status = req.query.status || "pending";
  if (!["pending", "verified", "rejected"].includes(status)) {
    return res.status(400).json({ error: "Invalid donation status filter." });
  }
  const result = await pool.query(
    `SELECT reference, payment_method, amount, private_data, private_data_iv, private_data_tag, status, created_at, verified_at
     FROM donations WHERE status = $1 ORDER BY created_at DESC LIMIT 100`,
    [status]
  );
  res.set("Cache-Control", "no-store");
  res.json(result.rows.map((row) => ({
    reference: row.reference,
    paymentMethod: row.payment_method,
    amount: row.amount,
    ...decryptPrivateData(row.private_data, row.private_data_iv, row.private_data_tag),
    status: row.status,
    createdAt: row.created_at,
    verifiedAt: row.verified_at
  })));
}));

app.patch("/api/admin/donations/:reference", adminLimiter, requireAdmin, asyncRoute(async (req, res) => {
  const status = req.body?.status;
  if (!["verified", "rejected"].includes(status)) {
    return res.status(400).json({ error: "Status must be verified or rejected." });
  }
  const result = await pool.query(
    `UPDATE donations
     SET status = $1, verified_at = CASE WHEN $1 = 'verified' THEN NOW() ELSE NULL END
     WHERE reference = $2 AND status = 'pending'
     RETURNING reference, status, verified_at`,
    [status, req.params.reference]
  );
  if (!result.rowCount) return res.status(409).json({ error: "Donation not found or no longer pending." });
  res.json(result.rows[0]);
}));

app.use("/css", express.static(path.join(projectRoot, "css"), { fallthrough: false, maxAge: "1h" }));
app.use("/js", express.static(path.join(projectRoot, "js"), { fallthrough: false, maxAge: "1h" }));
app.use("/images", express.static(path.join(projectRoot, "images"), { fallthrough: false, maxAge: "1d" }));
app.get("/", (_req, res) => res.sendFile(path.join(projectRoot, "index.html")));
app.get("/index.html", (_req, res) => res.sendFile(path.join(projectRoot, "index.html")));

app.use((error, _req, res, _next) => {
  if (res.headersSent) return;
  if (error.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large." });
  if (error.type === "entity.parse.failed") return res.status(400).json({ error: "Request body must be valid JSON." });
  console.error("Donation API request failed:", error.name || "Error");
  res.status(503).json({ error: "Donation service is temporarily unavailable." });
});

const server = app.listen(port, () => console.log(`Little Paws Care listening on port ${port}.`));

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
