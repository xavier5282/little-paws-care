INSERT INTO payment_methods (id, active, type, action, recipient, instructions)
VALUES (
  'bkash',
  TRUE,
  'manual',
  'send_money',
  '01601103327',
  '{
    "en": [
      "Open the bKash app and choose Send Money.",
      "Send the exact amount shown to 01601103327."
    ],
    "bn": [
      "বিকাশ অ্যাপে Send Money নির্বাচন করুন।",
      "দেখানো সঠিক পরিমাণটি 01601103327 নম্বরে পাঠান।"
    ]
  }'::jsonb
)
ON CONFLICT (id) DO NOTHING;
