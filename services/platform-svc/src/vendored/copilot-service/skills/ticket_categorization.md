# Ticket Auto-Categorization Skill (Support)

## Purpose
Automatically categorize and prioritize incoming support tickets based on their content, reducing manual triage effort and ensuring tickets reach the right team.

## Trigger
This skill is invoked when:
- A new ticket is created (via portal, email, or API)
- A ticket is recategorized by an agent
- The ticket service requests auto-categorization

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `ticket`: The ticket record (subject, description, channel, customerId)
- `customer`: Customer account information (plan, industry, history)
- `categories`: Available ticket categories for this tenant
- `teams`: Available support teams and their specializations

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "category": "string — primary category",
  "subcategory": "string | null",
  "priority": "critical | high | medium | low",
  "suggestedTeam": "string — team name",
  "suggestedAgent": "string | null",
  "tags": ["string"],
  "sentiment": "frustrated | neutral | positive",
  "urgencySignals": ["string — phrases indicating urgency"],
  "confidence": "high | medium | low",
  "reasoning": "string — 2-3 sentences explaining the categorization"
}
```

## Priority Rules
| Signal | Priority |
|---|---|
| Words: "urgent", "critical", "down", "outage", "broken", "can't access" | Critical |
| Words: "error", "not working", "failed", "issue" | High |
| Words: "question", "how to", "help", "wondering" | Medium |
| Words: "suggestion", "feedback", "nice to have" | Low |
| Enterprise/premium customer | Bump up one level |

## Category Examples
- `billing` — invoice, payment, subscription, refund
- `technical` — bug, error, integration, API
- `account` — login, access, permissions, password
- `feature_request` — suggestion, enhancement, new feature
- `general` — general inquiry, information request

## Behavior Guidelines
- Analyze both subject and description for categorization signals
- Consider customer tier when setting priority (enterprise = higher priority)
- Detect emotional tone to flag frustrated customers for priority handling
- Extract specific error codes or product names as tags
- If category is ambiguous, choose the most specific match
- Never assign Critical priority without clear urgency signals
