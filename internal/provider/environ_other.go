//go:build !windows

package provider

import (
	"hash/maphash"
	"os"
)

// environSum is a hash of this process's environment: the folders every
// file and account is read from are named by it.
func environSum() uint64 {
	var h maphash.Hash
	h.SetSeed(environSeed)
	for _, kv := range os.Environ() {
		h.WriteString(kv)
		h.WriteByte(0)
	}
	return h.Sum64()
}
