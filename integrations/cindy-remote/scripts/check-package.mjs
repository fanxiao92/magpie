import { execFileSync } from "node:child_process"
import { basename, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const privateNames = new Set(["providers.json", "plugin-auth.json", "caller-keys.json", "auth.json",
  "local-credentials.json", "device-identity.json", "cindy-remote-device.json", ".env", "local.env"])
export function assertPublicPackage(files) {
  for (const file of files) {
    const path = typeof file === "string" ? file : file.path
    const name = basename(path.replaceAll("\\", "/")).toLowerCase()
    if ([...privateNames].some(privateName => name === privateName || name.startsWith(privateName + ".") || name === privateName + "~") || name.endsWith(".enc") ||
        path.split(/[\\/]/).some(part => ["safe-storage", "magpie-profile", "compact-v1", "auto-backups", ".git"].includes(part.toLowerCase()))) {
      throw new Error(`Private configuration cannot be distributed: ${path}`)
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.env.npm_execpath) throw new Error("Run this guard through npm pack")
  const root = fileURLToPath(new URL("../", import.meta.url))
  const packed = JSON.parse(execFileSync(process.execPath, [process.env.npm_execpath, "pack", "--dry-run", "--ignore-scripts", "--json"],
    { cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }))[0]
  assertPublicPackage(packed.files)
  console.error("Package checked: no private gateway configuration or credential files")
}
