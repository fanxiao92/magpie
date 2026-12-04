import { readFileSync } from "node:fs";
import { writeFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { createDecipheriv, createCipheriv, randomBytes, randomUUID, createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const records = new Set(["cindy_auth_session_v1", "cindy_auth_accounts_v1", "cindy_auth_account_logout_tombstones_v1", "cindy_auth_refresh_token"]);

export function windowsCindyDeviceId(profile) {
  if (process.platform !== "win32") throw new Error("Cindy session sharing currently requires Windows");
  if (process.env.XDT_DEVICE_ID_OVERRIDE) return process.env.XDT_DEVICE_ID_OVERRIDE;
  // Same lowercase MachineGuid SHA-256 identity used by node-machine-id.
  const raw = execFileSync("reg.exe", ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid", "/reg:64"],
    { encoding: "utf8", windowsHide: true, timeout: 5000, stdio: ["ignore", "pipe", "ignore"] });
  const guid = raw.match(/MachineGuid\s+REG_SZ\s+([0-9a-f-]+)/i)?.[1];
  if (!guid) throw new Error("Cannot determine Cindy's source device identity; set sourceDeviceId explicitly");
  const hardware = createHash("sha256").update(guid.toLowerCase()).digest("hex");
  try {
    const replacement = JSON.parse(readFileSync(join(profile, "device-identity.json"), "utf8"));
    if (replacement.version === 1 && replacement.replaces === hardware && /^[0-9a-f]{64}$/.test(replacement.deviceId)) return replacement.deviceId;
  } catch (error) { if (error.code !== "ENOENT") throw new Error("Cannot read Cindy's source device identity"); }
  return hardware;
}

// Explicit, user-requested reuse of the current account only. Cipher keys and
// plaintext are held in this process; neither is passed on a command line.
export function openWindowsCindyStore(profile) {
  if (process.platform !== "win32") throw new Error("Current-profile import is implemented for Windows only");
  const localState = JSON.parse(readFileSync(join(profile, "Local State"), "utf8"));
  const protectedKey = Buffer.from(localState.os_crypt?.encrypted_key ?? "", "base64");
  if (protectedKey.subarray(0, 5).toString() !== "DPAPI") throw new Error("Unsupported Cindy credential encryption backend");
  let key;
  try {
    const script = "Add-Type -AssemblyName System.Security; $blob=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $plain=[Security.Cryptography.ProtectedData]::Unprotect($blob,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($plain))";
    const result = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      input: protectedKey.subarray(5).toString("base64"), encoding: "utf8", windowsHide: true,
      timeout: 15_000, stdio: ["pipe", "pipe", "ignore"],
    });
    key = Buffer.from(result.trim(), "base64");
  } catch { throw new Error("Windows could not unlock the current user's Cindy credential key"); }
  if (key.length !== 32) { key.fill(0); throw new Error("Invalid Windows credential key"); }
  const path = name => join(profile, "safe-storage", `${name}.enc`);
  return {
    read(name) {
      if (!records.has(name)) throw new Error("Credential record is outside this session's scope");
      const data = Buffer.from(readFileSync(path(name), "utf8").trim(), "base64");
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
