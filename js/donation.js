(() => {
  const root = document.getElementById("donation-flow");
  if (!root) return;

  const copy = {
    en: {
      configError: "Donations are temporarily unavailable because payment details have not been configured. Please do not send money.",
      chooseFirst: "Choose an amount of at least ৳{minimum} to continue.",
      belowMinimum: "The minimum donation is ৳{minimum}.",
      chooseMethod: "Select an available payment method to continue.",
      recipientMissing: "This payment method is not ready yet. Please choose another method.",
      sendMoney: "Use Send Money only. Never share your PIN or OTP.",
      bankTransfer: "Make a bank transfer using only the verified instructions below.",
      gateway: "This payment option is not available yet.",
      unavailable: "Not available yet",
      copyDone: "Number copied.",
      copyError: "Could not copy the number. Please copy it manually.",
      invalidMobile: "Enter a valid Bangladesh mobile number, such as 01XXXXXXXXX.",
      invalidTrx: "Enter a valid transaction ID (4–64 letters, numbers or hyphens).",
      submitError: "We could not submit your details. Please try again later.",
      pending: "Donation details submitted and pending verification.",
      loading: "Loading secure payment settings…",
      submitting: "Submitting details…",
      methodNames: { bkash: "bKash", nagad: "Nagad", rocket: "Rocket", upay: "Upay", card: "Visa / Mastercard", bank: "Bank Transfer" },
      instructions: { amount: "Send exactly ৳{amount}.", trx: "Keep your transaction ID and enter it in the confirmation form.", noCredential: "Little Paws Care will never ask for your PIN or OTP." }
    },
    bn: {
      configError: "পেমেন্টের তথ্য সেট করা নেই, তাই আপাতত দান গ্রহণ করা যাচ্ছে না। অনুগ্রহ করে টাকা পাঠাবেন না।",
      chooseFirst: "এগোতে কমপক্ষে ৳{minimum} পরিমাণ নির্বাচন করুন।",
      belowMinimum: "সর্বনিম্ন দানের পরিমাণ ৳{minimum}।",
      chooseMethod: "এগোতে একটি চালু পেমেন্ট মাধ্যম নির্বাচন করুন।",
      recipientMissing: "এই পেমেন্ট মাধ্যমটি এখনো প্রস্তুত নয়। অন্য মাধ্যম বেছে নিন।",
      sendMoney: "শুধু Send Money ব্যবহার করুন। পিন বা ওটিপি কাউকে দেবেন না।",
      bankTransfer: "নিচের যাচাইকৃত নির্দেশনা অনুসরণ করে ব্যাংক ট্রান্সফার করুন।",
      gateway: "এই পেমেন্ট মাধ্যমটি এখনো চালু হয়নি।",
      unavailable: "এখনো চালু নয়",
      copyDone: "নম্বর কপি হয়েছে।",
      copyError: "নম্বর কপি করা যায়নি। অনুগ্রহ করে হাতে কপি করুন।",
      invalidMobile: "বাংলাদেশের সঠিক মোবাইল নম্বর দিন, যেমন 01XXXXXXXXX।",
      invalidTrx: "সঠিক ট্রানজ্যাকশন আইডি দিন (৪–৬৪টি অক্ষর, সংখ্যা বা হাইফেন)।",
      submitError: "তথ্য জমা দেওয়া যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।",
      pending: "দানের তথ্য জমা হয়েছে এবং যাচাইয়ের অপেক্ষায় আছে।",
      loading: "নিরাপদ পেমেন্ট সেটিংস লোড হচ্ছে…",
      submitting: "তথ্য জমা হচ্ছে…",
      methodNames: { bkash: "bKash", nagad: "Nagad", rocket: "Rocket", upay: "Upay", card: "Visa / Mastercard", bank: "ব্যাংক ট্রান্সফার" },
      instructions: { amount: "ঠিক ৳{amount} পাঠান।", trx: "ট্রানজ্যাকশন আইডিটি রেখে দিন এবং নিশ্চিতকরণ ফর্মে লিখুন।", noCredential: "Little Paws Care কখনো আপনার পিন বা ওটিপি চাইবে না।" }
    }
  };
  const brands = ["bkash", "nagad", "rocket", "upay", "card", "bank"];
  const $ = (selector) => root.querySelector(selector);
  const byId = (id) => document.getElementById(id);
  const state = { config: null, configUnavailable: false, amount: 0, selectedPreset: null, method: null, busy: false, idempotencyKey: null };
  const locale = () => document.documentElement.lang === "bn" ? "bn" : "en";
  const text = (key) => copy[locale()][key];
  const amountText = (amount) => `৳${new Intl.NumberFormat(locale() === "bn" ? "bn-BD" : "en-BD").format(amount)}`;
  const setMinimumText = () => {
    if (!state.config) return;
    $("#minimum-note").textContent = locale() === "bn" ? `সর্বনিম্ন দান: ৳${state.config.minimumAmount}` : `Minimum donation: ৳${state.config.minimumAmount}`;
    if (state.amount) {
      $("#chosen-amount").textContent = amountText(state.amount);
      $("#exact-amount").textContent = amountText(state.amount);
      $("#confirm-amount").textContent = amountText(state.amount);
    }
  };

  function showError(id, message) {
    const node = byId(id);
    node.textContent = message;
    node.hidden = false;
  }

  function clearError(id) {
    const node = byId(id);
    node.textContent = "";
    node.hidden = true;
  }

  function setStep(number) {
    root.querySelectorAll("[data-step]").forEach((panel) => {
      panel.hidden = Number(panel.dataset.step) !== number;
    });
    document.querySelectorAll("[data-step-indicator]").forEach((indicator) => {
      const current = Number(indicator.dataset.stepIndicator);
      indicator.classList.toggle("is-active", current === number);
      indicator.classList.toggle("is-complete", current < number);
      if (current === number) indicator.setAttribute("aria-current", "step");
      else indicator.removeAttribute("aria-current");
    });
    document.querySelector(".donation-steps").setAttribute("aria-label", locale() === "bn" ? "দানের ধাপ" : "Donation steps");
    root.querySelector(`[data-step="${number}"] h3`)?.focus({ preventScroll: true });
  }

  function updateAmount(amount, preset) {
    const minimum = Number(state.config?.minimumAmount) || 50;
    const value = Number(amount);
    state.amount = Number.isSafeInteger(value) && value >= minimum ? value : 0;
    state.selectedPreset = preset ?? null;
    root.querySelectorAll(".amount-option").forEach((button) => {
      const selected = preset === "custom" ? button.hasAttribute("data-custom-amount") : Number(button.dataset.amount) === value;
      const active = selected && (preset === "custom" || state.amount > 0);
      button.classList.toggle("is-selected", active);
      button.setAttribute("aria-pressed", String(active));
    });
    $("#amount-continue").disabled = !state.config || state.amount === 0;
    clearError("amount-error");
    if (preset === "custom" && Number(amount) > 0 && Number(amount) < minimum) {
      showError("amount-error", text("belowMinimum").replace("{minimum}", String(minimum)));
    }
    if (state.amount) {
      $("#chosen-amount").textContent = amountText(state.amount);
      $("#exact-amount").textContent = amountText(state.amount);
      $("#confirm-amount").textContent = amountText(state.amount);
    }
  }

  function renderMethods() {
    const container = $("#payment-options");
    container.setAttribute("aria-label", locale() === "bn" ? "পেমেন্ট মাধ্যম" : "Payment methods");
    container.replaceChildren();
    brands.forEach((id) => {
      const setting = state.config?.methods?.find((method) => method.id === id && method.active === true);
      const isManual = setting && setting.type === "manual" && ["send_money", "bank_transfer"].includes(setting.action);
      const enabled = Boolean(isManual && typeof setting.recipient === "string" && setting.recipient.trim());
      const button = document.createElement("button");
      button.type = "button";
      button.className = `payment-option payment-${id}`;
      button.disabled = !enabled;
      button.dataset.method = id;
      button.setAttribute("aria-pressed", "false");
      const logo = document.createElement("span");
      logo.className = `payment-logo logo-${id}`;
      logo.setAttribute("aria-hidden", "true");
      logo.textContent = id === "card" ? "VISA · MC" : id === "bank" ? "৳" : id;
      const label = document.createElement("span");
      label.textContent = copy[locale()].methodNames[id];
      button.append(logo, label);
      if (!enabled) {
        const status = document.createElement("small");
        status.textContent = text("unavailable");
        button.append(status);
      }
      button.addEventListener("click", () => selectMethod(setting, button));
      container.append(button);
    });
  }

  function selectMethod(setting, button) {
    if (!setting) return;
    state.method = setting;
    root.querySelectorAll(".payment-option").forEach((option) => {
      const selected = option === button;
      option.classList.toggle("is-selected", selected);
      option.setAttribute("aria-pressed", String(selected));
    });
    const instructionArea = $("#payment-instructions");
    instructionArea.hidden = false;
    $("#recipient-display").textContent = setting.recipient;
    $("#payment-action").textContent = setting.action === "bank_transfer" ? text("bankTransfer") : text("sendMoney");
    const list = $("#payment-instruction-list");
    list.replaceChildren();
    const configuredInstructions = setting.instructions?.[locale()];
    const messages = Array.isArray(configuredInstructions) ? configuredInstructions : [];
    [copy[locale()].instructions.amount.replace("{amount}", amountText(state.amount)), ...messages, copy[locale()].instructions.trx, copy[locale()].instructions.noCredential].forEach((message) => {
      const item = document.createElement("li");
      item.textContent = message;
      list.append(item);
    });
    $("#payment-continue").disabled = false;
    $("#confirm-method").textContent = copy[locale()].methodNames[setting.id];
    clearError("payment-error");
  }

  function normalizeDigits(value) {
    return value.replace(/[০-৯]/g, (digit) => String("০১২৩৪৫৬৭৮৯".indexOf(digit)));
  }

  function validBangladeshMobile(value) {
    return /^(?:\+?88)?01[3-9]\d{8}$/.test(normalizeDigits(value.trim()).replace(/[\s-]/g, ""));
  }

  function makeIdempotencyKey() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  async function submitDonation(event) {
    event.preventDefault();
    if (state.busy) return;
    const form = $("#donation-form");
    const formData = new FormData(form);
    const anonymous = formData.get("anonymous") === "on";
    const donorName = String(formData.get("donorName") || "").trim();
    const payload = {
      donorName: anonymous ? null : donorName || null,
      mobile: normalizeDigits(String(formData.get("mobile") || "").trim()),
      amount: state.amount,
      method: state.method.id,
      transactionId: String(formData.get("transactionId") || "").trim(),
      message: String(formData.get("message") || "").trim() || null,
      anonymous
    };
    clearError("submit-error");
    if (!validBangladeshMobile(payload.mobile)) {
      showError("submit-error", text("invalidMobile"));
      $("#donor-mobile").focus();
      return;
    }
    if (!/^[A-Za-z0-9-]{4,64}$/.test(payload.transactionId)) {
      showError("submit-error", text("invalidTrx"));
      $("#trx").focus();
      return;
    }
    state.busy = true;
    state.idempotencyKey ||= makeIdempotencyKey();
    const submitButton = $("#submit-donation");
    submitButton.disabled = true;
    submitButton.querySelector("span").textContent = text("submitting");
    try {
      const response = await fetch(root.dataset.apiSubmit, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "Idempotency-Key": state.idempotencyKey },
        body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => null);
      if (response.status !== 202 || result?.status !== "pending" || typeof result.reference !== "string" || !result.reference.trim()) {
        if (response.status === 409) {
          showError("submit-error", locale() === "bn" ? "এই TrxID আগে জমা হয়েছে। অনুগ্রহ করে সহায়তার জন্য যোগাযোগ করুন।" : "This transaction ID was already submitted. Please contact the team for help.");
          state.idempotencyKey = null;
          return;
        }
        throw new Error("Donation API did not accept the submission as pending.");
      }
      $("#donation-reference").textContent = result.reference;
      $("#donation-form").hidden = true;
      $("#donation-result").hidden = false;
      $("#donation-result").focus();
      $("#donation-result").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch {
      showError("submit-error", text("submitError"));
    } finally {
      state.busy = false;
      submitButton.disabled = false;
      submitButton.querySelector("span").textContent = document.documentElement.lang === "bn" ? "যাচাইয়ের জন্য দানের তথ্য জমা দিন" : "Submit donation for verification";
    }
  }

  root.querySelectorAll(".amount-option[data-amount]").forEach((button) => {
    button.addEventListener("click", () => updateAmount(button.dataset.amount, button.dataset.amount));
  });
  $("[data-custom-amount]").addEventListener("click", () => {
    const customField = $(".custom-amount-field");
    customField.hidden = false;
    $("#custom-amount").focus();
    updateAmount($("#custom-amount").value, "custom");
  });
  $("#custom-amount").addEventListener("input", (event) => updateAmount(event.target.value, "custom"));
  $("#amount-continue").addEventListener("click", () => {
    if (!state.config) {
      showError("config-error", text("configError"));
      return;
    }
    if (!state.amount) {
      showError("amount-error", text("chooseFirst").replace("{minimum}", state.config.minimumAmount));
      return;
    }
    $("#chosen-amount").textContent = amountText(state.amount);
    $("#exact-amount").textContent = amountText(state.amount);
    $("#confirm-amount").textContent = amountText(state.amount);
    renderMethods();
    setStep(2);
  });
  $("#payment-continue").addEventListener("click", () => {
    if (!state.method) {
      showError("payment-error", text("chooseMethod"));
      return;
    }
    $("#confirm-method").textContent = copy[locale()].methodNames[state.method.id];
    setStep(3);
  });
  root.querySelectorAll("[data-step-back]").forEach((button) => button.addEventListener("click", () => setStep(Number(button.dataset.stepBack))));
  $("#copy-recipient").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(state.method.recipient);
      $("#copy-recipient").textContent = text("copyDone");
    } catch {
      showError("payment-error", text("copyError"));
    }
  });
  $("#donation-form").addEventListener("submit", submitDonation);

  async function loadConfig() {
    try {
      const response = await fetch(root.dataset.apiConfig, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("Donation configuration unavailable.");
      const config = await response.json();
      if (!Number.isSafeInteger(config.minimumAmount) || config.minimumAmount < 50 || !Array.isArray(config.methods)) {
        throw new Error("Donation configuration is invalid.");
      }
      state.config = config;
      state.configUnavailable = false;
      setMinimumText();
      $("#custom-amount").min = String(config.minimumAmount);
      root.querySelectorAll(".amount-option[data-amount]").forEach((button) => {
        button.disabled = Number(button.dataset.amount) < config.minimumAmount;
      });
      const selectedValue = state.selectedPreset === "custom" ? $("#custom-amount").value : state.selectedPreset;
      updateAmount(selectedValue || 0, state.selectedPreset);
      $("#config-error").hidden = true;
    } catch {
      state.config = null;
      state.configUnavailable = true;
      $("#config-error").textContent = text("configError");
      $("#config-error").hidden = false;
      $("#amount-continue").disabled = true;
    }
  }

  const languageObserver = new MutationObserver(() => {
    document.querySelector(".donation-steps").setAttribute("aria-label", locale() === "bn" ? "দানের ধাপ" : "Donation steps");
    setMinimumText();
    if (state.configUnavailable) $("#config-error").textContent = text("configError");
    if ($("#payment-options").childElementCount) renderMethods();
    if (state.method && !$("#payment-instructions").hidden) {
      const chosen = $(`.payment-option[data-method="${state.method.id}"]`);
      if (chosen) selectMethod(state.method, chosen);
    }
  });
  languageObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  document.querySelector(".donation-steps").setAttribute("aria-label", locale() === "bn" ? "দানের ধাপ" : "Donation steps");
  loadConfig();
})();
