import test, { before, after } from "node:test"
import assert from "node:assert/strict"
import { readFile, writeFile, mkdtemp, mkdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"
import { assertPublicPackage } from "../scripts/check-package.mjs"

const root = fileURLToPath(new URL("../", import.meta.url))
const go = process.env.GO || "go"
const supported = process.platform === "win32" && spawnSync(go, ["version"], { windowsHide: true }).status === 0
let directory, executable
before(async () => {
  if (!supported) return
  directory = await mkdtemp(join(tmpdir(), "magpie-first-use-"))
  const source = join(directory, "fixture.go")
  executable = join(directory, "fake magpie.exe")
  await writeFile(source, await readFile(new URL("./fixtures/native-cli.go.txt", import.meta.url)))
  const built = spawnSync(go, ["build", "-o", executable, source], { encoding: "utf8", windowsHide: true })
  assert.equal(built.status, 0, built.stderr)
})
after(async () => { if (directory) await rm(directory, { recursive: true, force: true }) })
const ps = text => "'" + text.replaceAll("'", "''") + "'"
const calls = async file => { try { return (await readFile(file, "utf8")).trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)) } catch (error) { if (error.code === "ENOENT") return []; throw error } }
function run(shell, script, env) {
  return spawnSync(shell, ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    { encoding: "utf8", windowsHide: true, timeout: 30000, env: { ...process.env, ...env } })
}

for (const shell of ["powershell.exe", "pwsh.exe"]) {
  const ready = supported && spawnSync(shell, ["-NoProfile", "-Command", "$PSVersionTable.PSVersion.Major"], { windowsHide: true }).status === 0
  test(`${shell}: API-only setup uses an isolated native UI and restores environment`, { skip: !ready, timeout: 45000 }, async () => {
    const record = join(directory, `${shell}-api.jsonl`), config = join(directory, `${shell} private API config`)
    const result = run(shell, `& ${ps(join(root, "setup.ps1"))} -Magpie ${ps(executable)} -Mode ApiOnly -NonInteractive -ConfigRoot ${ps(config)}; if ($env:XDG_CONFIG_HOME -ne 'original-fixture-value') { throw 'Environment was not restored' }`,
      { MAGPIE_FIXTURE_RECORD: record, MAGPIE_FIXTURE_FAIL: "", XDG_CONFIG_HOME: "original-fixture-value", APPDATA: join(directory, "no-Cindy-profile") })
    assert.equal(result.status, 0, result.stdout + result.stderr)
    const seen = await calls(record)
    assert.deepEqual(seen.map(c => c.args), [["web", "--gateway"]])
    assert.equal(seen[0].config, config)
    assert.equal(seen[0].noAccounts, "1")
    assert.equal(seen[0].address, "127.0.0.1:3426")
  })
  test(`${shell}: Cindy setup preserves scope, correctly quotes JSON and stops when configuration fails`, { skip: !ready, timeout: 45000 }, async () => {
    const config = join(directory, `${shell} private Cindy config`), profile = join(directory, "Cindy profile with spaces")
    await mkdir(join(profile, "safe-storage"), { recursive: true })
    await writeFile(join(profile, "safe-storage/cindy_auth_session_v1.enc"), "fixture-only-not-a-credential")
    await mkdir(join(config, "magpie"), { recursive: true })
    await writeFile(join(config, "magpie/plugins.json"), JSON.stringify({ plugins: [{ spec: root.replace(/[\\/]$/, ""), options: { share: 'fixture "quoted" owner', shareRegion: "global", custom: true } }] }))
    const record = join(directory, `${shell}-cindy.jsonl`)
    const args = `-Magpie ${ps(executable)} -Mode Cindy -NonInteractive -CindyProfile ${ps(profile)} -ConfigRoot ${ps(config)}`
    const result = run(shell, `& ${ps(join(root, "setup.ps1"))} ${args} -NoUI`, { MAGPIE_FIXTURE_RECORD: record, MAGPIE_FIXTURE_FAIL: "" })
    assert.equal(result.status, 0, result.stdout + result.stderr)
    const seen = await calls(record)
    assert.deepEqual(seen.map(c => c.args.slice(0, 2)), [["plugin", "add"], ["plugin", "options"], ["plugin", "login"]])
    assert.equal(seen[0].args[2], root.replace(/[\\/]$/, ""))
    const options = JSON.parse(seen[1].args[3])
    assert.equal(options.share, 'fixture "quoted" owner')
    assert.equal(options.shareRegion, "global")
    assert.equal(options.custom, true)
    assert.equal(options.profile, profile)
    const failedRecord = join(directory, `${shell}-failed.jsonl`)
    const failed = run(shell, `try { & ${ps(join(root, "setup.ps1"))} ${args} } catch { if ($env:XDG_CONFIG_HOME -ne 'original-fixture-value') { exit 3 }; exit 1 }`,
      { MAGPIE_FIXTURE_RECORD: failedRecord, MAGPIE_FIXTURE_FAIL: "plugin options", XDG_CONFIG_HOME: "original-fixture-value" })
    assert.equal(failed.status, 1, failed.stdout + failed.stderr)
    assert.deepEqual((await calls(failedRecord)).map(c => c.args[1]), ["add", "options"])
    await writeFile(join(config, "magpie/plugins.json"), '{"plugins":null}')
    const invalidRecord = join(directory, `${shell}-invalid.jsonl`)
    const invalid = run(shell, `& ${ps(join(root, "setup.ps1"))} ${args} -NoUI`, { MAGPIE_FIXTURE_RECORD: invalidRecord, MAGPIE_FIXTURE_FAIL: "" })
    assert.notEqual(invalid.status, 0)
    assert.deepEqual(await calls(invalidRecord), [])
    assert.equal(await readFile(join(config, "magpie/plugins.json"), "utf8"), '{"plugins":null}')
  })
  test(`${shell}: missing Cindy login makes no native calls; the web launcher preserves ports`, { skip: !ready, timeout: 45000 }, async () => {
    const record = join(directory, `${shell}-missing.jsonl`)
    const result = run(shell, `& ${ps(join(root, "setup.ps1"))} -Magpie ${ps(executable)} -Mode Cindy -NonInteractive -CindyProfile ${ps(join(directory, "missing-profile"))} -NoUI`, { MAGPIE_FIXTURE_RECORD: record, MAGPIE_FIXTURE_FAIL: "" })
    assert.notEqual(result.status, 0)
    assert.deepEqual(await calls(record), [])
    const started = run(shell, `& ${ps(join(root, "start.ps1"))} -Magpie ${ps(executable)} -ConfigRoot ${ps(join(directory, "another config"))} -Port 3526 -Web -WebPort 3530 -NoOpen`, { MAGPIE_FIXTURE_RECORD: record, MAGPIE_FIXTURE_FAIL: "" })
    assert.equal(started.status, 0, started.stdout + started.stderr)
    const seen = await calls(record)
    assert.deepEqual(seen[0].args, ["web", "--gateway", "--addr", "127.0.0.1:3530", "--no-open"])
    assert.equal(seen[0].address, "127.0.0.1:3526")
  })
  test(`${shell}: cancelling first use makes no native calls`, { skip: !ready, timeout: 45000 }, async () => {
    const record = join(directory, `${shell}-cancel.jsonl`)
    const result = run(shell, `function global:Read-Host { return '0' }; & ${ps(join(root, "setup.ps1"))} -Magpie ${ps(executable)}`, { MAGPIE_FIXTURE_RECORD: record, MAGPIE_FIXTURE_FAIL: "" })
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.deepEqual(await calls(record), [])
  })
}

test("package metadata has no publisher-specific account, owner or region defaults", async () => {
  const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"))
  assert.deepEqual(manifest.magpie.options, {})
})
test("distribution rejects private configs even when accidentally selected by a package glob", () => {
  assertPublicPackage(["src/plugin.js", "README.md", "setup.ps1"])
  for (const name of ["providers.json", "providers.json.bak", "PLUGIN-AUTH.JSON", "plugin-auth.json", "caller-keys.json", "auth.json", "local.env", ".env", ".env.local", "local-credentials.json", "cindy-remote-device.json", "key.enc", "MAGPIE-PROFILE/state.json", "safe-storage/record", "COMPACT-v1/scope/record.bin", "auto-backups/provider-data"]) {
    assert.throws(() => assertPublicPackage(["src/" + name]), /Private configuration/)
  }
})
test("npm pack stops when a selected source folder accidentally contains private configuration", { skip: !process.env.npm_execpath, timeout: 30000 }, async () => {
  const fixture = await mkdtemp(join(tmpdir(), "magpie-pack-guard-"))
  try {
    await mkdir(join(fixture, "scripts")); await mkdir(join(fixture, "src"))
    await writeFile(join(fixture, "scripts/check-package.mjs"), await readFile(new URL("../scripts/check-package.mjs", import.meta.url)))
    await writeFile(join(fixture, "package.json"), JSON.stringify({ name: "fixture-private-pack-guard", version: "1.0.0", type: "module", files: ["src", "scripts"], scripts: { prepack: "node scripts/check-package.mjs" } }))
    await writeFile(join(fixture, "src/providers.json"), JSON.stringify({ key: "fixture-only" }))
    const result = spawnSync(process.execPath, [process.env.npm_execpath, "pack", "--dry-run", "--json", "--silent"],
      { cwd: fixture, encoding: "utf8", windowsHide: true, env: { ...process.env, npm_config_ignore_scripts: "false" } })
    assert.notEqual(result.status, 0)
    assert.match(result.stdout + result.stderr, /Private configuration cannot be distributed/)
    assert.match(result.stdout + result.stderr, /providers\.json/)
  } finally { await rm(fixture, { recursive: true, force: true }) }
})
