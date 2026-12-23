// Pi Chat Completions moves all images in a consecutive tool group to a
// synthetic user message. Only the originating Pi context can disambiguate
// that envelope from a real follow-up with the same text.
function groupsOf(messages) {
  const groups = new Map(), seen = new Set()
  for (let i = 0; i < messages.length;) {
    if (messages[i].role !== "toolResult") { i++; continue }
    const group = []
    while (messages[i]?.role === "toolResult") {
      const { toolCallId:id, content } = messages[i++]
      if (!id || seen.has(id) || !Array.isArray(content)) return
      seen.add(id)
      group.push({id, images:content.filter(b => b.type === "image")})
    }
    if (group.some(item => item.images.length)) groups.set(group[0].id,group)
  }
  return groups
}

function bindImages(rows, group, start) {
  const extra = rows[start + group.length]
  if (extra?.role !== "user" || !Array.isArray(extra.content)) return
  const [label, ...blocks] = extra.content
  if (label?.type !== "text" || label.text !== "Attached image(s) from tool result:") return
  let j = 0
  const replies = []
  for (const {id, images} of group) {
    const row = rows[start + replies.length]
    if (row.role !== "tool" || row.tool_call_id !== id || typeof row.content !== "string") return
    if (!images.length) { replies.push(row); continue }
    const content = [{type:"text",text:row.content}]
    for (const {mimeType,data} of images) {
      const block = blocks[j++]
      if (block?.type !== "image_url" || block.image_url?.url !== "data:"+mimeType+";base64,"+data) return
      content.push(block)
    }
    replies.push({...row, content})
  }
  if (j === blocks.length) return replies
}

function attach(payload, groups) {
  const rows = payload?.messages
  if (!Array.isArray(rows)) return payload
  const seen = new Set()
  for (const row of rows) {
    if (row.role !== "tool") continue
    if (seen.has(row.tool_call_id)) return payload
    seen.add(row.tool_call_id)
  }
  const messages = []
  let changed = false
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const group = row.role === "tool" && rows[i-1]?.role !== "tool" && groups.get(row.tool_call_id)
    const bound = group && bindImages(rows, group, i)
    if (!bound) { messages.push(row); continue }
    messages.push(...bound)
    i += group.length
    changed = true
  }
  return changed ? {...payload,messages} : payload
}

// Run before any caller hook. An extension can still change or replace
// the final payload. Never infer tool ownership from an extension's output.
export function withToolImages(model, context, options) {
  if (!model.id.startsWith("cindy-remote/") || !model.input?.includes("image")) return options
  const groups = groupsOf(context.messages ?? [])
  if (!groups?.size) return options
  return {...options, async onPayload(payload, target) {
    const next = attach(payload, groups)
    const result = await options?.onPayload?.(next, target)
    return result === undefined ? next : result
  }}
}
