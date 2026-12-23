package gateway

import (
	"encoding/json"
	"testing"

	"github.com/yetone/magpie/internal/provider"
)

// An image moved to a new user turn would strand a parked MCP reply.
func TestCindyToolImagesStayWithCall(t *testing.T) {
	req := &Request{Messages: []Message{
		{Role: "user", Parts: []Part{{Kind: Text, Text: "look"}}},
		{Role: "assistant", Parts: []Part{{Kind: ToolCall, ID: "call_x", Name: "read"}}},
		{Role: "user", Parts: []Part{{Kind: ToolResult, CallID: "call_x", Text: "first", Images: []Part{{Kind: Image, MediaType: "image/png", Data: pngA}, {Kind: Image, MediaType: "image/png", Data: pngB}}}}},
	}}
	for _, id := range []string{"cindy-remote", "other"} {
		b, err := buildFor(provider.Provider{ID: id, Chat: "https://cindy-remote.invalid/v1"}, provider.Chat, req, "eye")
		if err != nil {
			t.Fatal(err)
		}
		var got struct {
			Messages []struct {
				Role    string
				Call    string `json:"tool_call_id"`
				Content json.RawMessage
			}
		}
		if err := json.Unmarshal(b, &got); err != nil {
			t.Fatal(err)
		}
		if id != "cindy-remote" {
			if len(got.Messages) != 4 || got.Messages[3].Role != "user" {
				t.Fatal("changed standard Chat image placement")
			}
			continue
		}
		if len(got.Messages) != 3 || got.Messages[2].Role != "tool" || got.Messages[2].Call != "call_x" {
			t.Fatal("lost tool image association")
		}
		text, images, _ := toolOutput(got.Messages[2].Content)
		if text != "first" || len(images) != 2 || images[0].Data != pngA || images[1].Data != pngB {
			t.Fatal("lost tool image order or text")
		}
	}
}
