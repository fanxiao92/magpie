package plugin

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log"
	"strings"
	"testing"
	"time"
)

func TestHostPressureCounters(t *testing.T) {
	begin := hostSample{when: time.UnixMilli(1000), cpu: systemTimes{idle: 10, total: 100}, slow: 8}
	end := hostSample{when: time.UnixMilli(1300), cpu: systemTimes{idle: 20, total: 300}, slow: 11, runnable: 16}
	event := begin.event("replaced", end)
	if event.Elapsed != 300 || event.At != 1300 || event.SystemCPU == nil || *event.SystemCPU != 95 || event.Slow != 3 || event.Runnable != 16 {
		t.Fatalf("wrong pressure sample %+v", event)
	}
	for _, cpu := range []systemTimes{{}, {idle: 1000, total: 110}, {idle: 9, total: 50}, {idle: 10, total: 100}} {
		end.cpu = cpu
		if begin.event("started", end).SystemCPU != nil {
			t.Fatal("reported unsupported CPU counter")
		}
	}
}

func TestHostPressureEventsAreBounded(t *testing.T) {
	dir, _ := pathReadFixture(t)
	var buf bytes.Buffer
	orig := log.Writer()
	log.SetOutput(&buf)
	defer log.SetOutput(orig)
	free := holdPluginWalk(t, dir)
	checkList()
	checkList()
	free()
	checkList()
	hostMu.Lock()
	hostStale.Store(true)
	_, err := selectHost(context.Background(), func(context.Context) (*host, error) { return nil, errors.New("private-failure") })
	hostMu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	var actions []string
	for _, line := range strings.Split(buf.String(), "\n") {
		i := strings.Index(line, "{\"schema\":1,\"event\":\"plugin_host\"")
		if i < 0 {
			continue
		}
		var event struct {
			Action string
			At     int64 `json:"at_ms"`
		}
		if err := json.Unmarshal([]byte(line[i:]), &event); err != nil {
			t.Fatal(err)
		}
		if event.At <= 0 || strings.Contains(line[i:], "private") || strings.Contains(line[i:], "index.js") || strings.Contains(line[i:], "\\") {
			t.Fatal("unsafe host event")
		}
		actions = append(actions, event.Action)
	}
	if strings.Join(actions, ",") != "read_deferred,read_recovered,retained" {
		t.Fatalf("host transitions %v", actions)
	}
}
