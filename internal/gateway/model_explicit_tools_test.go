package gateway

import (
	"slices"
	"testing"

	"github.com/yetone/magpie/internal/provider"
)

func TestModelsHonorExplicitToolCapability(t *testing.T) {
	no, yes := false, true
	for _, tc := range []struct {
		name  string
		tools *bool
		want  bool
	}{{"text adapter", &no, false}, {"tools supported", &yes, true}, {"legacy unknown", nil, true}} {
		t.Run(tc.name, func(t *testing.T) {
			row := map[string]any{}
			toolsTold(row, provider.Entry{ToolCall: tc.tools})
			params := row["supported_parameters"].([]string)
			if row["tool_call"] != tc.want || slices.Contains(params, "tools") != tc.want || slices.Contains(params, "tool_choice") != tc.want {
				t.Fatalf("model list capabilities disagree: %+v", row)
			}
		})
	}
}
