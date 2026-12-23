package gateway

import (
	"strings"
	"testing"
	"time"
)

func TestHeldWorkSnapshot(t *testing.T) {
	u := &unroutedHold{}
	u.work.start()
	u.work.resolving = time.Now().Add(-2*time.Second)
	u.ustood = 1500 * time.Millisecond
	u.mstood = 17600 * time.Millisecond
	u.work.decisionLag = 400 * time.Millisecond
	now := time.Now()
	u.parsing("rules", now.Add(-5*time.Second))
	u.parsing("", now.Add(-3*time.Second))
	u.parsing("images", now.Add(-time.Second))
	var b strings.Builder
	u.writeWork(&b)
	for _, s := range []string{"\nprovider resolve: ", "in progress true", "\ncatalog (all requests): builds", "process: wall", "CPU ", "GOMAXPROCS", "/memory/classes/heap/objects:bytes", "/gc/cycles/total:gc-cycles", "JSON parse: calls 2", "current images", "last completed rules", "unknown at cutoff 400ms", "at sample 1.5s", "overall at sample 17.6s"} {
		if !strings.Contains(b.String(), s) {
			t.Fatalf("missing %q in %s", s, b.String())
		}
	}
	u.parsing("", now)
	if u.work.total != 3*time.Second || u.work.parsing != "" || u.excused != 0 {
		t.Fatal("parse duration changed routing budget")
	}
}
