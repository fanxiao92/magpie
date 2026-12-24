import test from "node:test"
import assert from "node:assert/strict"
import {askCindyShare} from "../src/core/cindy-agent.js"
import {createDiagnostics} from "../src/diagnostics.js"
import {streamHealth} from "../scripts/stream-health.mjs"

function setup(unavailable=false) {
  let clock=0, tick, cleared=0
  const deferred=[]
  const runtime={
    cpu(){if(unavailable) throw Error("private");return {user:clock*300,system:clock*200}},
    rss(){return (clock>5000?250:150)*1024*1024},
    every(fn){tick=fn;return {unref(){deferred.push(true)}}},
    clear(){cleared++},
  }
  const diag=createDiagnostics({write(){},runtime,now:()=>clock})
  return {diag,advance(ms,run=false){clock+=ms;if(run)tick()},cleared:()=>cleared,unreferenced:()=>deferred.length}
}

test("attribute a stalled poll even when its promise wins the race against the timer",()=>{
  const f=setup()
  f.advance(1000,true)
  f.diag.beginPoll()
  f.advance(17000)
  f.diag.operation("poll",17000,60000,true)
  f.advance(100,true)
  f.diag.beginPoll()
  f.advance(30)
  f.diag.operation("poll",30,60000,true)
  const row=f.diag.complete()
  // The timer actually ran 100 ms after the longest poll settled.
  assert.equal(row.loop_lag_ms,16100)
  assert.equal(row.poll_max_lag_ms,16000)
  assert.equal(row.poll_max_cpu_ms,8500)
  assert.equal(row.host_cpu_ms,9065)
  assert.equal(row.host_rss_peak_mib,250)
  assert.equal(row.slow_polls,1)
  assert.equal(row.rpc_totals.poll.count,2)
  assert.equal(f.unreferenced(),1)
  assert.equal(f.cleared(),1)
  assert.equal(f.diag.cancel(),row)
  assert.equal(f.cleared(),1)
})

test("a slow remote poll with a responsive loop is distinct from earlier local delay",()=>{
  const f=setup(true)
  f.advance(5000,true)
  f.diag.beginPoll()
  for(let i=0;i<16;i++)f.advance(1000,true)
  f.diag.operation("poll",16000,60000,true)
  const row=f.diag.complete()
  assert.equal(row.loop_lag_ms,4000)
  assert.equal(row.poll_max_lag_ms,0)
  assert.equal(row.host_cpu_ms,undefined)
  assert.equal(row.poll_max_cpu_ms,undefined)
  assert.doesNotMatch(JSON.stringify(row),/private/)
})

test("failure and cancellation stop sampling without requiring a poll",()=>{
  for(const finish of ["fail","cancel"]) {
    const f=setup()
    f.advance(24741)
    const row=f.diag[finish]()
    assert.equal(row.loop_lag_ms,23741)
    assert.equal(f.cleared(),1)
  }
})

test("health separates local timer delay from slow polls and counts each terminal once",async()=>{
  const event=(n,extras)=>JSON.stringify({schema:1,diagnostic_id:"cr_00000000-0000-4000-8000-"+String(n).padStart(12,"0"),
    started_at_ms:11,event:"complete",loop_lag_ms:0,host_cpu_ms:63,host_rss_peak_mib:128,...extras})
  const auth=event(1,{event:"failure",stage:"authorization",reason:"timeout",deadline_lag_ms:23741,loop_lag_ms:23742})
  const rows=[auth,auth,event(2,{loop_lag_ms:3000,poll_max_lag_ms:2400,slow_polls:2,rpc_totals:{poll:{max_ms:46300}}}),
    event(3,{slow_polls:1,poll_max_lag_ms:3,superseded_run_released:true}),
    event(4,{event:"retry",loop_lag_ms:50000}),event(5,{started_at_ms:20}),
    event(6,{loop_lag_ms:"private",host_rss_peak_mib:"private"})]
  const out=await streamHealth([],rows,10,20)
  assert.deepEqual(out.runtime,{requests:3,loop_delayed:2,slow_poll_requests:2,slow_poll_with_lag:1,
    delayed_deadlines:1,authorization_timeouts:1,superseded_runs:1,max_loop_lag_ms:23742,max_poll_ms:46300,
    max_cpu_ms:63,peak_rss_mib:128})
  assert.doesNotMatch(JSON.stringify(out),/private|cr_/)
})

test("the real RPC wrapper closes the sampler on a failed poll",async()=>{
  const f=setup()
  let polls=0
  const connection={async invoke(_, [op]){
    if (op.op!=="poll") return {}
    polls++
    f.advance(16500)
    throw new Error("lost poll")
  }}
  const run=async()=>{
    for await (const event of askCindyShare(connection,{model:"test",providerId:"p",prompt:"test",diagnostics:f.diag,
      caps:{agents:[{kind:"pi",available:true}],localApplication:true,virtualWorkspace:true}})) assert.fail(event.type)
  }
  await assert.rejects(run,/lost poll/)
  const row=f.diag.fail()
  assert.equal(polls,1)
  assert.equal(row.slow_polls,1)
  assert.equal(row.poll_max_lag_ms,15500)
  assert.equal(row.rpc_totals.poll.failures,1)
  assert.equal(f.cleared(),1)
})

test("summarize host transitions, startup recovery and claims without copying identifiers",async()=>{
  const host=(action,fields={})=>"log "+JSON.stringify({schema:1,event:"plugin_host",at_ms:15,action,...fields})
  const event=(n,fields)=>JSON.stringify({schema:1,started_at_ms:10,diagnostic_id:"cr_00000000-0000-4000-8000-"+String(n).padStart(12,"0"),
    event:"complete",model_send_attempts:0,...fields})
  const dup=event(3,{event:"failure",checkpoint_duplicate:true})
  const out=await streamHealth([],[
    host("replaced",{elapsed_ms:70,system_cpu_pct:93,runnable:32,slow_schedules:5}),
    host("retained"),host("read_deferred"),host("read_recovered",{elapsed_ms:2300}),
    host("started",{system_cpu_pct:105}),host("private-token"),host("failed",{at_ms:20}),
    event(1,{event:"retry",checkpoint_claimed:true,start_timed_out:true,start_retry_scheduled:true}),
    event(1,{checkpoint_claimed:true,start_timed_out:true,start_retry_scheduled:true,start_retry_started:true,
      start_cleanup_ok:true,checkpoint_dispatched:true,checkpoint_consumed:true}),
    event(2,{event:"failure",deadline_kind:"waiting_start",checkpoint_claimed:true,checkpoint_released:true}),
    dup,dup,event(4,{event:"failure",checkpoint_claimed:true,checkpoint_dispatched:true}),
    event(5,{event:"failure",start_timed_out:true,start_cleanup_ok:false}),
    event(6,{started_at_ms:20,checkpoint_claimed:true}),event(7,{event:"retry",start_retry_scheduled:true}),
  ],10,20)
  assert.deepEqual(out.plugin_host,{started:1,replaced:1,retained:1,failed:0,read_deferred:1,read_recovered:1,
    read_expired:0,read_changed:0,max_launch_ms:70,max_read_ms:2300,max_system_cpu_pct:93,max_runnable:32,slow_schedules:5})
  assert.deepEqual(out.checkpoints,{claimed:3,dispatched:2,consumed:1,released:1,duplicates:1,uncertain:1})
  assert.deepEqual(out.startup,{timeouts:3,scheduled:2,started:1,recovered:1,unconfirmed:1,cleanup_unconfirmed:1})
  assert.doesNotMatch(JSON.stringify(out),/private|cr_/)
})
