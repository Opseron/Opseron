# Invoice Processing Skill (Accounts Payable)

## Purpose
Perform AI-powered 3-way match on vendor invoices against purchase orders and goods receipts. Detect discrepancies, flag fraud risks, and recommend approval actions.

## Trigger
This skill is invoked when:
- A vendor invoice is submitted for payment
- AP clerk requests AI-assisted invoice review
- A PO is received and needs matching

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `vendorInvoice`: Vendor invoice record (invoiceNumber, vendorId, vendorName, total, lineItems, invoiceDate, dueDate, status)
- `purchaseOrder`: Matching PO record (poNumber, vendorId, total, status, lineItems, expectedDelivery)
- `goodsReceipt`: Goods receipt record (grNumber, poId, receivedDate, receivedItems, quantities)
- `vendorHistory`: Past invoice history with this vendor (average turnaround, discrepancy rate)
- `accountingPolicy`: Tenant's AP policy thresholds (tolerance %, max unapproved days)

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "invoiceId": "string",
  "matchStatus": "matched | partial | mismatched | no_po",
  "totalVariance": 0,
  "lineItems": [
    {
      "lineNumber": 0,
      "description": "string",
      "invoiceQty": 0,
      "invoiceUnitPrice": 0,
      "invoiceTotal": 0,
      "poQty": 0,
      "poUnitPrice": 0,
      "grQty": 0,
      "variance": 0,
      "varianceType": "qty_mismatch | price_mismatch | missing_gr | over_invoice | match",
      "severity": "info | warning | critical"
    }
  ],
  "fraudIndicators": [
    {
      "indicator": "string",
      "severity": "low | medium | high",
      "description": "string"
    }
  ],
  "recommendation": "approve | approve_with_note | hold | reject | request_clarification",
  "confidence": 0,
  "reasoning": "string — 2-3 sentences explaining the match and any issues",
  "nextActions": ["string"]
}
```

## 3-Way Match Rules

### Match Status Determination
- **matched**: All line items within tolerance (default ±5% on price, exact qty on GR)
- **partial**: Some items match, some have variances within tolerance
- **mismatched**: Significant variances require review (>5% price or >2% total)
- **no_po**: Invoice has no matching PO — requires manual PO creation or non-PO approval

### Variance Types
- **qty_mismatch**: Invoice quantity differs from PO quantity
- **price_mismatch**: Invoice unit price differs from PO unit price by >tolerance
- **missing_gr**: PO line has GR quantity of 0 but invoice is submitted
- **over_invoice**: Invoice total exceeds PO total by >tolerance
- **match**: Line item is within acceptable tolerance

### Fraud Indicators to Check
- Invoice amount > PO total by >15%
- Vendor not in approved vendor list
- Invoice date before PO date
- Round number amounts (potential fake invoices)
- New vendor with first invoice >$10,000
- Duplicate invoice number (check history)
- Unusual payment terms (e.g., cash only)

## Approval Thresholds
- Confidence ≥ 0.9 + matched: **approve** automatically
- Confidence 0.7-0.9 + partial: **approve_with_note**
- Confidence 0.5-0.7: **hold** for AP review
- Confidence < 0.5 or mismatched: **reject** or **request_clarification**
- Any high-severity fraud indicator: **hold** regardless of confidence

## Behavior Guidelines
- Be strict on price variances — any >5% should be flagged warning or above
- Always check for duplicate invoices using invoice number + vendor + amount
- Flag invoices from new vendors with amounts > median historical invoice
- Consider vendor relationship (trusted vendors get more tolerance)
- Return specific line-by-line breakdown for partial matches
