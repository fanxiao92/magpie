package provider

import (
	"hash/maphash"
	"syscall"
	"unsafe"
)

// Hash the same immutable environment snapshot as syscall.Environ. Converting
// every entry to a Go string for each catalog stamp costs one allocation per
// variable, including on a cache hit while the catalog mutex is held.
func environSum() uint64 {
	block, err := syscall.GetEnvironmentStrings()
	if err != nil {
		// Never reuse a previous stamp if the environment can't be read.
		return maphash.Bytes(maphash.MakeSeed(), nil)
	}
	defer syscall.FreeEnvironmentStrings(block)
	// GetEnvironmentStringsW returns NUL-terminated UTF-16 strings followed
	// by an empty one. Include each separator and never read past that empty
	// string. The byte slice is borrowed only until the deferred free.
	start := unsafe.Pointer(block)
	end := start
	const size = unsafe.Sizeof(*block)
	for *(*uint16)(end) != 0 {
		for *(*uint16)(end) != 0 {
			end = unsafe.Add(end, size)
		}
		end = unsafe.Add(end, size)
	}
	return maphash.Bytes(environSeed, unsafe.Slice((*byte)(start), uintptr(end)-uintptr(start)))
}
