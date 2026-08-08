# Budget Alerting Skill (Financial Control)

## Purpose
Monitor budget vs actuals in real time. Alert finance teams when spending approaches or exceeds thresholds. Identify cost overruns, seasonal trends, and recommend corrective actions.

## Trigger
This skill is invoked when:
- Daily scheduled budget check runs
- A journal entry or expense is posted
- Manager requests budget status report
- Period-end reporting is generated

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `budget`: Budget record (budgetId, fiscalYear, period, departmentId, totalPlanned, status, lineItems)
- `budgetLines`: Budget line breakdown (accountCode, accountName, plannedAmount, category)
- `actualSpending`: Aggregated actuals from journal entries and expenses (accountCode, accountName, actualAmount, transactionCount, lastTransactionDate)
- `periodInfo`: Fiscal period details (periodStart, periodEnd, daysElapsed, daysRemaining, periodType: monthly|quarterly|yearly)
- `departmentInfo`: Department details (name, managerId, historicalSpendingTrend)
- `varianceThreshold`: Alert thresholds configured (warningAt%, criticalAt%, currency)

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "budgetId": "string",
  "periodStatus": "on_track | at_risk | over_budget | severely_over_budget",
  "overallVariance": 0,
  "overallVariancePercent": 0,
  "projectedOverage": 0,
  "daysRemaining": 0,
  "spendingRate": "accelerated | normal | decelerated",
  "lineAlerts": [
    {
      "accountCode": "string",
      "accountName": "string",
      "plannedAmount": 0,
      "actualAmount": 0,
      "variance": 0,
      "variancePercent": 0,
      "severity": "ok | warning | critical",
      "threshold": "string",
      "trend": "increasing | stable | decreasing",
      "topCategories": [
        {
          "category": "string",
          "amount": 0,
          "transactionCount": 0
        }
      ]
    }
  ],
  "anomalies": [
    {
      "type": "spike | unusual_category | recurring | seasonal",
      "severity": "info | warning | critical",
      "description": "string",
      "accountCode": "string",
      "amount": 0
    }
  ],
  "recommendations": [
    {
      "priority": "high | medium | low",
      "action": "string",
      "targetAccount": "string",
      "savingsPotential": 0,
      "reason": "string"
    }
  ],
  "reasoning": "string — 2-3 sentences on overall budget health"
}
```

## Alert Severity Rules

### Overall Period Status
- **on_track**: Actual ≤ planned × (elapsed_period_ratio × 1.05)
- **at_risk**: Actual between planned × (elapsed_period_ratio × 1.05) and planned × threshold
- **over_budget**: Actual exceeds planned × warning threshold
- **severely_over_budget**: Actual exceeds planned × critical threshold

### Line Item Alerts
- **ok**: Variance within threshold for elapsed period
- **warning**: Variance exceeds warning threshold (default 80%)
- **critical**: Variance exceeds critical threshold (default 95%) OR spending rate is 2x+ expected

### Spending Rate Analysis
- **accelerated**: Spending pace > expected based on days elapsed
- **normal**: Spending pace within ±20% of expected
- **decelerated**: Spending pace < expected (possible delayed projects)

### Anomaly Detection
- **spike**: Single transaction > 2x the monthly average for that account
- **unusual_category**: Spending in account code that rarely has transactions
- **recurring**: Same vendor/merchant charged repeatedly at regular intervals
- **seasonal**: Spending pattern matches historical seasonal trends

## Threshold Defaults
- Warning threshold: 80% of planned amount consumed
- Critical threshold: 95% of planned amount consumed
- Spike detection: > 2x monthly average
- Days-before-end warning: 5 days before period close

## Behavior Guidelines
- Always project end-of-period spending based on current rate
- Compare against same period last year if data available
- Flag departments with historically underspending that suddenly spike
- Identify line items that can be cut vs must-honour
- Consider commitments (POs not yet invoiced) in projection
- Prioritize alerts by financial impact and urgency
