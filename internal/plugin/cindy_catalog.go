package plugin

import "time"

// A cold list has no model (or endpoint) through which a new request could
// reach the reconnecting client. Reuse the gateway's existing watch loop
// and scoped refresh. Never launch a chat or wake a different provider.
type coldCatalog struct {
	spec  string
	delay time.Duration
}

// A signed-in plugin may have published only its registration while the
// host is (re)listing. A completed empty list with an endpoint can also
// mean that this member has no visible models. Don't refresh that case.
func CindyCatalogPending(p Provider, listing bool) bool {
	if p.ID != "cindy-remote" || !p.SignedIn || len(p.Models) != 0 || p.Spec == "" {
		return false
	}
	for _, a := range p.Accounts {
		if a.ListError != "" && !CindyCatalogUnavailable(a.ListError) {
			return false
		}
	}
	if p.ListError != "" {
		return p.FellBack && CindyCatalogUnavailable(p.ListError)
	}
	return listing || p.FellBack || (p.API == "" && p.NPM == "")
}

func (c *coldCatalog) due(ps []Provider, age time.Duration) string {
	for _, p := range ps {
		if !CindyCatalogPending(p, false) {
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
