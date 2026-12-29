const PAYMENT_METHODS = new Set(["bkash", "nagad", "rocket", "upay", "card", "bank"]);

function normalizeDigits(value) {
  return value.replace(/[০-৯]/g, (digit) => String("০১২৩৪৫৬৭৮৯".indexOf(digit)));
}

function normalizeMobile(value) {
  return normalizeDigits(value.trim()).replace(/[\s-]/g, "");
}

function isValidMobile(value) {
  return /^(?:\+?88)?01[3-9]\d{8}$/.test(normalizeMobile(value));
}

function validateDonation(body, minimumAmount) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const mobile = typeof body.mobile === "string" ? normalizeMobile(body.mobile) : "";
  const transactionId = typeof body.transactionId === "string" ? body.transactionId.trim() : "";
  const donorName = body.donorName === null ? null : typeof body.donorName === "string" ? body.donorName.trim() : "";
  const message = body.message === null ? null : typeof body.message === "string" ? body.message.trim() : "";

  if (!Number.isSafeInteger(body.amount) || body.amount < minimumAmount || body.amount > 2147483647) return null;
  if (!isValidMobile(mobile)) return null;
  if (!/^[A-Za-z0-9-]{4,64}$/.test(transactionId)) return null;
  if (donorName && donorName.length > 100) return null;
  if (message && message.length > 500) return null;
  if (typeof body.anonymous !== "boolean" || !PAYMENT_METHODS.has(body.method)) return null;

  return {
    donorName: body.anonymous ? null : donorName || null,
    mobile,
    amount: body.amount,
    method: body.method,
    transactionId,
    message: message || null,
    anonymous: body.anonymous
  };
}

function validatePaymentMethod(id, body) {
  if (!PAYMENT_METHODS.has(id) || !body || typeof body !== "object" || Array.isArray(body)) return null;
  if (typeof body.active !== "boolean") return null;
  if (!["manual", "gateway"].includes(body.type)) return null;
  if (body.type === "manual") {
    if (!["send_money", "bank_transfer"].includes(body.action)) return null;
    if (typeof body.recipient !== "string" || !body.recipient.trim() || body.recipient.length > 180) return null;
  } else if (body.action !== "gateway") {
    return null;
  }
  if (body.instructions && (typeof body.instructions !== "object" || Array.isArray(body.instructions))) return null;
  for (const language of ["en", "bn"]) {
    const instructions = body.instructions?.[language] ?? [];
    if (!Array.isArray(instructions) || instructions.length > 8 ||
        instructions.some((instruction) => typeof instruction !== "string" || instruction.length > 300)) return null;
  }

  return {
    id,
    active: body.active,
    type: body.type,
    action: body.action,
    recipient: body.type === "manual" ? body.recipient.trim() : null,
    instructions: {
      en: body.instructions?.en ?? [],
      bn: body.instructions?.bn ?? []
    }
  };
}

module.exports = { isValidMobile, normalizeMobile, validateDonation, validatePaymentMethod };
