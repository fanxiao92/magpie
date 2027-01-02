package plugin

import "time"

// A cold list has no model (or endpoint) through which a new request could
// reach the reconnecting client. Reuse the gateway's existing watch loop
// and scoped refresh. Never launch a chat or wake a different provider.
type coldCatalog struct {
	spec  string
	delay time.Duration
}

func (c *coldCatalog) due(ps []Provider, age time.Duration) string {
	for _, p := range ps {
		if p.ID != "cindy-remote" || !p.SignedIn || !p.FellBack || len(p.Models) != 0 || p.Spec == "" {
			continue
		}
		if !CindyCatalogUnavailable(p.ListError) {
			continue
		}
		if c.spec != p.Spec {
			*c = coldCatalog{spec: p.Spec, delay: 35 * time.Second}
		}
		if age < c.delay {
			return ""
		}
		c.delay = min(5*time.Minute, 2*c.delay)
		return p.Spec
	}
	*c = coldCatalog{}
	return ""
}

func (c *coldCatalog) invalidate(now time.Time) bool {
	provMu.Lock()
	defer provMu.Unlock()
	if !provGood || provBusy || provSettling || noBackgroundList.Load() {
		return false
	}
	spec := c.due(provCache, now.Sub(provKeptAt))
	if spec == "" {
		return false
	}
	provScope.widen([]string{spec}, []string{"cindy-remote"}, nil)
	provGood, provTried = false, false
	provEpoch++
	return true
}

// CindyCatalogUnavailable identifies transport errors from a cold Agent-Net
// catalog. Authorization errors must not enter the background refresh loop.
func CindyCatalogUnavailable(message string) bool {
	switch message {
	case "not online within 15000ms", "Agent-Net catalog temporarily unavailable", "Agent-Net peer unavailable":
		return true
	}
	return false
}
