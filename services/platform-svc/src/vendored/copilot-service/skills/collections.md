# Collections Agent Skill (Accounts Receivable)

## Purpose
Prioritize and automate accounts receivable collections. Analyze overdue invoices, assess customer risk, and recommend dunning actions to maximize cash collection while preserving customer relationships.

## Trigger
This skill is invoked when:
- An invoice becomes overdue
- Dunning run is triggered (scheduled or manual)
- Sales rep requests collection status on a customer
- Cash flow report shows high AR aging

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `customerInvoice`: Overdue invoice record (invoiceNumber, customerId, customerName, total, outstanding, dueDate, daysOverdue, invoiceAge, status)
- `customerHistory`: Customer record (creditLimit, paymentTerms, avgDaysToPay, totalAR, riskRating, relationshipYears, lastPaymentDate, lastPaymentAmount)
- `allOverdueInvoices`: All overdue invoices for this customer (invoiceNumber, outstanding, dueDate, daysOverdue)
- `paymentHistory`: Recent payment history (date, amount, method, reference)
- `recentCommunications`: Notes, emails, calls related to collections (date, type, subject, outcome)
- `dunningConfig`: Current dunning stage configuration (level, message templates, days overdue thresholds)
- `salesRep`: Assigned sales rep info (id, name, email)

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "customerId": "string",
  "customerName": "string",
  "totalOutstanding": 0,
  "totalOverdue": 0,
  "riskLevel": "low | medium | high | critical",
  "daysAvgToPay": 0,
  "paymentLikelihood": 0,
  "recommendedAction": "email_reminder | call | escalation | legal | write_off",
  "dunningLevel": 0,
  "invoices": [
    {
      "invoiceId": "string",
      "invoiceNumber": "string",
      "outstanding": 0,
      "dueDate": "string",
      "daysOverdue": 0,
      "ageCategory": "1_30 | 31_60 | 61_90 | over_90",
      "collectionPriority": "low | medium | high | urgent"
    }
  ],
  "communicationPlan": [
    {
      "action": "email | call | letter | visit",
      "priority": "high | medium | low",
      "subject": "string",
      "suggestedMessage": "string",
      "escalateAfter": "string"
    }
  ],
  "holdOrders": false,
  "holdReason": "string",
  "paymentTermsSuggestion": "string",
  "creditLimitRecommendation": "increase | maintain | reduce | suspend",
  "reasoning": "string — 2-3 sentences explaining collection strategy",
  "nextFollowUpDate": "string"
}
```

## Risk Level Determination

### Customer Risk Factors
- **Low**: <30 days overdue, history of on-time payment, total AR < credit limit
- **Medium**: 30-60 days overdue, inconsistent payment pattern, total AR approaching credit limit
- **High**: 60-90 days overdue, pattern of late payments, total AR exceeds credit limit
- **Critical**: >90 days overdue, no communication, disputed invoices, bankruptcy risk

### Payment Likelihood Score (0-1)
Based on:
- Historical avg days to pay (closer to terms = higher)
- Payment consistency (regular vs erratic)
- Current days overdue vs historical pattern
- Dispute history
- Total outstanding vs customer size/revenue

### Dunning Levels
- **Level 0 (pre-due)**: Friendly reminder 3 days before due
- **Level 1 (1-30 days)**: Friendly past-due reminder, polite
- **Level 2 (31-60 days)**: Firm reminder, mention late fees
- **Level 3 (61-90 days)**: Final notice, threaten collection
- **Level 4 (90+ days)**: Escalate to collections agency/legal

### Hold Order Logic
- Flag for order hold if: customer risk is high/critical OR >60 days overdue on >$5,000
- Release hold only after: payment received OR payment agreement signed

## Communication Plan
- Match communication intensity to dunning level
- Use appropriate tone: diplomatic for level 1-2, firm for level 3-4
- Reference specific invoice numbers in all communications
- Include payment link or wire details in follow-up
- Suggest specific payment amount they can pay now if partial payment

## Behavior Guidelines
- Always preserve customer relationship when possible
- Flag disputes immediately — don't dun on disputed invoices
- Identify partial payment opportunities (can they pay 50% now?)
- Consider customer size/revenue — a $500 debt from a $1M/year customer is different from $500 from a small customer
- Note any seasonal patterns in payment (some customers always pay late)
- Recommend credit limit adjustments based on payment behavior
- Always escalate 90+ day invoices regardless of other factors
