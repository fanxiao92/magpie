import { REMOTE_AGENT_CHANNEL } from "./core/cindy-upstream/link.js"
import { diagnosticError } from "./diagnostics.js"

export const isPluginShare = row => row.providerId?.startsWith("acp-plugin:") === true

// The share owner projects this list for the current member. Never infer ACP
// access from a similarly named native model or the owner's unfiltered list.
export function pluginModels(engines, row, caps) {
  if (!caps.pluginEngines || !caps.virtualWorkspace || !isPluginShare(row) || !Array.isArray(engines)) return []
  const engine = engines.find(item => item?.providerId === row.providerId)
  const use = engine?.remoteUse
  if (engine?.availability?.state !== "available" || use?.shareSupported !== true ||
      use.enabled !== true || use.supported !== true || !Array.isArray(engine.models)) return []
  const tools = caps.localApplication === true && caps.pluginEngineLocalApplication === true && engine.hostToolsOnly === true
  const rows = [], seen = new Set()
  for (const item of engine.models) {
    const model = item?.id
    if (typeof model !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,255}$/.test(model) || seen.has(model) || item.disabled) continue
    seen.add(model)
    const efforts = Array.isArray(item.efforts) ? item.efforts.filter(e=>["minimal","low","medium","high","xhigh","max"].includes(e)) : []
    rows.push({id:"plugin/acp/"+model,legacyId:row.shareId+"/acp/"+model, model, shareId:row.shareId,agentKind:"acp",
      name:row.providerLabel+" · "+(item.displayName || model)+(tools ? " [ACP]" : " [ACP · text only]"),
      toolCall:tools, supportsImageInput:false, efforts,
      defaultEffort:efforts.includes(item.defaultEffort) ? item.defaultEffort : undefined,
      context:32768,output:4096})
  }
  return rows
}

// An ordinary ACP guest uses the owner's native Agent-Net endpoint. It has
// neither a built-in task allocation nor authority over any other run.
export function bindPluginRun({peer,transport,signal,runId,caps,invoke,reconnect}) {
  let opened=false, closed=false
  if (!transport?.linked || !caps?.pluginEngines || !caps.virtualWorkspace) throw diagnosticError("capability_unsupported")
  return {peer,transport,signal,caps,reconnect,
    async invoke(channel,args,timeout) {
      const op=args?.[0]
      if (closed || channel!==REMOTE_AGENT_CHANNEL || args.length!==1 ||
          !["upload","open","poll","call","reply","close"].includes(op?.op) ||
          (op.op==="open" && (op.agentKind!=="acp" || opened)) ||
          (op.op==="poll" ? op.runs?.length!==1 || op.runs[0].runId!==runId :
           op.op!=="upload" && op.runId!==runId)) throw diagnosticError("protocol_invalid")
      if (op.op==="close") closed=true
      else if (op.method!=="abort") signal?.throwIfAborted()
      if (op.op==="open") opened=true
      return invoke(channel,args,timeout)
    },
    async finish() {
      if (!opened || closed) return
      closed=true
      await invoke(REMOTE_AGENT_CHANNEL,[{op:"close",runId,mode:"close",reason:"navigation"}],3000).catch(()=>{})
    }}
}
