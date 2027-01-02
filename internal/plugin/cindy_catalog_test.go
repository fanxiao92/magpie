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
func TestCindyRegistrationWindowAndAccessErrors(t *testing.T) {
	p := Provider{ID: "cindy-remote", Spec: "test", SignedIn: true, API: "https://cindy-remote.invalid/v1", NPM: "@ai-sdk/openai-compatible"}
	if CindyCatalogPending(p, false) || !CindyCatalogPending(p, true) {
		t.Fatal("a valid empty directory is quiet after listing")
	}
	p.FellBack = true
	if !CindyCatalogPending(p, false) {
		t.Fatal("a pending fallback needs the scoped refresh")
	}
	p.Accounts = []Account{{ListError: "ACCESS_REVOKED", FellBack: true}}
	if CindyCatalogPending(p, true) {
		t.Fatal("reloading must not retry an access refusal")
	}
	p.Accounts = nil
	p.FellBack = false
	p.NPM, p.API = "", ""
	var c coldCatalog
	if c.due([]Provider{p}, 35*time.Second) != p.Spec {
		t.Fatal("registration did not schedule a refresh")
	}
	p.Models = []Model{{ID: "visible"}}
	if c.due([]Provider{p}, time.Minute) != "" || c.spec != "" {
		t.Fatal("healthy listing did not clear cooldown")
	}
}
