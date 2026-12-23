package provider

import (
	"testing"
	"time"
)

func TestQualifiedResolveWhileCatalogBlocked(t *testing.T) {
	isolate(t)
	p := Provider{ID: "relay", Name: "Relay", Key: "k", Chat: "http://127.0.0.1:1/v1", Models: []string{"a/b"}}
	if err := Save(p); err != nil {
		t.Fatal(err)
	}
	defer Hold()()
	Changed()
	entered, release, done := make(chan struct{}), make(chan struct{}), make(chan struct{})
	before := CatalogActivity()
	go func() {
		defer close(done)
		heldEntries(func() []Entry {
			close(entered)
			<-release
			return buildEntries()
		})
	}()
	<-entered
	defer func() { close(release); <-done }()
	if c := CatalogActivity(); c.Active != before.Active+1 {
		t.Fatal("missing active catalog build")
	}
	for _, model := range []string{"a/b", "not-listed"} {
		got, suffix, ok := Resolve("relay/" + model + "[1m]")
		if !ok || got.ID != p.ID || suffix != model {
			t.Fatal("lost explicit provider or model")
		}
	}
	if c := CatalogActivity(); c.Waits != before.Waits || c.Builds != before.Builds+1 {
		t.Fatal("qualified route joined or duplicated catalog work")
	}
}

func TestQualifiedResolveFreshAndBare(t *testing.T) {
	isolate(t)
	p := Provider{ID: "relay", Name: "Relay", Key: "k", Chat: "http://127.0.0.1:1/v1", Models: []string{"vendor/m"}}
	if err := Save(p); err != nil {
		t.Fatal(err)
	}
	defer Hold()()
	Changed()
	before := CatalogActivity()
	if got, model, ok := Resolve("vendor/m"); !ok || got.ID != p.ID || model != "vendor/m" {
		t.Fatal("bare model with slash lost")
	}
	if c := CatalogActivity(); c.Builds <= before.Builds || c.Building <= before.Building || c.Active != before.Active {
		t.Fatal("build duration missing")
	}
	p.NoModels, p.Models = true, nil
	if err := Save(p); err != nil {
		t.Fatal(err)
	}
	if _, _, ok := Resolve("relay/vendor/m"); ok {
		t.Fatal("empty provider routed after change")
	}
}

func TestCatalogWaitMetrics(t *testing.T) {
	c := &heldCall{building: newInFlight()}
	defer c.building.end()
	defer func(old time.Duration) { heldWait = old }(heldWait)
	heldWait = time.Millisecond
	before := CatalogActivity()
	if waitForBuild("entries", c) {
		t.Fatal("unexpected completion")
	}
	after := CatalogActivity()
	if after.Waits != before.Waits+1 || after.Waiting != before.Waiting || after.Timeouts != before.Timeouts+1 || after.WaitingTime <= before.WaitingTime {
		t.Fatal("catalog wait or timeout missing")
	}
}

func TestCatalogEnvironmentStamp(t *testing.T) {
	t.Setenv("MAGPIE_CATALOG_STAMP", "A一😀")
	before := environSum()
	if before != environSum() {
		t.Fatal("unstable environment stamp")
	}
	t.Setenv("MAGPIE_CATALOG_STAMP", "A二😀")
	if before == environSum() {
		t.Fatal("environment change lost")
	}
	t.Setenv("MAGPIE_CATALOG_STAMP", "A一😀")
	if before != environSum() {
		t.Fatal("restored environment has another stamp")
	}
}
