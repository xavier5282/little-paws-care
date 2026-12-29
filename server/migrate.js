const fs = require("node:fs/promises");
const path = require("node:path");
const { Pool } = require("pg");

async function migrate() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : false
  });
  try {
    for (const filename of ["001_donations.sql", "002_bkash_payment_method.sql"]) {
      const migration = await fs.readFile(path.join(__dirname, "migrations", filename), "utf8");
      await pool.query(migration);
    }
    console.log("Donation database migration completed.");
  } finally {
    await pool.end();
  }
}

migrate().catch((error) => {
  console.error("Database migration failed:", error.message);
  process.exitCode = 1;
});
