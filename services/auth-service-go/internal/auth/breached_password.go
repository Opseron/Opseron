package auth

import (
	"fmt"

	"github.com/mattevans/pwned-passwords"
)

type BreachResult struct {
	Breached bool   `json:"breached"`
	Message  string `json:"message"`
}

var pwnedClient = hibp.NewClient()

func CheckBreached(password string) *BreachResult {
	compromised, err := pwnedClient.Compromised(password)
	if err != nil {
		return &BreachResult{
			Breached: false,
			Message:  fmt.Sprintf("Could not check breach status: %v", err),
		}
	}
	if compromised {
		return &BreachResult{
			Breached: true,
			Message:  "This password has been exposed in a known data breach. Please choose a different password.",
		}
	}
	return &BreachResult{Breached: false, Message: "Password not found in known data breaches"}
}
