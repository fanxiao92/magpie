package gateway

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/yetone/magpie/internal/plugin"
	"github.com/yetone/magpie/internal/provider"
	"github.com/yetone/magpie/internal/settings"
)

func TestCindyColdCatalogStopsBeforeEndpointRetry(t *testing.T) {
	plugin.UseCached(nil) // an earlier test's list isn't this one's
	setup(t, provider.Chat, &fake{t: t})
	defer plugin.ListInBackground(plugin.ListInBackground(false)) // the host lists nothing here
	write := func(name string, v any) {
		t.Helper()
		b, _ := json.Marshal(v)
		if err := os.MkdirAll(filepath.Dir(name), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(name, b, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write(filepath.Join(settings.Dir(), "plugins.json"), map[string]any{"plugins": []map[string]any{{"spec": "test-cindy-plugin"}}})
	write(filepath.Join(settings.Dir(), "plugin-auth.json"), map[string]any{"cindy-remote": map[string]any{"type": "api", "key": "k-cindy-remote"}})
	plugin.Cached() // the plugins as they are now are the ones seen
	const offline = "not online within 15000ms"
	plugin.UseCached([]plugin.Provider{{ID: "cindy-remote", Spec: "test-cindy-plugin", Name: "Cindy Remote",
		NPM: "@ai-sdk/openai-compatible", API: "https://cindy-remote.invalid/v1", SignedIn: true,
		Methods: []plugin.Method{{Type: "api", Label: "Local"}}, FellBack: true, ListError: offline,
		Accounts: []plugin.Account{{Key: "cindy-remote", Type: "api", FellBack: true, ListError: offline}}}})
	t.Cleanup(func() { plugin.UseCached(nil) })
	req := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"cindy-remote/fixture/pi/model","messages":[{"role":"user","content":"test"}]}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	New().Handler().ServeHTTP(rec, req)
	if rec.Code != 503 || rec.Header().Get("Retry-After") != "35" || !strings.Contains(rec.Body.String(), "Agent-Net") {
		t.Fatalf("expected a single catalog cooldown, got %d %s", rec.Code, rec.Body.String())
	}
}
