package gateway

import (
	"net/http"
	"strconv"

	"github.com/yetone/magpie/internal/provider"
)

const rebuildHeader = "X-Cindy-Rebuild-Tokens"

// This is a context estimate, not billed usage. Never copy arbitrary
// plugin headers or accept this hint from a different fallback member.
func copyRebuildHint(dst http.Header, res *http.Response, id string, proto provider.Protocol) {
	dst.Del(rebuildHeader)
	if id != "cindy-remote" || proto != provider.Chat || res.StatusCode != http.StatusOK {
		return
	}
	values := res.Header.Values(rebuildHeader)
	if len(values) != 1 {
		return
	}
	n, err := strconv.ParseUint(values[0], 10, 31)
	if err == nil && n > 0 && strconv.FormatUint(n, 10) == values[0] {
		dst.Set(rebuildHeader, values[0])
	}
}
