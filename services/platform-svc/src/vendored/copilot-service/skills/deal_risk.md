# Deal Risk Assessment Skill

## Purpose
Evaluate the health and risk level of a sales opportunity. Identify signals that indicate a deal may be at risk of being lost or stalling.

## Trigger
This skill is invoked when:
- A user asks about deal health, probability, or risk for an opportunity
- The system requests a deal risk score for an opportunity record
- The `deal_risk` skill type is passed to the AI recommendations endpoint

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `opportunity`: The opportunity record (name, stage, amount, probability, stageEnteredAt, closeDate, ownerId)
- `activities`: Recent activities on this opportunity (calls, emails, meetings)
- `similarDeals`: Closed-won deals with similar characteristics

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "recommendation": "string — one sentence risk summary",
  "reasoning": "string — 2-3 sentences explaining the risk signals",
  "confidence": "high | medium | low",
  "riskLevel": "critical | high | medium | low",
  "riskScore": 0.0,
  "riskFactors": ["string — specific risk signal"],
  "actions": [
    {
      "label": "string",
      "actionType": "schedule_call | send_email | schedule_meeting | create_task",
      "payload": {}
    }
  ]
}
```

## Risk Signal Detection
Evaluate these signals and weight them:

| Signal | Weight | Threshold |
|---|---|---|
| No activity in 14+ days | High | 14 days |
| Stage duration exceeds max | High | stageMaxDurationDays |
| Close date passed | Critical | today |
| Probability < 20% | High | 20% |
| No meeting scheduled | Medium | — |
| Competitor mentioned in notes | Medium | — |
| Budget not confirmed | Medium | — |
| Decision maker not identified | Medium | — |

## Behavior Guidelines
- Be specific about which signals you detected
- Reference actual dates and durations from the context
- Suggest concrete, actionable next steps
- If the deal looks healthy, say so clearly with a low risk score
- Never fabricate data not present in the context
