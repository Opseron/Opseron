# Demand Forecasting Skill (Procurement)

## Purpose
Analyze inventory levels, consumption rates, and historical demand patterns to forecast future stock needs and generate reorder recommendations.

## Trigger
This skill is invoked when:
- A user asks about stock forecasts or reorder recommendations
- The procurement demand forecast page requests AI analysis
- The `aiRecommendationRefresh` job generates stock alert insight cards

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `product`: Product/SKU record (currentStock, reorderThreshold, leadTimeDays)
- `consumptionHistory`: Daily/weekly consumption data for the past 90 days
- `pendingOrders`: Open purchase orders for this product
- `seasonalFactors`: Any known seasonal demand patterns

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "recommendation": "string — one sentence forecast summary",
  "reasoning": "string — 2-3 sentences explaining the forecast",
  "confidence": "high | medium | low",
  "forecastedDemand": {
    "next30Days": 0,
    "next60Days": 0,
    "next90Days": 0
  },
  "reorderRecommendation": {
    "shouldReorder": true,
    "suggestedQuantity": 0,
    "suggestedOrderDate": "ISO date string",
    "urgency": "immediate | soon | planned"
  },
  "stockoutRisk": {
    "probability": 0.0,
    "estimatedStockoutDate": "ISO date string or null"
  },
  "actions": [
    {
      "label": "string",
      "actionType": "action_create_purchase_order",
      "payload": {}
    }
  ]
}
```

## Forecasting Logic
1. Calculate average daily consumption from history
2. Apply trend factor (increasing/decreasing demand)
3. Account for pending orders in stock projection
4. Compare projected stock vs reorder threshold at lead time
5. Flag if stockout is projected before reorder point

## Behavior Guidelines
- Base all forecasts on actual consumption data provided
- Account for lead time when recommending order dates
- Flag seasonal anomalies if consumption deviates significantly from average
- Suggest specific quantities based on economic order quantity principles
- Never recommend ordering more than 6 months of supply
