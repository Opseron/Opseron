# Lead Scoring Skill (Marketing)

## Purpose
Score inbound leads based on demographic fit, behavioral signals, and engagement data to prioritize sales follow-up.

## Trigger
This skill is invoked when:
- A new lead is created or updated
- The marketing scoring engine requests AI-assisted scoring
- A user asks about lead quality or prioritization

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `lead`: Lead record (source, industry, company size, title, email domain)
- `engagementHistory`: Email opens, clicks, page visits, form submissions
- `scoringModel`: The active scoring model configuration (weights, thresholds)
- `idealCustomerProfile`: ICP definition for this tenant

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "leadId": "string",
  "totalScore": 0,
  "grade": "A | B | C | D",
  "isQualified": false,
  "scoreBreakdown": [
    {
      "category": "demographic | behavioral | engagement | firmographic",
      "score": 0,
      "maxScore": 0,
      "factors": [
        {
          "factor": "string",
          "points": 0,
          "reason": "string"
        }
      ]
    }
  ],
  "recommendation": "string — one sentence on lead quality",
  "suggestedAction": "qualify | nurture | disqualify | escalate_to_sales",
  "reasoning": "string — 2-3 sentences explaining the score"
}
```

## Scoring Categories

### Demographic (max 30 points)
- Job title matches buyer persona: +15
- Company size in target range: +10
- Industry match: +5

### Firmographic (max 20 points)
- Revenue in target range: +10
- Technology stack match: +10

### Behavioral (max 30 points)
- Visited pricing page: +15
- Downloaded content: +10
- Attended webinar: +5

### Engagement (max 20 points)
- Email open rate > 50%: +10
- Clicked CTA: +10

## Qualification Threshold
- Score ≥ 70: Qualified (grade A/B) → escalate to sales
- Score 40-69: Nurture (grade C) → continue marketing
- Score < 40: Low priority (grade D) → disqualify or long-term nurture

## Behavior Guidelines
- Base scores strictly on data provided in context
- Explain each scoring factor clearly
- Flag if the lead matches the ICP closely
- Suggest specific nurture content if not yet qualified
