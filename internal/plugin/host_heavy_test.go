package plugin

import (
	"context"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"
)

func TestHostMemoryLimits(t *testing.T) {
	soft, hard := 512, 640
	if runtime.GOOS == "windows" {
		soft, hard = 1024, 1280
	}
	if heavyMB != soft || heavyHardMB != hard {
		t.Fatalf("host memory limits %d/%d MiB, want %d/%d on %s", heavyMB, heavyHardMB, soft, hard, runtime.GOOS)
	}
	if heavyGrace != 5*time.Minute || heavyEvery != time.Minute || heavyAfter != 10*time.Minute {
		t.Fatalf("unexpected grace, sampling interval or warmup: %v %v %v", heavyGrace, heavyEvery, heavyAfter)
	}
}

// heavyFor sets the host's memory bound for one test (heavyMB and its
// timing), checked every 20ms from the host's start.
func heavyFor(t *testing.T, mb int) {
	t.Helper()
	was, after, every := heavyMB, heavyAfter, heavyEvery
	heavyMB, heavyAfter, heavyEvery = mb, 0, 20*time.Millisecond
	t.Cleanup(func() { heavyMB, heavyAfter, heavyEvery = was, after, every })
}

func currentHost() *host {
	hostMu.Lock()
	defer hostMu.Unlock()
	return current
}

// A host holding more than heavyMB after a full collection is replaced:
// it ends, and the next call is answered by a new host. A host that grew
// with what its plugins kept was otherwise left to grow until the system
// killed it (783 MiB after 2h25m, OOM-killed on a small Linux server).
// Any host holds more than 1 MiB.
func TestHeavyHostIsReplaced(t *testing.T) {
	heavyFor(t, 1) // restored after sandbox's Settle has ended the hosts
	sandbox(t)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	abs, _ := filepath.Abs("testdata/fake/index.js")
	if _, err := Add(ctx, abs); err != nil {
		t.Fatal(err)
	}
	was := recycles.Load()
	if _, err := Providers(ctx); err != nil {
		t.Fatal(err)
	}
	until := time.Now().Add(30 * time.Second)
	for recycles.Load() == was {
		if time.Now().After(until) {
			t.Fatal("a host past its memory bound was not replaced 30s on")
		}
		time.Sleep(20 * time.Millisecond)
	}
	// the one replaced ends, and a new host answers (replaced in its turn,
	// past the bound too)
	until = time.Now().Add(30 * time.Second)
	for {
		hostMu.Lock()
		n := len(retiring)
		hostMu.Unlock()
		if n == 0 {
			break
		}
		if time.Now().After(until) {
			t.Fatal("the replaced host was still finishing its calls 30s on")
		}
		time.Sleep(20 * time.Millisecond)
	}
	if err := Call(ctx, "providers", map[string]any{}, nil); err != nil {
		t.Fatalf("a call after the heavy host was replaced: %v", err)
	}
}

// A host under the bound is left alone, however often it checks.
func TestLightHostIsKept(t *testing.T) {
	heavyFor(t, 1<<20)
	sandbox(t)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	abs, _ := filepath.Abs("testdata/fake/index.js")
	if _, err := Add(ctx, abs); err != nil {
		t.Fatal(err)
	}
	was := recycles.Load()
	if _, err := Providers(ctx); err != nil {
		t.Fatal(err)
	}
	h := currentHost()
	if h == nil {
		t.Fatal("no host")
	}
	// fifty checks
	time.Sleep(time.Second)
	if recycles.Load() != was || currentHost() != h || !h.alive() {
		t.Fatal("a host under its memory bound was replaced")
	}
}

// The original fetch can still hand a tool to its client. During the gap
// before the result, only the callback's hold ties the client to this host.
func TestHeavyHostKeepsFetchAndParkedReply(t *testing.T) {
	heavyFor(t, 1)
	sandbox(t)
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	file := filepath.Join(t.TempDir(), "memory.mjs")
	src := `export default ({magpie})=>{
  const ready = magpie.holdReload()
  let reply
  return {
    config(c) { c.provider ??= {}; c.provider.memprobe = {name:"Memory", models:{test:{name:"Test"}}} },
    auth:{provider:"memprobe",methods:[{type:"api",label:"Key"}],
      async loader(){return {apiKey:"local",async fetch(){
        if (reply) { reply(); return new Response("resumed") }
        ready()
        await Bun.sleep(300)
        reply = magpie.holdReload()
        return new Response("parked")
      }}}
    }
  }
 }`
	if err := os.WriteFile(file, []byte(src), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := Add(ctx, file); err != nil {
		t.Fatal(err)
	}
	if _, err := APIKey(ctx, "memprobe", 0, nil, "local", NewAccount); err != nil {
		t.Fatal(err)
	}
	h, err := get(ctx)
	if err != nil {
		t.Fatal(err)
	}
	fetch := func(want string) {
		t.Helper()
		res, err := Fetch(ctx, FetchRequest{Provider: "memprobe", Model: "test", NPM: "@ai-sdk/openai-compatible", URL: "https://example.invalid/v1/chat/completions", Method: "POST", Body: []byte("{}")})
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		body, err := io.ReadAll(res.Body)
		if err != nil || string(body) != want {
			t.Fatalf("reply %q, %v, want %s", body, err, want)
		}
	}
	fetch("parked")
	if currentHost() != h {
		t.Fatal("recycled during the fetch")
	}
	time.Sleep(200 * time.Millisecond)
	if currentHost() != h || !h.reloadHeld.Load() {
		t.Fatal("recycled with a pending reply")
	}
	fetch("resumed")
	waitFor(t, "memory rotation after the reply", func() bool { return currentHost() != h })
}

func TestHeavyHostMemoryLimitsOverrideParkedReply(t *testing.T) {
	for _, tc := range []struct {
		name  string
		hard  int
		grace time.Duration
	}{
		{"hard limit", 1, time.Hour},
		{"continuous pressure", 1 << 20, 200 * time.Millisecond},
	} {
		t.Run(tc.name, func(t *testing.T) {
			heavyFor(t, 1)
			hard, grace := heavyHardMB, heavyGrace
			heavyHardMB, heavyGrace = tc.hard, tc.grace
			t.Cleanup(func() { heavyHardMB, heavyGrace = hard, grace })
			sandbox(t)
			ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
			defer cancel()
			file := filepath.Join(t.TempDir(), "parked.mjs")
			if err := os.WriteFile(file, []byte(`export default ({magpie})=>{magpie.holdReload();return {}}`), 0600); err != nil {
				t.Fatal(err)
			}
			if _, err := Add(ctx, file); err != nil {
				t.Fatal(err)
			}
			was := recycles.Load()
			if _, err := get(ctx); err != nil {
				t.Fatal(err)
			}
			waitFor(t, "memory safety bound overrides parked reply", func() bool { return recycles.Load() > was })
		})
	}
}
