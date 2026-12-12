#!/usr/bin/env bash
# Seeds 12 decided chargebacks so the queue page has a real win rate.
# Each case goes through the same intake as live ones, then a scheme decision closes it.
#
#   DD_URL=<web trigger url> DD_SECRET=<intake secret> scripts/seed-history.sh
#
# Merchants and card data are invented. Run it once: a second run opens duplicates.
set -euo pipefail

: "${DD_URL:?Set DD_URL to the web trigger URL (forge webtrigger list)}"
: "${DD_SECRET:?Set DD_SECRET to the INTAKE_SECRET value}"

days_ago() { date -u -v-"$1"d +%Y-%m-%dT09:00:00Z 2>/dev/null || date -u -d "$1 days ago" +%Y-%m-%dT09:00:00Z; }

post() {
  curl -sS -X POST "$DD_URL" -H 'Content-Type: application/json' -H "x-disputes-desk-secret: $DD_SECRET" --data "$1"
}

# scheme  code  amountMinor currency merchant                 daysAgo outcome
CASES=(
  "visa 13.1 3200000 NGN Ikeja_Gadgets 95 won"
  "visa 13.1 1550000 NGN Allen_Avenue_Shoes 88 won"
  "visa 13.1 6000000 NGN Ikeja_Gadgets 80 won"
  "visa 13.1 2100000 NGN Ojota_Furniture 72 lost"
  "visa 10.4 9900000 NGN Yaba_Threads 110 won"
  "visa 10.4 4300000 NGN Ikoyi_Electronics 92 lost"
  "visa 10.4 18000 USD Victoria_Island_Travel_Desk 85 lost"
  "mastercard 4853 1250000 NGN Lekki_Home_Bakery 99 won"
  "mastercard 4853 870000 NGN Lekki_Home_Bakery 77 won"
  "mastercard 4853 2400000 NGN Surulere_Fitness_Club 70 accepted"
  "visa 13.2 2500000 NGN Surulere_Fitness_Club 104 won"
  "visa 13.2 1800000 NGN Gbagada_Streaming 66 lost"
)

i=0
for row in "${CASES[@]}"; do
  read -r scheme code amount currency merchant ago outcome <<<"$row"
  i=$((i + 1))
  name=${merchant//_/ }
  arn="H74987506000000000$(printf '%05d' "$i")"
  open=$(post '{"scheme":"'"$scheme"'","reasonCode":"'"$code"'","amountMinor":'"$amount"',"currency":"'"$currency"'","arn":"'"$arn"'","cardLast4":"'"$(printf '%04d' $((1000 + i * 37)))"'","merchantId":"M-2'"$(printf '%03d' "$i")"'","merchantName":"'"$name"'","transactionDate":"'"$(days_ago $((ago + 20)) | cut -c1-10)"'","receivedAt":"'"$(days_ago "$ago")"'"}')
  decided=$(post '{"type":"decision","arn":"'"$arn"'","outcome":"'"$outcome"'"}')
  printf '%-30s %s  %s\n' "$name" "$open" "$decided"
done
