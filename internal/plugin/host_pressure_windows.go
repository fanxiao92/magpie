package plugin

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

var systemTimesProc = windows.NewLazySystemDLL("kernel32.dll").NewProc("GetSystemTimes")

// Windows reports idle time inside kernel time. Take differences between
// samples and publish only the aggregate busy percentage.
func readSystemTimes() systemTimes {
	var idle, kernel, user uint64
	ok, _, _ := systemTimesProc.Call(uintptr(unsafe.Pointer(&idle)), uintptr(unsafe.Pointer(&kernel)), uintptr(unsafe.Pointer(&user)))
	if ok == 0 {
		return systemTimes{}
	}
	return systemTimes{idle: idle, total: kernel + user}
}
