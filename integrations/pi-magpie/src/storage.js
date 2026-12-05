import { readFile, writeFile, mkdir, rename, unlink } from "node:fs/promises"
import { dirname } from "node:path"
import { randomUUID, createHash } from "node:crypto"

export const credentialScope = (baseUrl, key) => createHash("sha256").update(JSON.stringify([baseUrl, key])).digest("hex")

export async function readJSON(file, missing) {
  try { return JSON.parse((await readFile(file, "utf8")).replace(/^\uFEFF/, "")) }
  catch (error) { if (error.code === "ENOENT") return missing; throw new Error("无法读取 Magpie 的本地设置或缓存，请检查 JSON 文件；原文件未修改") }
}

export async function writeJSON(file, value) {
  await mkdir(dirname(file), { recursive: true })
  const temporary = file + "." + randomUUID() + ".tmp"
  try { await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", { mode: 0o600, flag: "wx" }); await rename(temporary, file) }
  finally { await unlink(temporary).catch(error => { if (error.code !== "ENOENT") throw error }) }
}
