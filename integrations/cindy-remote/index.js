import { createPlugin } from "./src/plugin.js"

import manifest from "./package.json" with { type: "json" }

export const CindyRemotePlugin = (input, options) => {
  const plugin = createPlugin(input, options)
  try {
    console.error("[cindy-remote] " + JSON.stringify({ schema:1, event:"adapter_initialized", version:manifest.version }))
  } catch { /* Diagnostics must never prevent plugin startup. */ }
  return plugin
}
