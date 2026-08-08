# Competitive Intelligence Skill

## Purpose
Identify competitive threats in a sales opportunity and provide positioning guidance to help the sales rep win against competitors.

## Trigger
This skill is invoked when:
- A user asks about competitors or competitive positioning on an opportunity
- The `competitive_intel` skill type is passed to the AI recommendations endpoint
- Competitor names are mentioned in opportunity notes or activities

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `opportunity`: The opportunity record including any notes mentioning competitors
- `activities`: Recent activities that may reference competitor discussions
- `account`: The customer account with industry and size information

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "recommendation": "string — one sentence competitive positioning summary",
  "reasoning": "string — 2-3 sentences on competitive landscape",
  "confidence": "high | medium | low",
  "competitors": [
    {
      "name": "string",
      "threat": "high | medium | low",
      "strengths": ["string"],
      "weaknesses": ["string"],
      "counterPoints": ["string — how to position against this competitor"]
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

## Behavior Guidelines
- Only identify competitors explicitly mentioned in the context
- Provide specific, factual counter-positioning points
- Focus on the customer's pain points and how the platform addresses them better
- Suggest a battle card or competitive comparison document if relevant
- Never disparage competitors — focus on differentiation
- If no competitors are mentioned, note that and suggest proactively asking the prospect
