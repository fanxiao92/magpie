package gateway

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/yetone/magpie/internal/provider"
)

func TestCindyRebuildChat(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	t.Setenv("XDG_CACHE_HOME", t.TempDir())
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		w.Header().Set(rebuildHeader, "258123")
		w.Header().Set("X-Private", "do-not-forward")
		if topGet(body, "stream").Bool() {
			w.Header().Set("Content-Type", "text/event-stream")
			io.WriteString(w, sse(`data: {"id":"c1","choices":[{"index":0,"delta":{"content":"hello"},"finish_reason":"stop"}]}`, "data: [DONE]"))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		io.WriteString(w, `{"id":"c1","choices":[{"index":0,"message":{"role":"assistant","content":"hello"},"finish_reason":"stop"}]}`)
	}))
	t.Cleanup(up.Close)
	for _, id := range []string{"cindy-remote", "other"} {
		if err := provider.Save(provider.Provider{ID: id, Name: id, Key: "k", Chat: up.URL + "/v1", Models: []string{"m1"}}); err != nil {
			t.Fatal(err)
		}
	}
	handler := New().Handler()
	for _, id := range []string{"cindy-remote", "other"} {
		for _, stream := range []bool{false, true} {
			body := fmt.Sprintf(`{"model":"%s/m1","stream":%t,"messages":[{"role":"user","content":"test"}]}`, id, stream)
			req := httptest.NewRequest("POST", "/v1/chat/completions", strings.NewReader(body))
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			want := ""
			if id == "cindy-remote" {
				want = "258123"
			}
			h := rec.Result().Header
			if rec.Code != 200 || !strings.Contains(rec.Body.String(), "hello") || h.Get(rebuildHeader) != want || h.Get("X-Private") != "" {
				t.Errorf("%s stream=%t: %d headers=%v body=%s", id, stream, rec.Code, h, rec.Body.String())
			}
		}
	}
}

func TestCindyRebuildRejectInvalid(t *testing.T) {
	for _, values := range [][]string{nil, {"0"}, {"-1"}, {"01"}, {"12.5"}, {"12, 13"}, {"12", "13"}, {"2147483648"}} {
		h := http.Header{rebuildHeader: {"999"}}
		res := &http.Response{StatusCode: 200, Header: http.Header{rebuildHeader: values}}
		copyRebuildHint(h, res, "cindy-remote", provider.Chat)
		if h.Get(rebuildHeader) != "" {
			t.Errorf("accepted %q", values)
		}
	}
}
