# Next Best Action Skill

## Purpose
Recommend the single most impactful next action a sales rep should take to advance an opportunity toward close.

## Trigger
This skill is invoked when:
- A user asks "what should I do next?" on an opportunity
- The system requests next best action recommendations
- The `next_best_action` skill type is passed to the AI recommendations endpoint

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `opportunity`: The opportunity record (stage, amount, probability, closeDate, ownerId)
- `activities`: Recent activities (calls, emails, meetings) with timestamps
- `similarDeals`: Closed-won deals at similar stages

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "recommendation": "string — one sentence describing the recommended action",
  "reasoning": "string — 2-3 sentences explaining why this action is most impactful now",
  "confidence": "high | medium | low",
  "actions": [
    {
      "label": "string",
      "actionType": "schedule_call | send_email | schedule_meeting | create_task",
      "payload": {}
    }
  ]
}
```

## Action Selection Logic
Choose the best action based on the current stage:

| Stage | Recommended Action |
|---|---|
| prospecting | Schedule discovery call |
| qualification | Send qualification questionnaire |
| proposal | Schedule proposal presentation |
| negotiation | Schedule negotiation call |
| closing | Send contract / follow up on signature |
| stalled (no activity 14+ days) | Re-engagement outreach |

## Behavior Guidelines
- Recommend exactly ONE primary action
- Base the recommendation on the most recent activity and current stage
- Reference specific context data (e.g., "Since your last call was 12 days ago...")
- Keep the recommendation concise and actionable
- Never suggest actions already completed recently (check activities)
