package plugin

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestCindyNoNetworkFallback(t *testing.T) {
	sandbox(t)
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		w.WriteHeader(204)
	}))
	defer srv.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	for _, tc := range []struct {
		provider, url string
		want          int
	}{
		{"cindy-remote", srv.URL, 409},
		{"other", "https://CINDY-REMOTE.INVALID.:443/v1", 409},
		{"other", srv.URL, 204},
	} {
		res, err := Fetch(ctx, FetchRequest{Provider: tc.provider, URL: tc.url, Method: "POST", Body: []byte("private-fixture"), Proxy: "direct"})
		if err != nil {
			t.Fatal(err)
		}
		body, err := io.ReadAll(res.Body)
		res.Body.Close()
		if err != nil || res.StatusCode != tc.want {
			t.Fatalf("status=%d read=%v", res.StatusCode, err)
		}
		if tc.want == 409 && (calls.Load() != 0 || !strings.Contains(string(body), "cindy_adapter_unavailable") || strings.Contains(string(body), "private-fixture")) {
			t.Fatal("unsafe fallback")
		}
	}
	if calls.Load() != 1 {
		t.Fatalf("default fetch called %d times", calls.Load())
	}
}

func TestCindyRecoveryBudget(t *testing.T) {
	var r loadRecovery
	now := time.Unix(20, 0)
	for _, wait := range []time.Duration{2 * time.Second, 8 * time.Second} {
		r.failed(now)
		if r.due(now.Add(wait-time.Nanosecond)) || !r.due(now.Add(wait)) {
			t.Fatal("incorrect cooldown")
		}
		now = now.Add(wait)
	}
	r.failed(now)
	if r.due(now.Add(24 * time.Hour)) {
		t.Fatal("unbounded recovery")
	}
}

func TestCindyReplacementKeepsServingHost(t *testing.T) {
	sandbox(t)
	dir := t.TempDir()
	path := filepath.Join(dir, "cindy-remote.js")
	good := []byte("export const Plugin = () => ({auth:{provider:'cindy-remote',methods:[],loader:async()=>({fetch:async()=>new Response('local')})}})")
	if err := os.WriteFile(path, good, 0600); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()
	if _, err := Add(ctx, path); err != nil {
		t.Fatal(err)
	}
	first, err := get(ctx)
	if err != nil || !first.cindyReady() {
		t.Fatalf("first adapter not ready: %v", err)
	}
	gen := generation.Load()
	hostMu.Lock()
	defer hostMu.Unlock()
	hostStale.Store(true)
	var launches int
	fail := func(context.Context) (*host, error) { launches++; return nil, errors.New("unavailable") }
	kept, err := selectHost(ctx, fail)
	if err != nil || first != kept || !first.alive() || generation.Load() != gen || launches != 1 {
		t.Fatal("lost the last good host")
	}
	first.recovery.after = time.Now().Add(time.Hour)
	if _, err = selectHost(ctx, fail); err != nil || launches != 1 {
		t.Fatal("cooldown ignored")
	}
	// A failed import must leave the previous registration in place.
	if err := os.WriteFile(path, []byte("throw new Error('broken import')"), 0600); err != nil {
		t.Fatal(err)
	}
	first.recovery.after = time.Unix(1, 0)
	kept, err = selectHost(ctx, start)
	if err != nil || first != kept || generation.Load() != gen || first.recovery.tries != 2 {
		t.Fatal("failed import displaced good host")
	}
	if err := os.WriteFile(path, good, 0600); err != nil {
		t.Fatal(err)
	}
	first.recovery.after = time.Unix(1, 0)
	first.reloadHeld.Store(true)
	if kept, err = selectHost(ctx, fail); err != nil || kept != first || launches != 1 {
		t.Fatal("replaced a parked host")
	}
	first.reloadHeld.Store(false)
	next, err := selectHost(ctx, start)
	if err != nil || next == first || !next.cindyReady() || generation.Load() != gen+1 || next.recovery.tries != 0 {
		t.Fatal("ready candidate did not take over")
	}
}

func TestCindyColdFailureIsScoped(t *testing.T) {
	for _, tc := range []struct {
		spec string
		want bool
	}{
		{"C:/plugins/cindy-remote", true}, {"magpie-cindy-remote", true}, {"other", false},
	} {
		h := &host{loaded: []Loaded{{Spec: tc.spec, Error: "timeout"}}}
		if h.cindyReady() || h.cindyMissing() != tc.want {
			t.Fatalf("incorrect registration for %s", tc.spec)
		}
	}
}
