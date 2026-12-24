package plugin

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// TestPathPluginEditRestartsTheHost (yansheng1003 on X: "每次改了需要重新
// magpie"): a plugin added by its path is the user's own code, edited in
// place. The host running had loaded it as it was, and an edit reached it
// only once magpie was quit and opened again. A change to any of its files
// (not its node_modules or .git) now starts the host again; nothing
// changed, or a plugin turned off, does not.
func TestPathPluginEditRestartsTheHost(t *testing.T) {
	storeSandbox(t)
	every := pathsEvery
	pathsEvery = 0 // every look walks: the test is about what is seen, not how often
	t.Cleanup(func() { pathsEvery = every })

	dir := filepath.Join(t.TempDir(), "my-plugin")
	for _, d := range []string{"src", "node_modules/dep", ".git"} {
		if err := os.MkdirAll(filepath.Join(dir, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	then := time.Now().Add(-time.Hour)
	write := func(rel, body string, at time.Time) {
		t.Helper()
		p := filepath.Join(dir, rel)
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(p, at, at); err != nil {
			t.Fatal(err)
		}
	}
	write("package.json", `{"main":"src/index.js"}`, then)
	write("src/index.js", `export default async () => ({})`, then)
	write("node_modules/dep/index.js", `1`, then)
	write(".git/HEAD", `ref: refs/heads/main`, then)
	file := filepath.Join(t.TempDir(), "solo.js")
	if err := os.WriteFile(file, []byte(`export default async () => ({})`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(file, then, then); err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(List{Plugins: []Entry{{Spec: dir}, {Spec: "file://" + file}}})
	writeList(t, string(b))

	prevStale := hostStale.Swap(false)
	t.Cleanup(func() { hostStale.Store(prevStale) })
	checkList() // the app has seen the plugins as they are
	hostStale.Store(false)
	stale := func() bool { checkList(); return hostStale.Swap(false) }

	if stale() {
		t.Fatal("nothing changed, and the host is stale")
	}
	write("node_modules/dep/index.js", `2`, then.Add(time.Minute))
	write(".git/HEAD", `ref: refs/heads/other`, then.Add(time.Minute))
	if stale() {
		t.Fatal("only its dependencies and .git changed, and the host was started again")
	}
	write("src/index.js", `export default async () => ({ v: 2 })`, then.Add(2*time.Minute))
	if !stale() {
		t.Fatal("the plugin's own code was edited, and the running host goes on with the old code")
	}
	if stale() {
		t.Fatal("one edit restarted the host twice")
	}
	if err := os.WriteFile(file, []byte(`export default async () => ({ v: 2 })`), 0o644); err != nil {
		t.Fatal(err)
	}
	if !stale() {
		t.Fatal("a plugin that is one file was edited, and the running host goes on with the old code")
	}

	// this magpie's own restart takes up the edit: no second restart
	write("src/index.js", `export default async () => ({ v: 3 })`, then.Add(3*time.Minute))
	Restart()
	if stale() {
		t.Fatal("this magpie's own restart was taken for an edit")
	}

	// an edit to a plugin turned off restarts nothing
	b, _ = json.Marshal(List{Plugins: []Entry{{Spec: dir, Off: true}}})
	writeList(t, string(b))
	stale()
	write("src/index.js", `export default async () => ({ v: 4 })`, then.Add(4*time.Minute))
	if stale() {
		t.Fatal("a plugin turned off was edited, and the host was started again")
	}
}

// TestPathsLookedAtOnceASecond: checkList runs on every call to a plugin,
// and a path plugin's folder is walked; the walk is made again only once
// pathsEvery has gone by, or plugins.json changed.
func TestPathsLookedAtOnceASecond(t *testing.T) {
	storeSandbox(t)
	every := pathsEvery
	pathsEvery = time.Hour
	t.Cleanup(func() { pathsEvery = every })
	dir := t.TempDir()
	p := filepath.Join(dir, "index.js")
	if err := os.WriteFile(p, []byte("1"), 0o644); err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(List{Plugins: []Entry{{Spec: dir}}})
	writeList(t, string(b))
	first := pathsStamp()
	at := time.Now().Add(time.Minute)
	if err := os.WriteFile(p, []byte("22"), 0o644); err != nil {
		t.Fatal(err)
	}
	_ = os.Chtimes(p, at, at)
	if pathsStamp() != first {
		t.Fatal("the folder was walked again inside pathsEvery")
	}
	pathsEvery = 0
	if pathsStamp() == first {
		t.Fatal("the edit wasn't seen once pathsEvery went by")
	}
}

func TestPathPluginEditWaitsForToolReply(t *testing.T) {
	storeSandbox(t)
	every := pathsEvery
	pathsEvery = 0
	t.Cleanup(func() { pathsEvery = every })
	dir := t.TempDir()
	file := filepath.Join(dir, "index.js")
	write := func(s string) {
		t.Helper()
		if err := os.WriteFile(file, []byte(s), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write("a")
	b, _ := json.Marshal(List{Plugins: []Entry{{Spec: dir}}})
	writeList(t, string(b))
	seeList(true)
	prev := hostStale.Swap(false)
	hostMu.Lock()
	old := current
	h := &host{dead: make(chan struct{}), streams: make(chan struct{}, 1)}
	current = h
	hostMu.Unlock()
	t.Cleanup(func() {
		hostMu.Lock()
		current = old
		hostMu.Unlock()
		hostStale.Store(prev)
		seeList(false)
	})
	h.streams <- struct{}{}
	write("ab")
	if checkList() || hostStale.Load() {
		t.Fatal("the response can still park a tool")
	}
	h.dispatch(message{Event: "reloadHold", Count: 1})
	<-h.streams
	write("abc")
	if checkList() || hostStale.Load() {
		t.Fatal("an edit replaced the host holding the reply")
	}
	h.dispatch(message{Event: "reloadHold"})
	if !checkList() || !hostStale.Swap(false) || checkList() {
		t.Fatal("edits should trigger one reload after the last reply")
	}
	h.dispatch(message{Event: "reloadHold", Count: 1})
	write("abcd")
	if checkList() {
		t.Fatal("next edit did not wait")
	}
	listSeen.Lock()
	listSeen.pathDeadline = time.Now().Add(-time.Second)
	listSeen.Unlock()
	if !checkList() || !hostStale.Swap(false) {
		t.Fatal("a leaked hold blocked path edits forever")
	}
	write("abcde")
	if checkList() {
		t.Fatal("a new edit must get a fresh deadline")
	}
	writeList(t, "{}")
	if !checkList() || !hostStale.Swap(false) {
		t.Fatal("removing a plugin must not wait for a reply")
	}
}

// Model an overdue onPath read without hanging a real Windows file.
func holdPluginWalk(t *testing.T, dir string) func() {
	t.Helper()
	pathGates.Lock()
	g := pathGates.m[dir]
	if g == nil || g.busy != nil {
		pathGates.Unlock()
		t.Fatal("missing idle walk gate")
	}
	g.busy = make(chan struct{})
	g.started = time.Now().Add(-time.Minute)
	pathGates.Unlock()
	free := func() {
		pathGates.Lock()
		defer pathGates.Unlock()
		if g.busy != nil {
			close(g.busy)
			g.busy = nil
			g.told = false
		}
	}
	t.Cleanup(free)
	return free
}

func pathReadFixture(t *testing.T) (string, string) {
	t.Helper()
	storeSandbox(t)
	// The fixture must first observe a good walk, even on a saturated
	// race builder. The test then injects a one-minute overdue gate.
	wait := pathWait
	pathWait = 15 * time.Second
	t.Cleanup(func() { pathWait = wait })
	every := pathsEvery
	pathsEvery = 0
	t.Cleanup(func() { pathsEvery = every })
	dir := t.TempDir()
	file := filepath.Join(dir, "index.js")
	if err := os.WriteFile(file, []byte("ok"), 0600); err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(List{Plugins: []Entry{{Spec: dir}}})
	writeList(t, string(b))
	seeList(true)
	prev := hostStale.Swap(false)
	hostMu.Lock()
	old := current
	current = &host{dead: make(chan struct{}), loaded: []Loaded{{Spec: dir, CindyReady: true}}, listKey: listStamp()}
	hostMu.Unlock()
	t.Cleanup(func() {
		hostMu.Lock()
		current = old
		hostMu.Unlock()
		hostStale.Store(prev)
		seeList(false)
	})
	return dir, file
}

func TestShortPathReadKeepsServing(t *testing.T) {
	dir, file := pathReadFixture(t)
	free := holdPluginWalk(t, dir)
	for range 3 {
		if checkList() || hostStale.Load() {
			t.Fatal("read delay alone must not replace a loaded host")
		}
	}
	free()
	if checkList() || hostStale.Load() {
		t.Fatal("unchanged recovery triggered another host")
	}
	if err := os.WriteFile(file, []byte("actual edit"), 0600); err != nil {
		t.Fatal(err)
	}
	if !checkList() || !hostStale.Swap(false) || checkList() {
		t.Fatal("lost or repeated a real edit")
	}
}

func TestPathReadCannotHideRemoval(t *testing.T) {
	dir, _ := pathReadFixture(t)
	holdPluginWalk(t, dir)
	if checkList() {
		t.Fatal("short read caused replacement")
	}
	writeList(t, "{}")
	if !checkList() || !hostStale.Swap(false) {
		t.Fatal("removing the plugin was delayed")
	}
}

func TestPathReadGraceIsBounded(t *testing.T) {
	dir, _ := pathReadFixture(t)
	free := holdPluginWalk(t, dir)
	if checkList() {
		t.Fatal("no grace")
	}
	listSeen.Lock()
	listSeen.readDeadline = time.Now().Add(-time.Second)
	listSeen.Unlock()
	if !checkList() || !hostStale.Swap(false) || checkList() {
		t.Fatal("persistent failure must be observed once")
	}
	free()
	if !checkList() || !hostStale.Swap(false) || checkList() {
		t.Fatal("recovery must be observed once")
	}
}

func TestPathReadNeedsAWorkingHost(t *testing.T) {
	dir, _ := pathReadFixture(t)
	holdPluginWalk(t, dir)
	hostMu.Lock()
	current.loaded[0].Error = "not loaded"
	hostMu.Unlock()
	if !checkList() || !hostStale.Load() {
		t.Fatal("cold failure hidden")
	}
}

func TestPathReadCannotHideSiblingEdit(t *testing.T) {
	dir, _ := pathReadFixture(t)
	sibling := filepath.Join(t.TempDir(), "sibling.js")
	write := func(body string) {
		t.Helper()
		if err := os.WriteFile(sibling, []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write("before")
	b, _ := json.Marshal(List{Plugins: []Entry{{Spec: dir}, {Spec: sibling}}})
	writeList(t, string(b))
	seeList(true)
	hostMu.Lock()
	current.listKey = listStamp()
	hostMu.Unlock()
	holdPluginWalk(t, dir)
	if checkList() {
		t.Fatal("no grace for loaded plugin")
	}
	write("different size")
	if !checkList() || !hostStale.Swap(false) {
		t.Fatal("sibling edit was hidden")
	}
}
