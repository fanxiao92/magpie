package plugin

import (
	"encoding/json"
	"log"
	"runtime/metrics"
	"time"
)

// Only sample at host transitions and delayed path reads. The counters
// describe shared activity during the interval, never an individual RPC.
type systemTimes struct{ idle, total uint64 }

type hostSample struct {
	when           time.Time
	cpu            systemTimes
	slow, runnable uint64
}

type hostEvent struct {
	Schema    int    `json:"schema"`
	Event     string `json:"event"`
	Action    string `json:"action"`
	At        int64  `json:"at_ms"`
	Elapsed   int64  `json:"elapsed_ms"`
	SystemCPU *int   `json:"system_cpu_pct,omitempty"`
	Runnable  uint64 `json:"runnable"`
	Slow      uint64 `json:"slow_schedules"`
}

func sampleHost() hostSample {
	s := hostSample{when: time.Now(), cpu: readSystemTimes()}
	samples := []metrics.Sample{{Name: "/sched/latencies:seconds"}, {Name: "/sched/goroutines/runnable:goroutines"}}
	metrics.Read(samples)
	if samples[0].Value.Kind() == metrics.KindFloat64Histogram {
		hist := samples[0].Value.Float64Histogram()
		// Count only buckets whose lower bound is already 100 ms or more.
		for i, n := range hist.Counts {
			if hist.Buckets[i] >= .1 {
				s.slow += n
			}
		}
	}
	if samples[1].Value.Kind() == metrics.KindUint64 {
		s.runnable = samples[1].Value.Uint64()
	}
	return s
}

func (s hostSample) event(action string, end hostSample) hostEvent {
	row := hostEvent{Schema: 1, Event: "plugin_host", Action: action, At: end.when.UnixMilli(),
		Elapsed: max(0, end.when.Sub(s.when).Milliseconds()), Runnable: end.runnable}
	if end.slow >= s.slow {
		row.Slow = end.slow - s.slow
	}
	if s.cpu.total > 0 && end.cpu.total > s.cpu.total && end.cpu.idle >= s.cpu.idle {
		delta, idle := end.cpu.total-s.cpu.total, end.cpu.idle-s.cpu.idle
		if idle <= delta {
			pct := int(100*float64(delta-idle)/float64(delta) + 0.5)
			row.SystemCPU = &pct
		}
	}
	return row
}

func (s hostSample) report(action string) {
	if b, err := json.Marshal(s.event(action, sampleHost())); err == nil {
		log.Printf("[magpie] %s", b)
	}
}
