//go:build !windows

package plugin

func readSystemTimes() systemTimes { return systemTimes{} }
