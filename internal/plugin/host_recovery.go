package plugin

import (
	"context"
	"errors"
	"log"
	"path/filepath"
	"strings"
	"time"
)

// Only new work can trigger another initialization. A single host lock
// serializes probes, and no fetch or model operation is retried here.
type loadRecovery struct {
	tries int
	after time.Time
}

func (r *loadRecovery) failed(now time.Time) {
	delays := [...]time.Duration{2 * time.Second, 8 * time.Second}
	r.after = time.Time{}
	if r.tries < len(delays) {
		r.after = now.Add(delays[r.tries])
		r.tries++
	}
}

func (r loadRecovery) due(now time.Time) bool {
	return !r.after.IsZero() && !now.Before(r.after)
}

func (h *host) cindyReady() bool {
	for _, p := range h.loaded {
		if p.CindyReady && p.Error == "" {
			return true
		}
	}
	return false
}

// During a cold start a missing import has no hooks to identify it.
// Recognize only the bundled package or its usual path, never retry an
// unrelated plugin's failure.
func (h *host) cindyMissing() bool {
	for _, p := range h.loaded {
		name := filepath.Base(strings.ReplaceAll(p.Spec, "\\", "/"))
		if name == "cindy-remote" || name == "magpie-cindy-remote" || name == "cindy-remote.js" {
			return true
		}
		for _, id := range p.Provides {
			if id == "cindy-remote" {
				return true
			}
		}
	}
	return false
}

func (h *host) publish() {
	forgetTags()
	generation.Add(1)
	noteLoaded(h.loaded)
	noteHanded(h.handed)
	noteTools(h.loaded)
	noteSearches(h.loaded)
	if h.cindyReady() {
		log.Print("[cindy-remote] " + `{"schema":1,"event":"adapter_registered"}`)
	}
}

// selectHost runs under hostMu. Keep the last working transport only for
// the same configuration. Removing a plugin, changing credentials/proxy
// settings or explicitly restarting must never resurrect an old host.
func selectHost(ctx context.Context, launch func(context.Context) (*host, error)) (*host, error) {
	stale := hostStale.Swap(false)
	old := current
	var retry loadRecovery
	replacing := old != nil && old.alive()
	if replacing {
		moved := old.proxyMoved()
		if !stale && !moved {
			if !old.recovery.due(time.Now()) || old.reloadHeld.Load() || len(old.streams) > 0 {
				return old, nil
			}
			retry = old.recovery
		}
		if moved || old.listKey == "" || old.listKey != listStamp() || (!old.cindyReady() && retry.tries == 0) {
			current = nil
			go old.retire()
			old = nil
		}
	} else {
		old = nil
		current = nil
	}
	start := sampleHost()
	next, err := launch(ctx)
	if err == nil && !next.alive() {
		err = errors.New("plugin host exited during initialization")
	}
	// A failed cold recovery must not discard healthy sibling plugins or
	// restart the retry budget on each request.
	if old != nil && old.alive() && old.listKey == listStamp() && !old.proxyMoved() && (err != nil || !next.cindyReady()) {
		if next != nil {
			go next.retire()
		}
		retry.failed(time.Now())
		old.recovery = retry
		start.report("retained")
		log.Printf("[cindy-remote] adapter replacement not ready, kept previous host (retry pending: %t)", !retry.after.IsZero())
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return old, nil
	}
	if old != nil {
		go old.retire()
	}
	current = nil
	if err != nil {
		if next != nil {
			go next.retire()
		}
		start.report("failed")
		return nil, err
	}
	if !next.cindyReady() && next.cindyMissing() {
		retry.failed(time.Now())
		next.recovery = retry
		log.Printf("[cindy-remote] adapter missing at startup (retry pending: %t)", !retry.after.IsZero())
	}
	current = next
	next.publish()
	if replacing {
		start.report("replaced")
	} else {
		start.report("started")
	}
	return next, nil
}
