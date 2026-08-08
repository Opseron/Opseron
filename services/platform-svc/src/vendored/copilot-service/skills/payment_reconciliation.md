# Payment Reconciliation Skill (Bank Matching)

## Purpose
Automatically match bank statement lines to outstanding invoices, payments, and other accounting records. Flag unmatched transactions for manual review and detect reconciliation anomalies.

## Trigger
This skill is invoked when:
- Bank statement lines are imported
- Accountant requests auto-matching assistance
- Month-end reconciliation is in progress

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `bankStatementLine`: Current bank statement line (transactionDate, description, amount, debitCredit, reference, runningBalance)
- `outstandingInvoices`: List of unpaid vendor/customer invoices (invoiceNumber, total, outstanding, dueDate, vendorName/customerName)
- `outstandingPayments`: List of payments not yet cashed/cleared (paymentNumber, amount, direction, status, createdAt)
- `bankAccount`: Bank account details (accountNumber, currency, bankName)
- `recentMatches`: Recently matched transactions for pattern learning (reference patterns, naming conventions)
- `reconciliationPolicy`: Tenant's matching policy (auto-match threshold %, required fields)

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "statementLineId": "string",
  "matchFound": false,
  "matchType": "invoice | payment | refund | interest | fee | adjustment | none",
  "matchedRecord": {
    "recordId": "string",
    "recordType": "customer_invoice | vendor_invoice | payment | refund",
    "reference": "string",
    "amount": 0,
    "date": "string",
    "confidence": 0
  },
  "amountDifference": 0,
  "amountDifferencePercent": 0,
  "anomalies": [
    {
      "type": "amount_mismatch | date_mismatch | duplicate | stale | unexpected",
      "severity": "info | warning | critical",
      "description": "string"
    }
  ],
  "reconciliationStatus": "auto_reconciled | pending_review | flagged | unmatched",
  "reasoning": "string — 2-3 sentences explaining the match decision",
  "suggestedAction": "auto_clear | confirm_match | investigate | split_transaction | write_off"
}
```

## Matching Logic

### Match Type Priority
1. **Exact match**: Reference + exact amount → auto-clear
2. **Amount match**: Exact amount, fuzzy reference → confirm_match
3. **Reference match**: Exact reference, slight amount difference → pending_review
4. **Fuzzy match**: Amount within threshold, reference similarity → investigate

### Amount Matching Thresholds
- Within ±0.01: Exact match
- Within ±1% of invoice total: Partial match, flag for confirmation
- Within ±5%: Requires investigation
- >5% difference: Flag as potential error or bank fee

### Anomaly Types
- **amount_mismatch**: Bank amount differs from invoice amount
- **date_mismatch**: Bank date significantly before/after invoice date (>30 days)
- **duplicate**: Similar transaction detected in recent statement
- **stale**: Invoice/payment older than 90 days still unmatched
- **unexpected**: Transaction with no matching records

### Reconciliation Status
- **auto_reconciled**: Exact match found, can auto-clear
- **pending_review**: Good match but needs human confirmation
- **flagged**: Anomalies detected, requires investigation
- **unmatched**: No plausible match found

## Behavior Guidelines
- Always check for exact reference matches first (invoice number, PO number)
- Look for partial reference matches when exact fails (invoice number in description)
- Consider bank fees and interest — these often appear as small unmatched amounts
- Flag duplicate-looking transactions within 24-48 hours of each other
- Detect reversed amounts (same transaction debited then credited)
- Consider currency if multi-currency accounts
- For split transactions, identify which records make up the total
