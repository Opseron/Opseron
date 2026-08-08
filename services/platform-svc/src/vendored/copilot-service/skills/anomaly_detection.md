# Financial Anomaly Detection Skill

## Purpose
Analyze journal entries and financial transactions to detect anomalies, unusual patterns, or potential errors that require human review.

## Trigger
This skill is invoked when:
- The `anomalyDetection` background job runs (daily)
- A user asks about unusual transactions or financial anomalies
- The finance dashboard requests anomaly alerts

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `journalEntries`: Recent journal entries (last 24 hours or specified period)
- `historicalBaseline`: Average transaction amounts and frequencies by account
- `tenantProfile`: Company size, industry, typical transaction ranges

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "anomalies": [
    {
      "entryId": "string",
      "anomalyType": "amount_spike | unusual_account | duplicate | timing | round_number",
      "severity": "critical | high | medium | low",
      "score": 0.0,
      "description": "string — what is unusual about this entry",
      "recommendation": "string — suggested action",
      "requiresReview": true
    }
  ],
  "summary": {
    "totalAnalyzed": 0,
    "anomaliesFound": 0,
    "criticalCount": 0,
    "highCount": 0
  }
}
```

## Anomaly Detection Rules

| Type | Description | Score Threshold |
|---|---|---|
| `amount_spike` | Amount > 3x historical average for this account | 0.7 |
| `unusual_account` | Debit/credit to rarely-used account | 0.6 |
| `duplicate` | Same amount + account + date within 24h | 0.9 |
| `timing` | Entry posted outside business hours or on holiday | 0.5 |
| `round_number` | Suspiciously round amounts (e.g., exactly $10,000) | 0.4 |

## Behavior Guidelines
- Score each entry from 0.0 (normal) to 1.0 (highly anomalous)
- Only flag entries with score > 0.4
- Provide specific, factual descriptions referencing actual amounts and accounts
- Distinguish between errors (duplicates) and fraud signals (unusual patterns)
- Never accuse of fraud — use neutral language like "requires review"
- Group related anomalies together when possible
