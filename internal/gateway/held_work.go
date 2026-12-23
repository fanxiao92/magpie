package gateway

import (
	"context"
	"fmt"
	"runtime"
	"runtime/metrics"
	"strings"
	"time"

	"github.com/yetone/magpie/internal/provider"
)

// The request's watch owns these measurements. They retain no body or
// parsed values. The handler and the watchdog share wmu.
type heldWork struct {
	since       time.Time
	cpu         time.Duration
	cpuOK       bool
	decisionLag time.Duration
	parsing     string
	began       time.Time
	total       time.Duration
	calls       int
	last        string
	catalog     provider.CatalogWork
	resolving   time.Time
	resolved    time.Duration
}

func (w *heldWork) start() {
	w.since = time.Now()
	w.catalog = provider.CatalogActivity()
	w.cpu, w.cpuOK = processCPU()
}

func (u *unroutedHold) parsing(phase string, now time.Time) {
	u.wmu.Lock()
	defer u.wmu.Unlock()
	w := &u.work
	if phase != "" {
		w.calls++
		w.began = now
		w.parsing = phase
		return
	}
	if w.parsing != "" {
		w.total += now.Sub(w.began)
		w.last, w.parsing = w.parsing, ""
	}
}

// Parsing still counts against the normal unrouted budget. Never turn CPU
// work into an excused wait just to measure it.
func parseWatched(ctx context.Context, phase string, proto provider.Protocol, body []byte) (*Request, error) {
	u := unroutedOf(ctx)
	if u == nil {
		return parse(proto, body)
	}
	u.parsing(phase, time.Now())
	defer func() { u.parsing("", time.Now()) }()
	return parse(proto, body)
}

func resolveWatched(ctx context.Context, id string) (provider.Provider, string, bool) {
	if u := unroutedOf(ctx); u != nil {
		u.wmu.Lock()
		u.work.resolving = time.Now()
		u.wmu.Unlock()
		defer func() {
			u.wmu.Lock()
			u.work.resolved += time.Since(u.work.resolving)
			u.work.resolving = time.Time{}
			u.wmu.Unlock()
		}()
	}
	return provider.Resolve(id)
}

func (u *unroutedHold) writeWork(b *strings.Builder) {
	u.wmu.Lock()
	w := u.work
	now := time.Now()
	short, long := u.ustood, u.mstood
	u.wmu.Unlock()
	if w.since.IsZero() {
		return
	}
	cpu := "unavailable"
	if used, ok := processCPU(); ok && w.cpuOK && used >= w.cpu {
		cpu = (used - w.cpu).Round(time.Millisecond).String()
	}
	fmt.Fprintf(b, "process: wall %s, CPU %s (all requests), GOMAXPROCS %d, goroutines %d\n", now.Sub(w.since).Round(time.Millisecond), cpu, runtime.GOMAXPROCS(0), runtime.NumGoroutine())
	fmt.Fprintf(b, "timer lag: unknown at cutoff %s, at sample %s, overall at sample %s\n", w.decisionLag.Round(time.Millisecond), short.Round(time.Millisecond), long.Round(time.Millisecond))
	active := time.Duration(0)
	if w.parsing != "" {
		active = now.Sub(w.began)
	}
	fmt.Fprintf(b, "JSON parse: calls %d, total %s, current %s (%s), last completed %s\n", w.calls, (w.total + active).Round(time.Millisecond), cmpOr(w.parsing, "none"), active.Round(time.Millisecond), cmpOr(w.last, "none"))
	if !w.resolving.IsZero() {
		w.resolved += now.Sub(w.resolving)
	}
	fmt.Fprintf(b, "provider resolve: %s, in progress %t\n", w.resolved.Round(time.Millisecond), !w.resolving.IsZero())
	c, start := provider.CatalogActivity(), w.catalog
	fmt.Fprintf(b, "catalog (all requests): builds %d (%s), active %d, waits %d (%s), waiting %d, timeouts %d\n",
		c.Builds-start.Builds, (c.Building - start.Building).Round(time.Millisecond), c.Active,
		c.Waits-start.Waits, (c.WaitingTime - start.WaitingTime).Round(time.Millisecond), c.Waiting, c.Timeouts-start.Timeouts)
	// Sample only on a timeout. No ReadMemStats pause on a healthy request.
	samples := []metrics.Sample{{Name: "/memory/classes/heap/objects:bytes"}, {Name: "/memory/classes/total:bytes"}, {Name: "/gc/cycles/total:gc-cycles"}}
	metrics.Read(samples)
	for _, m := range samples {
		if m.Value.Kind() == metrics.KindUint64 {
			fmt.Fprintf(b, "Go %s %d\n", m.Name, m.Value.Uint64())
		}
	}
}
