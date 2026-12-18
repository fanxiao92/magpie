import test from "node:test"
import assert from "node:assert/strict"
import { installQuietOverflow } from "../src/quiet-overflow.js"

function fixture(enabled=true) {
  const events={}, notices=[]
  class Component { updateContent(m) { return m.stopReason } }
  class Mode { maybeSuggestBugReport(){ return true } }
  const original=Component.prototype.updateContent
  installQuietOverflow({on:(key,fn)=>events[key]=fn,getSettings:()=>({compaction:{enabled}})},Component,Mode)
  const ctx={mode:"tui",model:{provider:"magpie",id:"cindy-remote/yan/pi/gpt-6.3-astra"},ui:{notify:m=>notices.push(m)}}
  const message=Object.freeze({provider:"magpie",model:ctx.model.id,role:"assistant",stopReason:"error",content:[],
    errorMessage:'400: {"message":"Cindy Remote: Context window exceeded","code":"context_length_exceeded"}'})
  return {events,notices,ctx,message,component:new Component(),mode:new Mode(),original}
}

for (const outcome of ["session_compact","session_compact_failed","skipped"]) test("overflow view: "+outcome,()=>{
  const {events,notices,ctx,message,component,mode,original}=fixture()
  events.message_end({message},ctx)
  assert.equal(component.updateContent(message),"stop")
  assert.equal(component.updateContent({...message}),"error")
  assert.equal(mode.maybeSuggestBugReport(message),undefined)
  assert.equal(message.stopReason,"error")
  if(outcome!=="skipped") events[outcome]({reason:"overflow"})
  events.agent_settled({},ctx)
  assert.equal(notices.length,outcome==="skipped"?1:0)
  events.session_shutdown()
  assert.equal(component.updateContent,original)
})

test("unrelated failures, partial output, disabled compaction and non-interactive modes remain visible",()=>{
  for (const patch of [{errorMessage:"400: invalid request"},{provider:"other"},{content:[{type:"text",text:"partial"}]}, {errorMessage:"409: failure"}, {model:"other"}]) {
    const {events,ctx,message,component}=fixture()
    const m={...message,...patch}
    events.message_end({message:m},ctx)
    assert.equal(component.updateContent(m),"error")
  }
  for (const enabled of [true,false]){
    const {events,ctx,message,component}=fixture(enabled)
    events.message_end({message},{...ctx,mode:enabled?"rpc":"tui"})
    assert.equal(component.updateContent(message),"error")
  }
})
