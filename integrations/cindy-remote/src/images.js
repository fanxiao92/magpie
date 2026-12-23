import { createHash } from "node:crypto"
import { clientError } from "./diagnostics.js"

// Match Cindy remote-agent/wire.ts. Never dereference a client path or URL.
// The attachment bytes live only as long as the incoming transcript. Only
// the position and digest participate in its native history fingerprint.
const parts = new WeakMap()
const perImage = 20 * 1024 * 1024
const maxBytes = 24 * 1024 * 1024
const extensions = { "image/png":"png", "image/jpeg":"jpg", "image/gif":"gif", "image/webp":"webp" }
const fail = message => { throw clientError(message, 400, "unsupported_request") }

function signature(bytes) {
  if (bytes.length >= 24 && bytes.readUInt32BE(0) === 0x89504e47 && bytes.readUInt32BE(4) === 0x0d0a1a0a &&
      bytes.toString("latin1",12,16) === "IHDR") return "image/png"
  if (bytes.length >= 4 && bytes.readUInt16BE(0) === 0xffd8 && bytes[2] === 0xff) return "image/jpeg"
  if (bytes.length >= 13 && /^GIF8[79]a$/.test(bytes.toString("latin1",0,6))) return "image/gif"
  if (bytes.length >= 16 && bytes.toString("latin1",0,4) === "RIFF" && bytes.toString("latin1",8,12) === "WEBP") return "image/webp"
}

function readImage(block, budget) {
  const url = block?.image_url?.url
  const header = typeof url === "string" && /^data:(image\/(?:png|jpeg|gif|webp));base64,/i.exec(url)
  if (!header) fail("Use an inline base64 PNG, JPEG, GIF or WebP image")
  const mimeType = header[1].toLowerCase()
  const data = url.slice(header[0].length)
  if (budget.count >= 32 || data.length > 4 * Math.ceil(perImage / 3)) fail("Image count or size exceeds the attachment limit")
  if (!data || data.length % 4 || /[^A-Za-z0-9+/=]/.test(data)) fail("Invalid base64 image")
  const bytes = Buffer.from(data,"base64")
  if (bytes.length > perImage || budget.bytes + bytes.length > maxBytes) fail("Image data exceeds the attachment limit")
  if (signature(bytes) !== mimeType || bytes.toString("base64") !== data) fail("Invalid image encoding or media type")
  budget.bytes += bytes.length
  budget.count++
  const digest = createHash("sha256").update(bytes).digest("hex")
  return { type:"image", mimeType, data, digest, label:"[Image " + budget.count + "]" }
}

export function readContent(role, blocks, budget, toolCallId) {
  if (!Array.isArray(blocks)) fail("Invalid message content")
  const keys = []
  const content = blocks.map((block,index) => {
    if (block?.type === "text" && typeof block.text === "string") return {type:"text",text:block.text}
    if (block?.type !== "image_url" || (role !== "user" && role !== "tool")) fail("Unsupported content or image role")
    const image = readImage(block, budget)
    keys.push([index,image.digest])
    return image
  })
  const row = {role,...(role === "tool" && {tool_call_id:toolCallId}),text:content.map(block => block.label ?? block.text).join("\n")}
  if (keys.length) {
    if (blocks.length > 512) fail("Too many content blocks for one remote message")
    row.imageKeys = keys
    parts.set(row,content)
  }
  return row
}

// The remote tokenizer reports actual usage later. Keep a local allowance
// for vision during preflight, never count the base64 characters as text.
export function imageAllowance(rows) {
  return (rows || []).reduce((n,row) => n + (row.imageKeys?.length || 0) * 2048, 0)
}

export function toolContent(row, text) {
  return parts.get(row)?.map(block => block.type === "image"
    ? {type:"image", data:block.data, mimeType:block.mimeType} : block) ?? [{type:"text",text}]
}

export function userMessage(prompt, rows) {
  const content = [], attachments = []
  const direct = rows?.length === 1 && rows[0].text === prompt && parts.has(rows[0])
  if (!direct) content.push({type:"text",text:prompt})
  for (const row of rows || []) {
    for (const block of parts.get(row) || []) {
      if (block.type === "text") {
        if (direct) content.push(block)
        continue
      }
      // Serialized history keeps each marker in its original turn, even
      // when repeated tool text has been packed into exact references.
      if (!direct) content.push({type:"text",text:block.label})
      content.push({type:"image",attachment:attachments.length,mimeType:block.mimeType})
      attachments.push({data:block.data,ext:extensions[block.mimeType]})
    }
  }
  if (content.length > 512) fail("Too many content blocks for one remote message")
  return {type:"user",content,...(attachments.length ? {attachments} : {})}
}
