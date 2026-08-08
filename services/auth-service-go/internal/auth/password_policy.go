package auth

import (
	"fmt"

	"github.com/nbutton23/zxcvbn-go"
	passwordvalidator "github.com/wagslane/go-password-validator"
)

const minEntropy = 40

type ComplexityResult struct {
	Valid   bool     `json:"valid"`
	Message string   `json:"message"`
	Missing []string `json:"missing,omitempty"`
	Score   int      `json:"score"`
}

func CheckComplexity(password string, userInputs []string) *ComplexityResult {
	var missing []string

	if len(password) < 8 {
		missing = append(missing, "minimum 8 characters")
	}
	if len(password) > 128 {
		missing = append(missing, "maximum 128 characters")
	}

	strength := zxcvbn.PasswordStrength(password, userInputs)
	score := strength.Score

	if score < 2 {
		missing = append(missing, fmt.Sprintf("too weak (zxcvbn score %d/4, minimum 2)", score))
	}

	err := passwordvalidator.Validate(password, minEntropy)
	if err != nil {
		missing = append(missing, fmt.Sprintf("insufficient entropy: %v", err))
	}

	if len(missing) > 0 {
		return &ComplexityResult{
			Valid:   false,
			Message: fmt.Sprintf("Password is not strong enough: %s", missing[0]),
			Missing: missing,
			Score:   score,
		}
	}

	return &ComplexityResult{Valid: true, Message: "Password meets complexity requirements", Score: score}
}
