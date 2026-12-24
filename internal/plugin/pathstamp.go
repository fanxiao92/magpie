package plugin

import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// A plugin added by its path (a file or folder of the user's own, as a
// plugin's author has it while writing it) is loaded by the host as it
// was when the host started. An edit to it went unseen until magpie was
// quit and opened again (yansheng1003 on X: "每次改了需要重新magpie"), so
// what the host loaded is looked at as plugins.json is (checkList): once
// its files change, the host is started again with them, as the
// middleware already is (middleware.stamp).

// pathsEvery is how often the path plugins' files are looked at: checkList
// runs on every call to a plugin, and a folder is walked.
var pathsEvery = time.Second

// pathsMax bounds the files looked at in one plugin's folder: a path
// plugin pointed at a large tree is seen changing in its first files only.
const pathsMax = 2000

var pathsSeen struct {
	sync.Mutex
	at    time.Time
	list  string // plugins.json's stamp the paths were found under
	stamp string
	known string // last file stamps, without temporary read warnings
	held  []string
}

// seenStamp is what the host loaded the plugins from: plugins.json and
// what is installed (listStamp), and the files of the plugins added by
// their path.
func seenStamp() string { return listStamp() + "|" + pathsStamp() }

// pathsStamp is the files of every plugin on in plugins.json that was
// added by its path: their names, times and sizes. Walked at most once a
// pathsEvery, unless plugins.json changed since.
func pathsStamp() string {
	stamp, _, _ := pathSnapshot(listStamp())
	return stamp
}

// The comparison without read warnings is valid only if every slow
// plugin had a previous walk. Keep the raw stamp for cold starts.
func pathSnapshot(ls string) (string, string, []string) {
	pathsSeen.Lock()
	defer pathsSeen.Unlock()
	if pathsSeen.list == ls && time.Since(pathsSeen.at) < pathsEvery {
		return pathsSeen.stamp, pathsSeen.known, pathsSeen.held
	}
	var b, known strings.Builder
	var held []string
	valid := true
	for _, e := range list().Plugins {
		if e.Off || !IsPath(e.Spec) {
			continue
		}
		// A cold host skips a held plugin. Keep its last successful
		// walk separately so a running host can ignore a short delay.
		root := Target(e.Spec)
		files, err := onPath(root, "walk", func() (string, error) {
			var w strings.Builder
			stampPath(&w, root)
			return w.String(), nil
		})
		if err != nil || Held(root) != "" {
			if len(held) == 0 {
				known.WriteString(b.String())
			}
			held = append(held, e.Spec)
			valid = valid && err == nil && files != ""
			fmt.Fprintf(&b, "%s\x00held\n", root)
		}
		if len(held) > 0 {
			known.WriteString(files)
		}
		b.WriteString(files)
	}
	pathsSeen.at, pathsSeen.list, pathsSeen.stamp = time.Now(), ls, b.String()
	pathsSeen.known, pathsSeen.held = "", nil
	if valid && len(held) > 0 {
		pathsSeen.known, pathsSeen.held = known.String(), held
	}
	return pathsSeen.stamp, pathsSeen.known, pathsSeen.held
}

// A transient held marker and its removal must not restart a working
// host twice. Never hide a changed file, configuration or dependency.
// listSeen is locked. A launch may hold hostMu while reading the list.
func deferPathRead(now time.Time, ls string, held []string) bool {
	if listSeen.readDeadline.IsZero() {
		listSeen.readDeadline = now.Add(15 * time.Second)
	}
	if !now.Before(listSeen.readDeadline) {
		return false
	}
	if !hostMu.TryLock() {
		return true
	}
	defer hostMu.Unlock()
	if current == nil || !current.alive() || current.listKey != ls {
		return false
	}
	for _, spec := range held {
		loaded := false
		for _, item := range current.loaded {
			if item.Spec == spec && item.Error == "" {
				loaded = true
				break
			}
		}
		if !loaded {
			return false
		}
	}
	return true
}

// stampPath writes root's files to b: root itself when it is a file, else
// what is under it, its dependencies (node_modules) and hidden folders
// (.git) left out.
func stampPath(b *strings.Builder, root string) {
	n := 0
	_ = filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil // unreadable: as it is, nothing to compare
		}
		if d.IsDir() {
			if p != root && (d.Name() == "node_modules" || strings.HasPrefix(d.Name(), ".")) {
				return filepath.SkipDir
			}
			return nil
		}
		if n++; n > pathsMax {
			return filepath.SkipAll
		}
		fi, err := d.Info()
		if err != nil {
			return nil
		}
		if d.Type()&os.ModeSymlink != 0 {
			if t, err := os.Stat(p); err == nil {
				fi = t
			}
		}
		fmt.Fprint(b, p, ":", fi.ModTime().UnixNano(), ":", fi.Size(), ";")
		return nil
	})
}

func pathEditOnly(before, after string) bool {
	a, oldPaths, ok := strings.Cut(before, "|")
	b, newPaths, found := strings.Cut(after, "|")
	return ok && found && a == b && oldPaths != newPaths &&
		!strings.Contains(newPaths, "\x00held\n")
}

// Called under listSeen. Never wait for hostMu here: a host starting up
// can itself look at the plugin list. A busy host gets one bounded grace
// period from the first edit, even if more edits or tools follow.
func deferPathReload(now time.Time) bool {
	if listSeen.pathDeadline.IsZero() {
		listSeen.pathDeadline = now.Add(65 * time.Minute)
	}
	if !now.Before(listSeen.pathDeadline) {
		return false
	}
	if !hostMu.TryLock() {
		return true
	}
	defer hostMu.Unlock()
	return current != nil && current.alive() && (len(current.streams) != 0 || current.reloadHeld.Load())
}
