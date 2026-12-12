#!/usr/bin/env bash
# Sends sample chargeback notifications to the Disputes Desk intake web trigger.
#
#   DD_URL=<web trigger url> DD_SECRET=<intake secret> scripts/send-chargeback.sh [case ...]
#
# With no case names it sends all of them. Merchants and card data are invented.
set -euo pipefail

: "${DD_URL:?Set DD_URL to the web trigger URL (forge webtrigger list)}"
: "${DD_SECRET:?Set DD_SECRET to the INTAKE_SECRET value}"

days_ago() { date -u -v-"$1"d +%Y-%m-%dT09:00:00Z 2>/dev/null || date -u -d "$1 days ago" +%Y-%m-%dT09:00:00Z; }

case_json() {
  case "$1" in
    not-received) # Visa 13.1, the golden journey
      echo '{"scheme":"visa","reasonCode":"13.1","amountMinor":4500000,"currency":"NGN","arn":"74987506123456789012345","cardLast4":"4242","merchantId":"M-1001","merchantName":"Ikeja Gadgets","transactionDate":"2026-11-20","receivedAt":"'"$(days_ago 2)"'"}' ;;
    fraud)        # Visa 10.4 card-not-present fraud
      echo '{"scheme":"visa","reasonCode":"10.4","amountMinor":12850000,"currency":"NGN","arn":"74987506123456789019876","cardLast4":"1881","merchantId":"M-1002","merchantName":"Yaba Threads","transactionDate":"2026-11-28","receivedAt":"'"$(days_ago 1)"'"}' ;;
    not-as-described) # Mastercard 4853
      echo '{"scheme":"mastercard","reasonCode":"4853","amountMinor":1875000,"currency":"NGN","arn":"85123406123456789011111","cardLast4":"5100","merchantId":"M-1003","merchantName":"Lekki Home Bakery","transactionDate":"2026-11-15","receivedAt":"'"$(days_ago 6)"'"}' ;;
    cancelled-recurring) # Visa 13.2, nearly due
      echo '{"scheme":"visa","reasonCode":"13.2","amountMinor":2500000,"currency":"NGN","arn":"74987506123456789014444","cardLast4":"7007","merchantId":"M-1004","merchantName":"Surulere Fitness Club","transactionDate":"2026-10-30","receivedAt":"'"$(days_ago 27)"'"}' ;;
    cross-border) # Mastercard 4837 in USD
      echo '{"scheme":"mastercard","reasonCode":"4837","amountMinor":24000,"currency":"USD","arn":"85123406123456789012222","cardLast4":"3344","merchantId":"M-1005","merchantName":"Victoria Island Travel Desk","transactionDate":"2026-11-25","receivedAt":"'"$(days_ago 4)"'"}' ;;
    overdue)      # Visa 13.6, scheme deadline already passed
      echo '{"scheme":"visa","reasonCode":"13.6","amountMinor":960000,"currency":"NGN","arn":"74987506123456789015555","cardLast4":"9090","merchantId":"M-1006","merchantName":"Ajah Phone Repairs","transactionDate":"2026-10-20","receivedAt":"'"$(days_ago 33)"'"}' ;;
    *) echo "Unknown case: $1" >&2; return 1 ;;
  esac
}

cases=("$@")
[ ${#cases[@]} -eq 0 ] && cases=(not-received fraud not-as-described cancelled-recurring cross-border overdue)

for c in "${cases[@]}"; do
  body=$(case_json "$c")
  printf '%-20s ' "$c"
  curl -sS -X POST "$DD_URL" \
    -H 'Content-Type: application/json' \
    -H "x-disputes-desk-secret: $DD_SECRET" \
    --data "$body"
  echo
done
