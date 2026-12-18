import test from "node:test"
import assert from "node:assert/strict"
import { selectContext } from "../src/context.js"
import { modelCatalog } from "../src/catalog.js"

const base = "cindy-remote/yan/pi/gpt-6.3-astra"
function fixture() {
  const { models } = modelCatalog({data: [272000, 872000, 436000].map(context_window => ({
    id: context_window === 272000 ? base : base + "-ctx-" + context_window, context_window,
    reasoning: true, supported_reasoning_levels: ["high", "xhigh"], owned_by: "cindy-remote"
  }))}, "http://127.0.0.1:3426/v1")
  const notes = []
  const ctx = { model: models[0], hasUI: true, isIdle: () => true, ui: {notify: text => notes.push(text)} }
  let level = "xhigh"
  const pi = {
    getThinkingLevel: () => level,
    setThinkingLevel: value => { level = value },
    async setModel(model) { ctx.model = model; level = "high"; return true }
  }
  return {ctx, models, notes, pi, run: args => selectContext(pi, ctx, models, args)}
}

test("interactive picker uses only matching routes in ascending order and preserves effort", async () => {
  const f = fixture()
  f.models.push({...f.models[1], id:"cindy-remote/elsewhere/pi/gpt-6.3-astra-ctx-872000"})
  f.ctx.ui.select = async (_, labels) => {
    assert.deepEqual(labels.map(label=>label.split(" ")[0]), ["272K","436K","872K"])
    assert.match(labels[1], /远端确认/)
    return labels[1]
  }
  await f.run("")
  assert.equal(f.ctx.model.id, base + "-ctx-436000")
  assert.equal(f.pi.getThinkingLevel(),"xhigh")
  assert.match(f.notes.at(-1), /费用可能增加/)
  await f.run("872K")
  assert.equal(f.ctx.model.id, base + "-ctx-872000")
  await f.run("default")
  assert.equal(f.ctx.model.id,base)
  assert.equal(f.pi.getThinkingLevel(),"xhigh")
})

test("unsupported tiers, stale rows, unsupported effort and cancellation never switch model", async () => {
  const f = fixture()
  f.models[1].contextWindow = 272000
  f.models[2].thinkingLevelMap.xhigh = null
  f.ctx.ui.select = async () => undefined
  for (const arg of ["1m", "872k", "436k", ""]) {
    await f.run(arg)
    assert.equal(f.ctx.model.id,base)
  }
})
