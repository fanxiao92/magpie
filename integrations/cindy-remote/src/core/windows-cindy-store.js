import { readFile, writeFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { createDecipheriv, createCipheriv, randomBytes, randomUUID, createHash } from "node:crypto";
import { execFile } from "node:child_process";

// Never put the encrypted blob on the command line. Let other turns run
// during registry access and while the Windows helper is starting.
function run(file, args, { timeout, input }) {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, { timeout, windowsHide: true, encoding: "utf8" },
      (error, output) => error ? reject(new Error("Windows profile helper failed")) : resolve(output));
    child.stdin.on("error", reject);
    child.stdin.end(input);
  });
}

// Magpie owns these records. Do not read or write Cindy's linked-share vault.
// DPAPI binds the secret seed and pinned route to this Windows user.
export async function protectAgentNetRecord(value, seal) {
  if (process.platform !== "win32") throw new Error("The Agent-Net guest key requires Windows DPAPI");
  const operation = seal ? "Protect" : "Unprotect";
  const script = "Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); " +
    "$r=[Security.Cryptography.ProtectedData]::" + operation + "($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); " +
    "[Console]::Out.Write([Convert]::ToBase64String($r))";
  const output = await run("powershell.exe", ["-NoProfile","-NonInteractive","-Command",script],
    {input:seal ? Buffer.from(value).toString("base64") : value,timeout:15_000});
  if (!output.trim()) throw new Error("Cannot protect Agent-Net record");
  return seal ? output.trim() : Buffer.from(output.trim(),"base64").toString("utf8");
}

const records = new Set(["cindy_auth_session_v1", "cindy_auth_accounts_v1", "cindy_auth_account_logout_tombstones_v1", "cindy_auth_refresh_token"]);

export async function windowsCindyDeviceId(profile) {
  if (process.platform !== "win32") throw new Error("Cindy session sharing currently requires Windows");
  if (process.env.XDT_DEVICE_ID_OVERRIDE) return process.env.XDT_DEVICE_ID_OVERRIDE;
  // Same lowercase MachineGuid SHA-256 identity used by node-machine-id.
  const raw = await run("reg.exe", ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid", "/reg:64"],
    { timeout: 5000 });
  const guid = raw.match(/MachineGuid\s+REG_SZ\s+([0-9a-f-]+)/i)?.[1];
  if (!guid) throw new Error("Cannot determine Cindy's source device identity; set sourceDeviceId explicitly");
  const hardware = createHash("sha256").update(guid.toLowerCase()).digest("hex");
  try {
    const replacement = JSON.parse(await readFile(join(profile, "device-identity.json"), "utf8"));
    if (replacement.version === 1 && replacement.replaces === hardware && /^[0-9a-f]{64}$/.test(replacement.deviceId)) return replacement.deviceId;
  } catch (error) { if (error.code !== "ENOENT") throw new Error("Cannot read Cindy's source device identity"); }
  return hardware;
}

// Explicit, user-requested reuse of the current account only. Cipher keys and
// plaintext are held in this process; neither is passed on a command line.
export async function openWindowsCindyStore(profile) {
  if (process.platform !== "win32") throw new Error("Current-profile import is implemented for Windows only");
  const localState = JSON.parse(await readFile(join(profile, "Local State"), "utf8"));
  const protectedKey = Buffer.from(localState.os_crypt?.encrypted_key ?? "", "base64");
  if (protectedKey.subarray(0, 5).toString() !== "DPAPI") throw new Error("Unsupported Cindy credential encryption backend");
  let key;
  try {
    const script = "Add-Type -AssemblyName System.Security; $blob=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $plain=[Security.Cryptography.ProtectedData]::Unprotect($blob,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($plain))";
    const result = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      input: protectedKey.subarray(5).toString("base64"), timeout: 15_000,
    });
    key = Buffer.from(result.trim(), "base64");
  } catch { throw new Error("Windows could not unlock the current user's Cindy credential key"); }
  if (key.length !== 32) { key.fill(0); throw new Error("Invalid Windows credential key"); }
  const path = name => join(profile, "safe-storage", `${name}.enc`);
  return {
    async read(name) {
      if (!records.has(name)) throw new Error("Credential record is outside this session's scope");
      const data = Buffer.from((await readFile(path(name), "utf8")).trim(), "base64");
      if (!["v10", "v11"].includes(data.subarray(0, 3).toString())) throw new Error("Unsupported Cindy credential record");
      const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(3, 15));
      decipher.setAuthTag(data.subarray(-16));
      const plaintext = Buffer.concat([decipher.update(data.subarray(15, -16)), decipher.final()]);
      try { return name === "cindy_auth_refresh_token" ? plaintext.toString("utf8") : JSON.parse(plaintext.toString("utf8")); }
      catch { throw new Error("Cannot decode Cindy's encrypted credential record"); }
      finally { plaintext.fill(0); }
    },
    async write(name, value) {
      if (!records.has(name)) throw new Error("Credential record is outside this session's scope");
      const nonce = randomBytes(12), plaintext = Buffer.from(name === "cindy_auth_refresh_token" ? value : JSON.stringify(value));
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      let encoded;
      try { encoded = Buffer.concat([Buffer.from("v10"), nonce, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]).toString("base64"); }
      finally { plaintext.fill(0); }
      const target = path(name), temporary = `${target}.${randomUUID()}.tmp`;
      try { await writeFile(temporary, encoded, { mode: 0o600, flag: "wx" }); await rename(temporary, target); }
      finally { await unlink(temporary).catch(error => { if (error.code !== "ENOENT") throw error; }); }
    },
    close() { key.fill(0); },
  };
}
