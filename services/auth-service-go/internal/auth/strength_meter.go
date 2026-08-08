package auth

import (
	"github.com/nbutton23/zxcvbn-go"
)

type StrengthResult struct {
	Score     int     `json:"score"`
	Label     string  `json:"label"`
	CrackTime float64 `json:"crackTimeSeconds"`
}

func CheckStrength(password string) StrengthResult {
	strength := zxcvbn.PasswordStrength(password, nil)
	score := strength.Score

	labels := map[int]string{
		0: "too guessable",
		1: "very guessable",
		2: "somewhat guessable",
		3: "safely unguessable",
		4: "very unguessable",
	}

	label := labels[score]
	if label == "" {
		label = "unknown"
	}

	displayScore := (score + 1) * 20
	if displayScore > 100 {
		displayScore = 100
	}

	return StrengthResult{
		Score:     displayScore,
		Label:     label,
		CrackTime: strength.CrackTime,
	}
}
