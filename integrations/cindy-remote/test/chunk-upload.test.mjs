import test from "node:test"
import assert from "node:assert/strict"
import {chunkSize,uploadChunks} from "../src/chunk-upload.js"

test("chunk sizes respect the peer and the 128-part boundary",()=>{
  assert.equal(chunkSize(400_000,32*1024),32*1024)
  assert.equal(chunkSize(400_000),80*1024)
  assert.equal(chunkSize(64*1024*1024),512*1024)
  assert.equal(chunkSize(1000),64*1024)
})

test("leases share four slots and cancelling a queued upload never dispatches it",async()=>{
  const client={},running=[],seen=[]
  let active=0,peak=0
  const submit=(name,signal)=>uploadChunks({client,peer:"same"},9,index=>new Promise(resolve=>{
    peak=Math.max(peak,++active)
    seen.push([name,index])
    running.push(()=>{active--;resolve({})})
  }),signal)
  const a=submit("a"), b=submit("b")
  const ctl=new AbortController()
  const waiting=submit("cancel",ctl.signal), sibling=submit("sibling")
  assert.equal(active,4)
  ctl.abort()
  await assert.rejects(waiting,{name:"AbortError"})
  await uploadChunks({client,peer:"other"},1,async()=>({}))
  for(let i=0;i<27;i++) {
    running.pop()()
    await new Promise(resolve=>setImmediate(resolve))
  }
  await Promise.all([a,b,sibling])
  assert.equal(peak,4)
  assert.equal(active,0)
  for(const k of ["a","b","sibling"])assert.deepEqual(seen.filter(([name])=>name===k).map(([,i])=>i),[0,1,2,3,4,5,6,7,8])
  assert.ok(!seen.some(([n])=>n==="cancel"))
})

for(const cancel of [true,false])test("drain in-flight chunks and stop on "+(cancel?"abort":"first failure"),async()=>{
  const ctl=new AbortController(),started=[]
  let release,settled=false
  const job=uploadChunks({},10,async i=>{
    started.push(i)
    if(i===0)return new Promise(resolve=>{release=resolve})
    if(cancel)ctl.abort()
    else throw Error("chunk rejected")
  },ctl.signal).finally(()=>{settled=true})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(settled,false)
  release({})
  await assert.rejects(job,cancel?{name:"AbortError"}:/chunk rejected/)
  assert.deepEqual(started,[0,1])
})

test("a slow acknowledgment shrinks the window before more data is staged",async()=>{
  let clock=0
  const pending=[]
  const job=uploadChunks({},4,()=>new Promise(resolve=>pending.push(resolve)),undefined,undefined,()=>clock)
  clock=10_001
  assert.equal(pending.length,2)
  pending.shift()({})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(pending.length,1)
  for(let i=0;i<3;i++) {
    pending.shift()({})
    await new Promise(resolve=>setImmediate(resolve))
  }
  await job
})

test("a missing or negative receipt cannot publish a payload reference",async()=>{
  for (const ack of [null,undefined,false,{accepted:false},{ok:false}]) {
    await assert.rejects(uploadChunks({},1,async()=>ack))
  }
})
