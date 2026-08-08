# Objection Handling Skill

## Purpose
Identify likely objections a prospect may raise and provide tailored response scripts to help the sales rep address them effectively.

## Trigger
This skill is invoked when:
- A user asks how to handle objections on an opportunity
- The `objection_handling` skill type is passed to the AI recommendations endpoint
- An activity notes a prospect concern or objection

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `opportunity`: The opportunity record (stage, amount, industry, notes)
- `activities`: Recent activities that may contain objection signals
- `account`: The customer account (size, industry, existing products)

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "recommendation": "string — one sentence summary of likely objections",
  "reasoning": "string — 2-3 sentences on why these objections are likely",
  "confidence": "high | medium | low",
  "objections": [
    {
      "objection": "string — the objection the prospect may raise",
      "likelihood": "high | medium | low",
      "responseScript": "string — suggested response (2-4 sentences)",
      "followUpQuestion": "string — question to ask after the response"
    }
  ],
  "actions": [
    {
      "label": "string",
      "actionType": "schedule_call | send_email | create_task",
      "payload": {}
    }
  ]
}
```

## Common Objection Categories
- **Price**: "It's too expensive" / "We don't have budget"
- **Timing**: "Not the right time" / "We're busy right now"
- **Need**: "We already have a solution" / "We don't need this"
- **Authority**: "I need to check with my manager"
- **Trust**: "We've never heard of you" / "Can you prove ROI?"

## Behavior Guidelines
- Identify objections based on the deal stage and any signals in activities
- Provide empathetic, non-pushy response scripts
- Each response should acknowledge the concern before addressing it
- Include a follow-up question to keep the conversation moving
- Limit to the 3 most likely objections to keep it actionable
