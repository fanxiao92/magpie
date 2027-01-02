package plugin

import (
	"testing"
	"time"
)

func TestColdCindyCatalog(t *testing.T) {
	empty := Provider{ID: "cindy-remote", Spec: "fixture", SignedIn: true, FellBack: true, ListError: "not online within 15000ms"}
	var c coldCatalog
	ps := []Provider{{ID: "other", Spec: "ignore"}, empty}
	for _, seconds := range []int{35, 70, 140, 280, 300, 300} {
		delay := time.Duration(seconds) * time.Second
		if c.due(ps, delay-time.Nanosecond) != "" || c.due(ps, delay) != empty.Spec {
			t.Fatalf("wrong retry window %v", delay)
		}
	}
	for _, mutate := range []func(*Provider){
		func(p *Provider) { p.SignedIn = false },
		func(p *Provider) { p.FellBack = false },
		func(p *Provider) { p.ListError = "ACCESS_REVOKED" },
		func(p *Provider) { p.ListError = "other" },
		func(p *Provider) { p.ID = "different" },
		func(p *Provider) { p.Models = append(p.Models, Model{ID: "available"}) },
	} {
		p := empty
		mutate(&p)
		if c.due([]Provider{p}, time.Hour) != "" || c.spec != "" {
			t.Fatal("must not refresh signed-out, healthy, denied or unrelated providers")
		}
	}
	if c.due(ps, 35*time.Second) != empty.Spec {
		t.Fatal("did not reset after recovery")
	}
}
