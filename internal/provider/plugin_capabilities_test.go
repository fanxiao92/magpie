package provider

import (
	"testing"

	"github.com/yetone/magpie/internal/catalog"
	"github.com/yetone/magpie/internal/plugin"
	"github.com/yetone/magpie/internal/settings"
)

func TestPluginExplicitCapabilitiesWinOverModelName(t *testing.T) {
	no := false
	p := PluginForTest("cindy-remote", "cindy-remote")
	p.Account.plugin.Models = []plugin.Model{{ID: "chatgpt/gpt-6.2-sol", ReasoningSaid: true, ToolCall: &no}}
	m := catalog.Model{ID: "chatgpt/gpt-6.2-sol", Name: "Text adapter", Context: 500000, Output: 128000, Reasoning: true, Efforts: []string{"high"}}
	e := sharedEntry(&p, m, settings.Settings{})
	if e.Thinks() || !e.Reasonless || e.ToolCall == nil || *e.ToolCall {
		t.Fatalf("explicit false was replaced by model-name inference: %+v", e)
	}
	legacy := PluginForTest("legacy", "legacy")
	legacy.Account.plugin.Models = []plugin.Model{{ID: m.ID}}
	e = sharedEntry(&legacy, m, settings.Settings{})
	if !e.Thinks() || e.ToolCall != nil {
		t.Fatal("a plugin that said nothing lost the legacy model capabilities")
	}
}
