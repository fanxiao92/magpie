import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join, dirname } from "node:path"
import { pathToFileURL, fileURLToPath } from "node:url"

export async function loadPi() {
  try {
    const sdk = await import("@earendil-works/pi-coding-agent")
    const ai = await import("@earendil-works/pi-ai")
    const entry = fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent"))
    return { sdk, ai, cli: join(dirname(entry), "cli.js") }
  } catch (error) { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error }
  const agentDir = process.env.PI_MAGPIE_TEST_AGENT_DIR || join(homedir(), ".pi", "agent")
  const version = (await readFile(join(agentDir, "install/current-version"), "utf8")).trim()
  if (!/^[0-9A-Za-z._+-]+$/.test(version)) throw new Error("Invalid Pi runtime version")
  const root = join(agentDir, "install/releases", version, "node_modules/@earendil-works")
  return { sdk: await import(pathToFileURL(join(root, "pi-coding-agent/dist/index.js")).href),
    ai: await import(pathToFileURL(join(root, "pi-ai/dist/index.js")).href),
    cli: join(root, "pi-coding-agent/dist/cli.js") }
}
