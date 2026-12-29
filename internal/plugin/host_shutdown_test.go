package plugin

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestHostDrainsPluginShutdownHooks(t *testing.T) {
	sandbox(t)
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	dir := t.TempDir()
	file := filepath.Join(dir, "drain.mjs")
	src := `import {appendFile} from "node:fs/promises"
export default ({magpie}) => {
  magpie.onShutdown(() => { throw new Error("isolated failure") })
  const remove = magpie.onShutdown(() => appendFile(new URL("./closed",import.meta.url),"removed"))
  remove()
  magpie.onShutdown(async () => {
    await Bun.sleep(20)
    await appendFile(new URL("./closed",import.meta.url),"released")
  })
  return {}
}`
	if err := os.WriteFile(file, []byte(src), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := Add(ctx, file); err != nil {
		t.Fatal(err)
	}
	h, err := get(ctx)
	if err != nil {
		t.Fatal(err)
	}
	Restart()
	select {
	case <-h.dead:
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	data, err := os.ReadFile(filepath.Join(dir, "closed"))
	if err != nil || string(data) != "released" {
		t.Fatalf("shutdown hook ran %q, %v", data, err)
	}
}
