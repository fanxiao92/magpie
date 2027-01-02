import { accessFailure } from "./share-access.js"
import { imageAllowance } from "./images.js"
import { guestTaskId } from "./guest-execution.js"
import { createOpenGate } from "./open-gate.js"
import { untilCancelled } from "./recovery.js"
import { confirmedClose, createCheckpoints, resultSuffix } from "./compact-checkpoints.js"
import { renderHistory, rebuildThreshold } from "./rebuild-budget.js"
import { runSummaryParts } from "./summary-parts.js"
import { maxSegments } from "./segment-plan.js"
import { compactBranch, restoreBranch } from "./branch-summary.js"
import { remoteContext } from "./remote-context.js"
import { createHistory, userSuffixStart } from "./session-history.js"
import { checkRebuild, planToolPressure, toolPressure } from "./rebuild.js"
import { createMetadataCache } from "./metadata.js"
import { createContinuations, continuationKey, transcriptKey } from "./continuations.js"
import { join } from "node:path"
import { createCindySessionBridge } from "./core/cindy-session.js"
import { createCindyAccount, loadCindyDevice, CINDY_CN } from "./core/cindy-account.js"
import { receivedShares, connectShare, closeSharedConnections } from "./core/cindy-shares.js"
import { askCindyShare } from "./core/cindy-agent.js"
import { boundedMap } from "./provider-directory.js"
import { createLinkStore } from "./agent-net.js"
import { pluginModels, isPluginShare } from "./plugin-engine.js"
import { sharedModels, shareRouteAliases, stableAliases, thinkingForModel } from "./catalog.js"
import { REMOTE_AGENT_CHANNEL, parseRemoteAgentCaps, parseRemoteAgentPollResult } from "./core/cindy-upstream/link.js"
import { classifyFailure, clientError, diagnosticError } from "./diagnostics.js"

export async function createBackend(config, { directory, share, shareRegion, holdReload }) {
  const bridge = await createCindySessionBridge(config)
  try {
    const device = await loadCindyDevice(join(directory, "cindy-remote"))
    const account = createCindyAccount({ device, sessionBridge: bridge,
      ...(bridge.region === "cn" ? { endpoints: CINDY_CN } : {}) })
    const region = shareRegion || bridge.region
    if (!["cn", "global"].includes(region)) throw new Error("shareRegion must be cn or global")
    const checkpointDir = bridge.accountKey && join(directory, "cindy-remote", "compact-v1",
      transcriptKey([bridge.accountKey, bridge.profile, bridge.sourceDeviceId, device.id, region]))
    const aliasFile = createLinkStore()
    const aliases = stableAliases(()=>aliasFile(JSON.stringify(["magpie-aliases-v1",bridge.accountKey,device.id,region])))
    return shareBackend({ bridge, account, region, share, holdReload, checkpointDir, aliases })
  } catch (error) { bridge.close(); throw error }
}

export function shareBackend({ bridge, account, region, share, holdReload, checkpointDir, aliases = shareRouteAliases, list = receivedShares, connect = connectShare, authWait }) {
  const matches = row => row.status === "active" && (!share || row.shareId === share || row.owner?.displayName === share)
  async function session(signal, diagnostics) {
    try {
      return await untilCancelled(() => list(account, null, {region, signal, diagnostics, wait:authWait}), signal)
    } catch (error) {
      signal?.throwIfAborted()
      throw accessFailure(error, "share_session", diagnostics)
    }
  }
  async function leaseFor(current, row, signal) {
    signal?.throwIfAborted()
    const pending = Promise.resolve(connect(account, current, row, { signal, shared: true }))
    try { return await untilCancelled(() => pending, signal) }
    catch (error) {
      // A lease granted after the caller left still belongs to this request.
      if (signal?.aborted) void pending.then(lease => lease.close()).catch(() => {})
      throw error
    }
  }
  const cache = createMetadataCache(), parked = createContinuations({ holdReload }), sessions = createHistory()
  const checkpoints = createCheckpoints({directory:checkpointDir})
  const opens = createOpenGate()
  let revision = 0, checkpointGeneration = 0
  function revoked() {
    revision++
    checkpointGeneration++
    cache.clear()
    parked.clear()
    sessions.clear()
    checkpoints.clear()
    throw diagnosticError("authorization_revoked")
  }
  const keyOf = row => JSON.stringify([region, row.shareId, row.hostDeviceId, row.providerId, row.owner?.displayName, row.providerLabel, row.memberId, row.network?.networkId,row.network?.rootPublicKey])
  // Keep only a share key, never the completed HTTP request or its transcript.
  const holdFor = key => async ({ runId, cursor }, parent) => {
    const signal = AbortSignal.any([parent, AbortSignal.timeout(20_000)])
    const current = await session(signal)
    const row = current.shares.find(item => matches(item) && keyOf(item) === key)
    if (!row) return false
    const lease = await leaseFor(current, row, signal)
    try {
      signal.throwIfAborted()
      // Poll is a read by byte offset, not an acknowledgement. The client
      // must still consume the entire buffered tail when the tool returns.
      const result = await untilCancelled(() => lease.invoke(REMOTE_AGENT_CHANNEL,
        [{ op: "poll", runs: [{ runId, cursor, hold: true }], waitMs: 0, maxBytes: 64 * 1024 }], 10_000), signal)
      const run = parseRemoteAgentPollResult(result).runs.find(item => item.runId === runId)
      return run && !run.missing && !run.done
    } finally { lease.close() }
  }
  const discover = (current, row, signal, diagnostics, force = false) => cache.get(keyOf(row), async sharedSignal => {
    // This short-lived lease belongs to discovery, not its first waiter.
    const link = await leaseFor(current, row, sharedSignal)
    try {
      if (isPluginShare(row)) {
        const raw=await untilCancelled(()=>link.invoke(REMOTE_AGENT_CHANNEL,[{op:"caps"}]),sharedSignal)
        const caps={...parseRemoteAgentCaps(raw),pluginEngineLocalApplication:raw.pluginEngineLocalApplication===true}
        const engines=caps.pluginEngines ? await untilCancelled(()=>link.invoke("maker:list-plugin-engines",[]),sharedSignal) : []
        return {caps,rows:pluginModels(engines,row,caps)}
      }
      const [raw, catalog] = await untilCancelled(() => Promise.all([
        link.invoke(REMOTE_AGENT_CHANNEL, [{ op: "caps" }]), link.invoke("maker:provider:list", [])
      ]), sharedSignal)
      const caps = parseRemoteAgentCaps(raw)
      const rows = sharedModels(catalog, row, caps.agents.filter(a => a.available).map(a => a.kind))
      return { caps, rows }
    } finally { link.close() }
  }, { signal, diagnostics, force })
  return {
    recovery: {}, continuations: true, catalogRevision: () => revision,
    metadata: { profile: bridge.profile, sourceDeviceId: bridge.sourceDeviceId, accountKey: bridge.accountKey },
    authorize: signal => bridge.getAccessToken({ signal }),
    async catalog(signal, diagnostics, force) {
      diagnostics?.stage("authorization")
      const current = await session(signal, diagnostics)
      const result = []
      const shares = current.shares.filter(matches), names = await aliases(shares)
      diagnostics?.stage("catalog_lookup")
      const groups = await boundedMap(shares,4,async row=>{
        const active = shares.length>1 ? AbortSignal.any([...(signal?[signal]:[]), AbortSignal.timeout(15_000)]) : signal
        const {rows}=await discover(current,row,active,diagnostics,force)
        return rows.map(model=>({...model, scope:keyOf(row), id:names.get(row.shareId)+model.id.slice(model.id.indexOf("/"))}))
      })
      signal?.throwIfAborted()
      for(const group of groups) if(group.status==="fulfilled")result.push(...group.value)
      const failures=groups.filter(group=>group.status==="rejected")
      if(failures.length && !result.length)throw failures[0].reason
      if(shares.length>1 || failures.length)console.error("[cindy-remote] "+JSON.stringify({schema:1,event:"share_catalog",
        groups:shares.length,failed:failures.length,models:result.length,acp:result.filter(r=>r.agentKind==="acp").length,
        text_only:result.filter(r=>r.toolCall===false).length}))
      return result
    },
    async *stream(route, request, signal, diagnostics, recovery) {
      request.retireSuperseded = undefined
      diagnostics?.stage("authorization")
      const current = await session(signal, diagnostics)
      diagnostics?.stage("share_lookup")
      const row = current.shares.find(s => s.shareId === route.shareId && matches(s))
      if (!row) revoked()
      if (route.scope && route.scope!==keyOf(row)) throw diagnosticError("authorization_revoked")
      diagnostics?.stage("share_connect")
      const connection = await leaseFor(current, row, signal)
      let retained = false, claimedRun
      try {
        diagnostics?.stage("model_lookup")
        if (recovery?.retryOpen && request.startPeer && request.startPeer !== keyOf(row)) {
          throw diagnosticError("authorization_revoked")
        }
        // Another request can refill the cache while this one backs off.
        // Require a live capabilities/catalog round trip on an open retry.
        let { caps, rows } = await discover(current, row, signal, diagnostics, !!(isPluginShare(row) || recovery?.groupSwitchToken || recovery?.retryOpen))
        const matchesRoute = m => m.legacyId === route.legacyId && m.model === route.model && m.agentKind === route.agentKind
        const selected = rows.find(matchesRoute)
        if (!selected) {
          throw diagnosticError("model_unavailable")
        }
        if (selected.toolCall===false && (request.tools?.length || request.transcript?.some(m=>m.role==="tool" || m.tool_calls?.length))) {
          throw clientError("This shared ACP engine has no client tool permission",400,"unsupported_request")
        }
        if (request.imageTokens && !selected.supportsImageInput) {
          throw clientError("The selected Cindy model no longer accepts images", 400, "unsupported_request")
        }
        if (recovery?.retryOpen) {
          // Discovery has its own lease. Recheck this peer on the shared
          // relay after discovery and restore only a missing handshake.
          diagnostics?.stage("share_connect")
          signal?.throwIfAborted()
          diagnostics?.mark({ open_retry_peer_ready: false })
          await untilCancelled(() => connection.reconnect(), signal)
          signal?.throwIfAborted()
          diagnostics?.mark({ open_retry_peer_ready: true })
          diagnostics?.stage("model_lookup")
        }
        const thinking = thinkingForModel(selected, request.thinkingEnabled === false ? "none" : request.effort)
        // A relay may change the serving member, never the authorized
        // share, model or context used to prepare the replacement prompt.
        const quotaScope = transcriptKey([keyOf(row),route.legacyId,route.model,route.agentKind,
          selected.context,selected.contextWindowBudget,thinking])
        if (recovery?.quotaSwitch && request.quotaScope !== quotaScope) throw diagnosticError("authorization_revoked")
        request.quotaScope = quotaScope
        if (recovery && request.toolBoundary) recovery.toolBoundary = true
        const transcript = request.transcript
        const guestTask = connection.prepareRun
          ? guestTaskId(account.device.id, region, row.shareId, request.guestSession ?? request.sessionKey) : undefined
        if (transcript?.at(-1)?.role === "tool") diagnostics?.mark({tool_result_pending:false})
        let continuation, fingerprint, followup, resultIndex, claimTools = request.tools
        const sessionFor = tools => request.sessionKey && transcriptKey([request.sessionKey, keyOf(row),
          route.legacyId, selected.contextWindowBudget, thinking, request.instructions, tools])
        if (transcript && recovery && route.agentKind === "pi" && (!recovery.groupSwitchToken || recovery.quotaSwitch)) {
          const scope = tools => [keyOf(row), route.legacyId, thinking, request.instructions, tools, request.sessionKey]
          const searchKey = (prefix, call, text) => continuationKey(
            ["pi-search-v1",sessionFor(null),quotaScope],prefix,call,text)
          resultIndex = transcript.length - 1
          while (resultIndex > 0 && transcript[resultIndex].role === "user") resultIndex--
          const assistant = transcript[resultIndex-1], result = transcript[resultIndex]
          const call = assistant?.tool_calls?.[0]
          if (!recovery.groupSwitchToken && !recovery.retryOpen && result.role === "tool" && assistant?.tool_calls?.length === 1 && call.id === result.tool_call_id) {
            const prefix = transcriptKey(transcript.slice(0, resultIndex-1))
            if (request.sessionKey && call.name==="tool_search") {
              const original = checkpoints.searchTools(searchKey(prefix,call,assistant.text),request.tools,false,diagnostics)
              if (original) {
                claimTools = original
                diagnostics?.mark({tool_catalog_added:request.tools.length-original.length})
              }
            }
            const digest = continuationKey(scope(claimTools), prefix, call, assistant.text)
            if (resultIndex === transcript.length - 1) fingerprint = digest
            else followup = digest
          }
          const state = fingerprint && parked.take(call.id, fingerprint)
          const generation = checkpointGeneration
          claimedRun = state?.runId
          state?.release()
          let savedNative = false
          continuation = { state, transcript, result: result.text, window:selected.context,
            saveCancelled(native) {
              // The live tool claim remains spent. Only an exact subsequent
              // user turn can resume this closed, already compacted history.
              if (generation !== checkpointGeneration || !key || !fingerprint || !signal?.aborted ||
                  !request.remoteContext?.epoch || (!state?.checkpoint && !native.compactedTool)) return
              // An old tool reservation is insufficient evidence about a
              // boundary received on this request. Require a verified change.
              if (!native.compactedTool && state?.context?.epoch !== request.remoteContext.epoch) return
              if (native.compactedTool && ((request.remoteContext.window ?? selected.context) !== selected.context ||
                  request.remoteContext.pre_tokens !== native.compactedTool.preTokens)) return
              const saved = checkpoints.save(key, transcriptKey(transcript),
                {...native, cancelled:true, context:request.remoteContext, branchRef:request.branchRef}, diagnostics)
              if (native.compactedTool) diagnostics?.mark({tool_compact_saved:saved})
              savedNative = saved
              diagnostics?.mark({cancelled_checkpoint_saved:saved})
            },
            saveTimeout() {
              if (generation !== checkpointGeneration || !key || !fingerprint || savedNative || !signal?.aborted) return
              const saved = checkpoints.save(key,transcriptKey(transcript),
                {recoveryOnly:true,branchRef:request.branchRef},diagnostics)
              diagnostics?.mark({tool_recovery_saved:saved})
            },
            park(call, text, pending) {
              if (signal?.aborted) return false
              const hold = /^(bash|batch|codemode)$/i.test(call.name) ? holdFor(keyOf(row)) : undefined
              const prefix = transcriptKey(transcript)
              const digest = continuationKey(scope(request.tools), prefix, call, text)
              const saved = { ...pending, branchRef:request.branchRef, context: remoteContext(request.remoteContext),
                baseTokens:request.remoteContext.tokens ?? request.remoteContext.estimated_tokens, release:connection.close }
              retained = parked.park(call.id, digest, saved, releaseParked(connection, pending.runId),
                hold, hold && diagnostics?.handoffEnd)
              if (retained && key && call.name==="tool_search") {
                checkpoints.searchTools(searchKey(prefix,call,text),request.tools,true,diagnostics)
              }
              if (retained && key && pending.nativeId) saved.pressure = toolPressure(request, selected.context, pending)
              // A lone initial goal leaves no older exchange to compact. Keep
              // its low anchor in memory for a later consecutive call.
              const guard = saved.pressure && (transcript.length > 1 ||
                saved.pressure.tokens >= rebuildThreshold(selected.context))
              if (retained && key && (saved.context.epoch || guard) && pending.nativeId) {
                saved.checkpoint = checkpoints.save(key, digest, { ...saved, task:pending.nativeTask }, diagnostics)
                diagnostics?.mark({checkpoint_saved:saved.checkpoint})
              }
              return retained
            }
          }
        }
        // Claim exactly the original tool receipt once. New calls and completed
        // history belong to the expanded catalog, never the old one.
        const key = continuation && sessionFor(request.tools)
        const claimKey = claimTools === request.tools ? key : sessionFor(claimTools)
        const addedTools = claimTools !== request.tools ? request.tools.filter(t=>!claimTools.includes(t)) : undefined
        diagnostics?.mark({ session_scoped: !!key })
        // A native binding is single-use. An open retry must keep its own
        // binding and must never claim a newer history or parked tool.
        if (recovery?.retryOpen && request.retryBinding && request.retryBinding.key !== key) throw diagnosticError("authorization_revoked")
        const live = continuation?.state
        if (key && live && !live.checkpoint) checkpoints.spendTool(claimKey,fingerprint,diagnostics)
        // Plan before relinquishing a viable live tool. The exact tail may
        // be too large or there may be no earlier history to summarize.
        let projection = live?.pressure && await planToolPressure(request, selected.context, live.pressure, diagnostics, addedTools)
        let pressurePlan = live?.checkpoint && projection?.plan
        let binding, pressureClaim, timedOutBranch
        if (recovery?.retryOpen) binding = request.retryBinding?.binding
        else if (live && !pressurePlan) {
          // After publishing a shadow, the live host and its replacement
          // must compete for the same claim before either can continue.
          if (live.checkpoint && !checkpoints.takeTool(claimKey, fingerprint, diagnostics, live.runId)) {
            recovery.resumed = true
            throw diagnosticError("session_closed")
          }
        } else if (key && !recovery.groupSwitchToken) {
          // Prefer a verified closed history after cancellation. Otherwise
          // look only immediately before the trailing user messages.
          const suffixStart = userSuffixStart(transcript)
          const batch = transcript.length-suffixStart > 1 && ["assistant","tool"].includes(transcript[suffixStart-1]?.role)
          let checkpoint = fingerprint ? checkpoints.takeTool(claimKey, fingerprint, diagnostics) :
            checkpoints.take(key, () => transcript.at(-1).role === "user" && transcriptKey(transcript.slice(0,batch ? suffixStart : -1)), diagnostics)
          if (live && checkpoint?.runId !== live.runId) {
            recovery.resumed = true
            throw diagnosticError("session_closed")
          }
          if (checkpoint?.recoveryOnly) {
            timedOutBranch = true
            request.branchRef = checkpoint.branchRef
            diagnostics?.mark({tool_recovery_restored:true})
            checkpoint = undefined
          }
          if (!checkpoint && followup && !timedOutBranch) {
            checkpoint = checkpoints.takeFollowup(claimKey, followup, diagnostics)
            diagnostics?.mark({followup_checkpoint_hit:!!checkpoint})
            // Older Pi clients send tool images as separate user messages.
            // Keep every user row intact, including actual instructions.
            // Match the parked call and branch, never the attachment caption.
            if (!checkpoint && guestTask) {
              checkpoint = parked.guestFollowup(transcript[resultIndex].tool_call_id, followup, guestTask)
            }
          }
          if (checkpoint?.runId && (fingerprint || followup)) {
            const suffix = resultSuffix(checkpoint,transcript,resultIndex)
            if (!suffix) throw diagnosticError("session_closed")
            // close is idempotent, including a run already expired on the host.
            // Do not fork a live writer or retry an uncertain reply.
            recovery.resumed = true
            signal?.throwIfAborted()
            if (followup) {
              if (checkpoint.liveFollowup) {
                checkpoints.spendTool(claimKey, followup, diagnostics, {followup:true})
                claimedRun = checkpoint.runId
                diagnostics?.mark({followup_live_hit:true,tool_result_pending:true})
              }
              parked.releaseCheckpoint(transcript[resultIndex].tool_call_id, followup, checkpoint.runId)
              diagnostics?.mark({followup_messages:transcript.length-resultIndex-1})
            }
            if (!live && fingerprint && !checkpoint.pending.length && checkpoint.pressure) {
              projection = await planToolPressure(request, selected.context, checkpoint.pressure, diagnostics, addedTools)
              pressurePlan = projection?.plan
            }
            const result = await untilCancelled(() => connection.closeCheckpoint
              ? connection.closeCheckpoint(checkpoint, route.agentKind, route.model)
              : connection.invoke(REMOTE_AGENT_CHANNEL, [{op:"close",runId:checkpoint.runId,mode:"close",reason:"navigation"}]), signal)
            if (!confirmedClose(result)) throw diagnosticError("session_closed")
            signal?.throwIfAborted()
            // The in-memory binding has no rollback checkpoint. A failed
            // resume cannot authorize a fresh send or a second allocation.
            recovery.resumed = !!checkpoint.liveFollowup
            if (pressurePlan) {
              // Only the foreground send may consume this reservation.
              continuation.state = undefined
              pressureClaim = checkpoint.claim
              recovery.segmented = true
              diagnostics?.mark({tool_pressure_tokens:checkpoint.pressure.tokens})
            } else binding = {...checkpoint, suffix:renderHistory(suffix), suffixRows:suffix, followup:!!followup}
          } else if (checkpoint && !fingerprint) binding = checkpoint
          if (!binding && !pressurePlan && !timedOutBranch) binding = sessions.take(key, transcript)
          if (binding && batch && !binding.suffixRows) {
            const suffixRows = transcript.slice(suffixStart)
            binding = {...binding,suffixRows,suffix:renderHistory(suffixRows),followup:true}
            diagnostics?.mark({followup_messages:suffixRows.length})
          }
        }
        if (key && followup && !binding) {
          const retire = parked.replacement(transcript[resultIndex].tool_call_id, followup)
          if (retire) request.retireSuperseded = tool => {
            if (!signal?.aborted && (!tool || retained) && retire()) diagnostics?.mark({superseded_run_released:true})
          }
        }
        if (live?.branchRef) request.branchRef = live.branchRef
        if (binding?.branchRef) request.branchRef = binding.branchRef
        delete request.retryBinding
        let history = binding ? {task:binding.task, executorDeviceId:binding.executorDeviceId, resume:binding.nativeId, claim:binding.claim, checkpoint:!!binding.fromCheckpoint,
          liveFollowup:binding.liveFollowup, cancelled:binding.cancelled, compactedTool:binding.compactedTool,
          expectedWindow:binding.context?.window ?? selected.context} : {}
        if (binding?.followup || binding?.compactedTool) {
          const { countTokens } = await import("gpt-tokenizer/encoding/o200k_base")
          history.followupTokens = countTokens(binding.suffix ?? transcript.at(-1).text,{disallowedSpecial:new Set()}) +
            imageAllowance(binding.suffixRows ?? transcript.slice(-1))
        }
        if (route.agentKind === "pi") {
          request.rebuildLimit = selected.context
          request.remoteContext = remoteContext(continuation?.state?.context ?? binding?.context)
        }
        const openGate = route.agentKind !== "pi" ? undefined : (open, run) =>
          opens.run(run?.peer || row.hostDeviceId || row.shareId, {
            maxRuns:run?.caps?.maxRuns ?? caps.maxRuns, signal:run?.signal ?? signal, diagnostics
          }, open)
        const run = (prompt, attempt = recovery, observer = diagnostics) => {
          // Never carry a previous startup attempt's close receipt into
          // the next foreground run. Only the reservation is shared.
          if (pressureClaim) history = {claim:pressureClaim}
          if (attempt?.canRetryStart) request.startPeer = keyOf(row)
          // A native restore already has the prefix. On fallback rebuild
          // the entire branch, using only this request's attachment bytes.
          const rows = request.imageTokens ? (history.resume ? binding.suffixRows || transcript.slice(-1) : transcript) : undefined
          if (continuation && request.tools?.length) {
            const prior = continuation.state
            request.handoff = {epoch:request.remoteContext.epoch, history,
              pressure:prior ? projection?.pressure : undefined,
              incrementTokens:prior ? projection?.added : undefined,
              restoredResultTokens:history.resume && fingerprint ? projection?.added : undefined,
              fresh:!prior && !history.resume, base:prior?.baseTokens ?? binding?.context?.baseTokens,
              imageTokens:imageAllowance(prior ? transcript.slice(-1) : rows),
              increment:prior ? continuation.result : prompt}
          }
          const taskId = attempt?.sessionId === recovery?.sessionId ? guestTask : undefined
          return askCindyShare(connection, { providerId: row.providerId, model: route.model, taskId,
            agentKind: route.agentKind, engineTools:selected.toolCall===true, contextWindowBudget: selected.contextWindowBudget,
            prompt, imageRows:rows, instructions: request.instructions, tools: request.tools, ...thinking,
            signal, diagnostics:observer, recovery: attempt, caps, continuation, history, openGate, applicationId: "magpie-cindy-remote" })
        }
        const reauthorize = async () => {
          diagnostics?.stage("authorization")
          const live = await session(signal, diagnostics)
          signal?.throwIfAborted()
          const peer = live.shares.find(item => matches(item) && keyOf(item) === keyOf(row))
          if (!peer) revoked()
          return {live,peer}
        }
        const refreshSegment = async () => {
          const {live,peer} = await reauthorize()
          diagnostics?.stage("model_lookup")
          const latest = await discover(live,peer,signal,diagnostics,true)
          const model = latest.rows.find(matchesRoute)
          if (!model || model.context !== selected.context || model.contextWindowBudget !== selected.contextWindowBudget ||
              JSON.stringify(thinkingForModel(model,request.thinkingEnabled === false ? "none" : request.effort)) !== JSON.stringify(thinking)) {
            throw diagnosticError("model_unavailable")
          }
          caps = latest.caps
          diagnostics?.stage("share_connect")
          diagnostics?.mark({open_retry_peer_ready:false})
          await untilCancelled(() => connection.reconnect(),signal)
          diagnostics?.mark({open_retry_peer_ready:true})
        }
        const runSegment = (prompt,task,observer) =>
          recovery.segment(task,attempt=>run(prompt,attempt,observer),refreshSegment)
        const foreground = () => request.branchPlan ? runSegment(request.prompt,recovery.sessionId) : run(request.prompt)
        const progressFor = plan => {
          const scope = request.summarySession ?? request.sessionKey
          if (!scope) return
          const identity = [scope,keyOf(row),route.legacyId,route.model,selected.context,
            selected.contextWindowBudget,thinking,request.instructions,request.tools,request.piSummary]
          const lookup = (layout,rows) => {
            const digest = transcriptKey([...identity,layout.length,rows])
            const progress = checkpoints.segments(digest,maxSegments-Number(!!request.piSummary),diagnostics)
            return {...progress,scope:digest,layout}
          }
          let progress = lookup(plan,request.piSummary ? request.prompt : transcript)
          if (!request.piSummary && !progress.completed && transcript.at(-1).role==="user") {
            // Only append-only notifications can bridge two requests. Check
            // the exact former input including its goal, calls and results.
            // Never bypass an unresolved first send by using a new suffix.
            progress.guard(1)
            const first = userSuffixStart(transcript)
            const ends = new Set()
            for (let n=transcript.length-1; n>first && ends.size<maxSegments; n--) ends.add(n)
            if (plan.withToolTip) ends.add(first)
            for (const n of ends) {
              const layout = n===first ? plan.withToolTip() : plan
              if (!layout) continue
              const prior = lookup(layout,transcript.slice(0,n))
              if (!prior.completed) { prior.guard(1); continue }
              progress = prior
              diagnostics?.mark({summary_appended:transcript.length-n})
              break
            }
          }
          plan = progress.layout
          plan.restore(progress.splits)
          if (progress.completed > plan.length-Number(!!request.piSummary)) throw diagnosticError("protocol_invalid")
          diagnostics?.mark({summary_splits:plan.splits.length})
          return progress
        }
        const rebuild = async () => {
          if (recovery?.quotaSwitch || timedOutBranch || (binding?.cancelled && request.branchRef)) {
            const ready = request.preparedBranch || await restoreBranch(request,checkpoints,selected.context)
            if (ready) {
              request.prompt = ready.prompt
              request.rebuildTokens = ready.tokens
              request.preparedBranch = ready
              diagnostics?.mark({segments_reused:request.branchRef?.count,branch_compacted:true,
                branch_input_tokens:ready.tokens,prompt_bytes:Buffer.byteLength(ready.prompt)})
              return
            }
          }
          if (pressurePlan) await reauthorize()
          else request.rebuildTokens = await checkRebuild(selected, request, continuation, diagnostics)
          if (!request.branchPlan) return
          const summarize = (prompt, instructions, task, observer) => recovery.segment(task,attempt =>
            askCindyShare(connection, {
              providerId:row.providerId, model:route.model, agentKind:"pi", contextWindowBudget:selected.contextWindowBudget,
              prompt, instructions, tools:[], signal, diagnostics:observer, caps, openGate, applicationId:"magpie-cindy-remote",
              recovery:attempt,
            }),refreshSegment)
          const progress = progressFor(request.branchPlan)
          const plan = progress?.layout ?? request.branchPlan
          const result = await compactBranch(plan,summarize,reauthorize,recovery,signal,diagnostics,progress)
          // The ready prompt lives only for this HTTP request. Persist a
          // reference to the sealed checkpoint, never a second copy of text.
          request.preparedBranch = result
          request.branchRef = plan.cut && progress ? {scope:progress.scope,count:plan.length,cut:plan.cut,goal:plan.goal,
            prefix:transcriptKey([quotaScope,transcript.slice(0,plan.cut)])} : undefined
          request.prompt = result.prompt
          request.rebuildTokens = result.tokens
        }
        request.rebuildTokens = undefined
        request.summaryPlan = undefined
        request.branchPlan = pressurePlan
        request.saveSession = undefined
        if (binding) {
          try {
            yield* run(binding.suffix ?? transcript.at(-1).text)
          } catch (error) {
            // A delayed first poll is recoverable only after both the
            // original parked run and its unsent replacement have closed.
            if (history.claim && history.closed && history.waitingStart && !recovery.sendDispatched &&
                diagnostics?.deadline?.expired?.deadline_kind === "waiting_start") history.claim.release()
            // No second paid operation, even if the send receipt was lost.
            if (signal?.aborted || recovery.sendDispatched || recovery.resumed || recovery.retryOpen || recovery.admitting || recovery.openBlocked || error.status === 422) throw error
            if (recovery.startTimedOut || recovery.startRejected) {
              if (recovery.startClosed) request.retryBinding = { key, binding }
              throw error
            }
            if (recovery.openFailure) {
              if (history.checkpoint && !history.closed) recovery.resumed = true
              request.retryBinding = { key, binding }
              throw error
            }
            if (history.checkpoint) {
              const failure = classifyFailure(error,false)
              if (!history.closed || failure.upstream_status || failure.source_code ||
                  failure.reason !== "session_missing") {
                // A transport retry would lose the claimed binding, then send
                // a fresh history without ever verifying the restored peer.
                recovery.resumed = true
                throw error
              }
            }
            // The verified restore failed. A fresh rebuild must spend
            // the same reservation before it can dispatch.
            diagnostics?.mark({history_fallback:true})
            // A fallback has already tried a different native binding.
            recovery.canRetryStart = false
            history = history.claim ? {claim:history.claim} : {}
            request.remoteContext = remoteContext()
            delete recovery.nextGroupSwitchToken
            await rebuild()
            yield* foreground()
          }
        } else {
          // Byte length bounds the token count for short standalone inputs.
          // The native and parked paths above do not resend the transcript.
          if (!continuation?.state && (request.imageTokens || (transcript?.length ?? request.messageCount) > 1 ||
              Buffer.byteLength(request.prompt) + Buffer.byteLength(request.instructions || "") +
              (request.tools?.length ? Buffer.byteLength(JSON.stringify(request.tools)) : 0) >= rebuildThreshold(selected.context))) await rebuild()
          if (request.summaryPlan) {
            yield* runSummaryParts(request.summaryPlan, request, runSegment, reauthorize, recovery, signal, diagnostics,
              progressFor(request.summaryPlan))
          } else if (pressureClaim) {
            try { yield* foreground() }
            catch (error) {
              // Reuse completed summaries across hosts only if the last
              // foreground startup closed and never reached send.
              if (history.closed && history.waitingStart &&
                  diagnostics?.deadline?.expired?.deadline_kind === "waiting_start") pressureClaim.release()
              throw error
            }
          } else yield* foreground()
        }
        if (key && history.completed && !signal?.aborted) {
          request.saveSession = text => {
            const native = {...history.completed, branchRef:request.branchRef, context:{...remoteContext(request.remoteContext),
              baseTokens:request.remoteContext.tokens}}
            const stored = !!text && native.context.epoch > 0 && checkpoints.save(key,
              transcriptKey([...transcript,{role:"assistant",text}]), native, diagnostics)
            if (native.context.epoch) diagnostics?.mark({checkpoint_saved:stored})
            const cached = stored || sessions.save(key, transcript, text, native)
            diagnostics?.mark({history_cached:cached})
            if (cached) request.rebuildTokens = undefined
          }
        }
      } catch (error) {
        if (!signal?.aborted) { cache.invalidate(keyOf(row)); revision++ }
        throw error
      } finally {
        if (!retained) {
          if (claimedRun) await connection.abandon?.(claimedRun)
          connection.close()
        }
      }
    },
    close: () => { checkpointGeneration++; opens.close(); parked.clear(); sessions.clear(); checkpoints.close(); cache.clear(); const drain = closeSharedConnections(account); bridge.close(); return drain },
  }
}

function releaseParked(connection, runId) {
  return async () => {
    try { await connection.invoke(REMOTE_AGENT_CHANNEL, [{ op: "close", runId, mode: "close", reason: "navigation" }]) }
    finally { connection.close() }
  }
}
