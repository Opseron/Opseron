package handlers

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog/log"
	stripe "github.com/stripe/stripe-go/v81"
	"github.com/stripe/stripe-go/v81/client"
	"github.com/stripe/stripe-go/v81/webhook"
)

type BillingHandler struct {
	db     *pgxpool.Pool
	stripe *client.API
}

func NewBillingHandler(db *pgxpool.Pool) *BillingHandler {
	h := &BillingHandler{db: db}
	key := os.Getenv("STRIPE_SECRET_KEY")
	if key != "" {
		h.stripe = &client.API{}
		h.stripe.Init(key, nil)
	}
	return h
}

func (h *BillingHandler) notConfigured(c *gin.Context) {
	c.JSON(503, gin.H{"error": "Billing is not configured. Set STRIPE_SECRET_KEY to enable Stripe."})
}

// ── GET /billing/plans ────────────────────────────────────────────────────────

type Plan struct {
	ID                string   `json:"id"`
	Name              string   `json:"name"`
	MaxSeats          int      `json:"maxSeats"`
	StripePriceIdMonthly string `json:"stripePriceIdMonthly"`
	StripePriceIdAnnual  string `json:"stripePriceIdAnnual"`
	ModuleEntitlements []string `json:"moduleEntitlements"`
}

var plans = []Plan{
	{
		ID: "starter",
		Name: "Starter",
		MaxSeats: 5,
		StripePriceIdMonthly: "",
		StripePriceIdAnnual: "",
		ModuleEntitlements: []string{"crm", "leads", "hr", "tickets", "config", "reports"},
	},
	{
		ID: "growth",
		Name: "Growth",
		MaxSeats: 50,
		StripePriceIdMonthly: "",
		StripePriceIdAnnual: "",
		ModuleEntitlements: []string{"crm", "leads", "quotations", "marketing", "finance", "hr", "tickets", "knowledge", "projects", "commerce", "vendors", "presales", "reports", "config", "developer", "compliance"},
	},
	{
		ID: "enterprise",
		Name: "Enterprise",
		MaxSeats: -1,
		StripePriceIdMonthly: "",
		StripePriceIdAnnual: "",
		ModuleEntitlements: []string{},
	},
}

func (h *BillingHandler) ListPlans(c *gin.Context) { c.JSON(200, plans) }

// ── POST /billing/setup-intent ────────────────────────────────────────────────

func (h *BillingHandler) SetupIntent(c *gin.Context) {
	if h.stripe == nil { h.notConfigured(c); return }
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(401, gin.H{"error": "Unauthorized"}); return }

	customerID := h.ensureStripeCustomer(c, tenantID)
	if customerID == "" { return }

	params := &stripe.SetupIntentParams{Customer: stripe.String(customerID)}
	params.AddExpand("payment_method_types")
	si, err := h.stripe.SetupIntents.New(params)
	if err != nil { c.JSON(500, gin.H{"error": err.Error()}); return }
	c.JSON(200, gin.H{"clientSecret": si.ClientSecret})
}

// ── POST /billing/create-subscription ────────────────────────────────────────

func (h *BillingHandler) CreateSubscription(c *gin.Context) {
	if h.stripe == nil { h.notConfigured(c); return }
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(401, gin.H{"error": "Unauthorized"}); return }

	var body struct {
		PlanID          string `json:"planId" binding:"required"`
		SeatCount       int    `json:"seatCount" binding:"required,min=1"`
		BillingCycle    string `json:"billingCycle" binding:"required"`
		PaymentMethodID string `json:"paymentMethodId" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil { c.JSON(400, gin.H{"error": err.Error()}); return }

	customerID := h.ensureStripeCustomer(c, tenantID)
	if customerID == "" { return }

	// Attach payment method
	_, err := h.stripe.PaymentMethods.Attach(body.PaymentMethodID, &stripe.PaymentMethodAttachParams{Customer: stripe.String(customerID)})
	if err != nil { c.JSON(402, gin.H{"error": err.Error()}); return }

	priceID := os.Getenv("STRIPE_PRICE_" + body.PlanID + "_" + body.BillingCycle)
	qty := int64(body.SeatCount)
	sub, err := h.stripe.Subscriptions.New(&stripe.SubscriptionParams{
		Customer: stripe.String(customerID),
		Items:    []*stripe.SubscriptionItemsParams{{Price: stripe.String(priceID), Quantity: stripe.Int64(qty)}},
	})
	if err != nil { c.JSON(402, gin.H{"error": err.Error()}); return }

	_, _ = h.db.Exec(c.Request.Context(),
		`UPDATE auth_tenants SET stripe_customer_id=$2, stripe_subscription_id=$3,
		 plan_id=$4, seat_count=$5, subscription_status=$6, updated_at=NOW() WHERE id=$1`,
		tenantID, customerID, sub.ID, body.PlanID, body.SeatCount, string(sub.Status))

	c.JSON(200, gin.H{"subscriptionId": sub.ID, "status": sub.Status})
}

// ── GET /billing/subscription ─────────────────────────────────────────────────

func (h *BillingHandler) GetSubscription(c *gin.Context) {
	if h.stripe == nil { c.JSON(200, gin.H{"subscription": nil}); return }
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(401, gin.H{"error": "Unauthorized"}); return }

	var subID, planID *string
	var seatCount int
	_ = h.db.QueryRow(c.Request.Context(),
		`SELECT stripe_subscription_id, plan_id, seat_count FROM auth_tenants WHERE id = $1`, tenantID,
	).Scan(&subID, &planID, &seatCount)

	if subID == nil { c.JSON(200, gin.H{"subscription": nil}); return }

	sub, err := h.stripe.Subscriptions.Get(*subID, nil)
	if err != nil { c.JSON(200, gin.H{"subscription": nil}); return }

	c.JSON(200, gin.H{"subscription": gin.H{
		"id": sub.ID, "status": sub.Status, "planId": planID, "seatCount": seatCount,
	}})
}

// ── POST /billing/update-seats ────────────────────────────────────────────────

func (h *BillingHandler) UpdateSeats(c *gin.Context) {
	if h.stripe == nil { h.notConfigured(c); return }
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(401, gin.H{"error": "Unauthorized"}); return }

	var body struct{ SeatCount int `json:"seatCount" binding:"required,min=1"` }
	if err := c.ShouldBindJSON(&body); err != nil { c.JSON(400, gin.H{"error": err.Error()}); return }

	var subID *string
	_ = h.db.QueryRow(c.Request.Context(), `SELECT stripe_subscription_id FROM auth_tenants WHERE id = $1`, tenantID).Scan(&subID)
	if subID == nil { c.JSON(400, gin.H{"error": "No active subscription"}); return }

	sub, err := h.stripe.Subscriptions.Get(*subID, nil)
	if err != nil || len(sub.Items.Data) == 0 { c.JSON(400, gin.H{"error": "Subscription has no items"}); return }

	_, err = h.stripe.Subscriptions.Update(*subID, &stripe.SubscriptionParams{
		Items: []*stripe.SubscriptionItemsParams{{ID: stripe.String(sub.Items.Data[0].ID), Quantity: stripe.Int64(int64(body.SeatCount))}},
	})
	if err != nil { c.JSON(500, gin.H{"error": err.Error()}); return }

	_, _ = h.db.Exec(c.Request.Context(), `UPDATE auth_tenants SET seat_count=$2, updated_at=NOW() WHERE id=$1`, tenantID, body.SeatCount)
	c.JSON(200, gin.H{"seatCount": body.SeatCount})
}

// ── POST /billing/upgrade-plan ────────────────────────────────────────────────

func (h *BillingHandler) UpgradePlan(c *gin.Context) {
	if h.stripe == nil { h.notConfigured(c); return }
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(401, gin.H{"error": "Unauthorized"}); return }

	var body struct {
		PlanID       string `json:"planId" binding:"required"`
		BillingCycle string `json:"billingCycle" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil { c.JSON(400, gin.H{"error": err.Error()}); return }

	var subID *string
	_ = h.db.QueryRow(c.Request.Context(), `SELECT stripe_subscription_id FROM auth_tenants WHERE id = $1`, tenantID).Scan(&subID)
	if subID == nil { c.JSON(400, gin.H{"error": "No active subscription"}); return }

	sub, err := h.stripe.Subscriptions.Get(*subID, nil)
	if err != nil || len(sub.Items.Data) == 0 { c.JSON(400, gin.H{"error": "Subscription has no items"}); return }

	priceID := os.Getenv("STRIPE_PRICE_" + body.PlanID + "_" + body.BillingCycle)
	_, err = h.stripe.Subscriptions.Update(*subID, &stripe.SubscriptionParams{
		Items: []*stripe.SubscriptionItemsParams{{ID: stripe.String(sub.Items.Data[0].ID), Price: stripe.String(priceID)}},
	})
	if err != nil { c.JSON(500, gin.H{"error": err.Error()}); return }

	_, _ = h.db.Exec(c.Request.Context(), `UPDATE auth_tenants SET plan_id=$2, updated_at=NOW() WHERE id=$1`, tenantID, body.PlanID)
	c.JSON(200, gin.H{"planId": body.PlanID, "status": "updated"})
}

// ── GET /billing/invoices ─────────────────────────────────────────────────────

func (h *BillingHandler) ListInvoices(c *gin.Context) {
	if h.stripe == nil { c.JSON(200, gin.H{"invoices": []interface{}{}}); return }
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(401, gin.H{"error": "Unauthorized"}); return }

	var customerID *string
	_ = h.db.QueryRow(c.Request.Context(), `SELECT stripe_customer_id FROM auth_tenants WHERE id = $1`, tenantID).Scan(&customerID)
	if customerID == nil { c.JSON(200, gin.H{"invoices": []interface{}{}}); return }

	iter := h.stripe.Invoices.List(&stripe.InvoiceListParams{Customer: customerID})
	var invoices []map[string]interface{}
	count := 0
	for iter.Next() && count < 12 {
		inv := iter.Invoice()
		invoices = append(invoices, map[string]interface{}{
			"id": inv.ID, "number": inv.Number, "status": inv.Status,
			"amountDue": inv.AmountDue, "amountPaid": inv.AmountPaid,
			"currency": inv.Currency, "created": time.Unix(inv.Created, 0),
			"hostedInvoiceUrl": inv.HostedInvoiceURL, "invoicePdf": inv.InvoicePDF,
		})
		count++
	}
	if invoices == nil { invoices = []map[string]interface{}{} }
	c.JSON(200, gin.H{"invoices": invoices})
}

// ── POST /billing/update-payment-method ──────────────────────────────────────

func (h *BillingHandler) UpdatePaymentMethod(c *gin.Context) {
	if h.stripe == nil { h.notConfigured(c); return }
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(401, gin.H{"error": "Unauthorized"}); return }

	var body struct{ PaymentMethodID string `json:"paymentMethodId" binding:"required"` }
	if err := c.ShouldBindJSON(&body); err != nil { c.JSON(400, gin.H{"error": err.Error()}); return }

	var customerID *string
	_ = h.db.QueryRow(c.Request.Context(), `SELECT stripe_customer_id FROM auth_tenants WHERE id = $1`, tenantID).Scan(&customerID)
	if customerID == nil { c.JSON(400, gin.H{"error": "No Stripe customer found"}); return }

	_, err := h.stripe.PaymentMethods.Attach(body.PaymentMethodID, &stripe.PaymentMethodAttachParams{Customer: customerID})
	if err != nil { c.JSON(500, gin.H{"error": err.Error()}); return }
	c.JSON(200, gin.H{"status": "updated"})
}

// ── POST /billing/cancel-subscription ────────────────────────────────────────

func (h *BillingHandler) CancelSubscription(c *gin.Context) {
	if h.stripe == nil { h.notConfigured(c); return }
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(401, gin.H{"error": "Unauthorized"}); return }

	var subID *string
	_ = h.db.QueryRow(c.Request.Context(), `SELECT stripe_subscription_id FROM auth_tenants WHERE id = $1`, tenantID).Scan(&subID)
	if subID == nil { c.JSON(400, gin.H{"error": "No active subscription"}); return }

	sub, err := h.stripe.Subscriptions.Update(*subID, &stripe.SubscriptionParams{CancelAtPeriodEnd: stripe.Bool(true)})
	if err != nil { c.JSON(500, gin.H{"error": err.Error()}); return }

	_, _ = h.db.Exec(c.Request.Context(), `UPDATE auth_tenants SET subscription_status='canceled', updated_at=NOW() WHERE id=$1`, tenantID)
	c.JSON(200, gin.H{"status": sub.Status, "cancelAtPeriodEnd": sub.CancelAtPeriodEnd})
}

// ── POST /billing/webhook ─────────────────────────────────────────────────────

func (h *BillingHandler) Webhook(c *gin.Context) {
	if h.stripe == nil { h.notConfigured(c); return }

	body, err := io.ReadAll(c.Request.Body)
	if err != nil { c.JSON(400, gin.H{"error": "Cannot read body"}); return }

	sig := c.GetHeader("Stripe-Signature")
	secret := os.Getenv("STRIPE_WEBHOOK_SECRET")

	event, err := webhook.ConstructEvent(body, sig, secret)
	if err != nil {
		c.JSON(400, gin.H{"error": "Webhook signature verification failed"})
		return
	}

	ctx := c.Request.Context()

	switch event.Type {
	case "invoice.payment_succeeded":
		var inv stripe.Invoice
		if err := json.Unmarshal(event.Data.Raw, &inv); err == nil && inv.Subscription != nil {
			_, _ = h.db.Exec(ctx,
				`UPDATE auth_tenants SET subscription_status='active', trial_active=false,
				 grace_period_ends_at=NULL, updated_at=NOW()
				 WHERE stripe_subscription_id=$1`, inv.Subscription.ID)
		}

	case "invoice.payment_failed":
		var inv stripe.Invoice
		if err := json.Unmarshal(event.Data.Raw, &inv); err == nil && inv.Subscription != nil {
			grace := time.Now().Add(7 * 24 * time.Hour)
			_, _ = h.db.Exec(ctx,
				`UPDATE auth_tenants SET subscription_status='past_due', grace_period_ends_at=$2, updated_at=NOW()
				 WHERE stripe_subscription_id=$1`, inv.Subscription.ID, grace)
		}

	case "customer.subscription.updated":
		var sub stripe.Subscription
		if err := json.Unmarshal(event.Data.Raw, &sub); err == nil {
			seatCount := int64(1)
			if len(sub.Items.Data) > 0 { seatCount = sub.Items.Data[0].Quantity }
			_, _ = h.db.Exec(ctx,
				`UPDATE auth_tenants SET subscription_status=$2, seat_count=$3, updated_at=NOW()
				 WHERE stripe_subscription_id=$1`, sub.ID, string(sub.Status), seatCount)
		}

	case "customer.subscription.deleted":
		var sub stripe.Subscription
		if err := json.Unmarshal(event.Data.Raw, &sub); err == nil {
			_, _ = h.db.Exec(ctx,
				`UPDATE auth_tenants SET subscription_status='canceled', updated_at=NOW()
				 WHERE stripe_subscription_id=$1`, sub.ID)
		}

	default:
		log.Debug().Str("type", string(event.Type)).Msg("unhandled stripe event")
	}

	c.JSON(200, gin.H{"received": true})
}

// ── helper ────────────────────────────────────────────────────────────────────

func (h *BillingHandler) ensureStripeCustomer(c *gin.Context, tenantID string) string {
	var customerID *string
	var tenantName string
	_ = h.db.QueryRow(c.Request.Context(),
		`SELECT stripe_customer_id, name FROM auth_tenants WHERE id = $1`, tenantID,
	).Scan(&customerID, &tenantName)

	if customerID != nil && *customerID != "" {
		return *customerID
	}

	cust, err := h.stripe.Customers.New(&stripe.CustomerParams{
		Name:   stripe.String(tenantName),
		Params: stripe.Params{Metadata: map[string]string{"tenantId": tenantID}},
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return ""
	}

	_, _ = h.db.Exec(c.Request.Context(),
		`UPDATE auth_tenants SET stripe_customer_id=$2, updated_at=NOW() WHERE id=$1`, tenantID, cust.ID)
	return cust.ID
}
