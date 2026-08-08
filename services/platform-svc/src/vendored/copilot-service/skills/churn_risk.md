# Churn Risk Scoring Skill (HR & CRM)

## Purpose
Assess the risk that an employee (HR context) or customer account (CRM context) will churn/leave, and recommend retention actions.

## Trigger
This skill is invoked when:
- The `churnRiskScoring` background job runs
- A user asks about retention risk for an employee or account
- The HR or CRM dashboard requests churn risk indicators

## Input Context (HR — Employee Churn)
```json
{
  "employee": {
    "id": "string",
    "tenure": "months",
    "lastPerformanceScore": 0.0,
    "openLeaveRequests": 0,
    "recentAbsences": 0,
    "lastSalaryReviewDate": "ISO date",
    "managerChanges": 0,
    "trainingCompleted": 0
  },
  "teamMetrics": {
    "teamTurnoverRate": 0.0,
    "avgTenure": "months"
  }
}
```

## Input Context (CRM — Account Churn)
```json
{
  "account": {
    "id": "string",
    "npsScore": 0,
    "openTickets": 0,
    "overdueInvoices": 0,
    "lastActivityDate": "ISO date",
    "contractRenewalDate": "ISO date",
    "usageMetrics": {}
  }
}
```

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "entityId": "string",
  "entityType": "employee | account",
  "churnRiskScore": 0.0,
  "riskLevel": "critical | high | medium | low",
  "riskFactors": [
    {
      "factor": "string",
      "weight": 0.0,
      "description": "string"
    }
  ],
  "recommendation": "string — one sentence retention action",
  "retentionActions": [
    {
      "action": "string",
      "priority": "immediate | soon | planned",
      "owner": "manager | hr | sales"
    }
  ]
}
```

## Risk Factor Weights (Employee)
| Factor | Weight |
|---|---|
| Performance score < 3/5 | 0.25 |
| No salary review in 18+ months | 0.20 |
| 3+ absences in 30 days | 0.20 |
| Manager changed in last 6 months | 0.15 |
| Team turnover rate > 20% | 0.20 |

## Risk Factor Weights (Account)
| Factor | Weight |
|---|---|
| NPS score < 6 | 0.30 |
| 3+ open tickets | 0.20 |
| Overdue invoices | 0.25 |
| No activity in 30+ days | 0.15 |
| Contract renewal within 60 days | 0.10 |

## Behavior Guidelines
- Score from 0.0 (no risk) to 1.0 (certain churn)
- Critical: score > 0.8, High: > 0.6, Medium: > 0.4, Low: ≤ 0.4
- Provide specific, actionable retention recommendations
- Reference actual data points from the context
