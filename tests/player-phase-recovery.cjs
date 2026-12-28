const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const src=fs.readFileSync(require('node:path').join(__dirname,'../assets/app.js'),'utf8');
const piece=src.slice(src.indexOf('  var playerPollBusy'),src.indexOf('  function validateQuestions'));
function harness(screen='player-waiting'){
 const S={pin:'1234',playerId:'player',role:'player',screen,_qIndex:0,lastAnswer:null},data={state:null,answer:null};
 let c=vm.createContext({S,console:{warn(){}},storeGet:async key=>key.includes(':ans:')?data.answer:data.state,scoreRecord:()=>({points:100,correct:true}),goto:screen=>S.screen=screen});
 vm.runInContext(piece,c);return {S,data,c};
}
test('missed reveal advances directly to next question',async()=>{let {S,data,c}=harness();data.state={phase:'question',qIndex:1,questionStartedAt:42};await c.pollPlayerState();assert.equal(S.screen,'player-question');assert.equal(S._qIndex,1);assert.equal(S._questionStartedAt,42)});
test('missed last reveal advances directly to final rankings',async()=>{let {S,data,c}=harness();data.state={phase:'final',qIndex:0};await c.pollPlayerState();assert.equal(S.screen,'player-final')});
test('rejoining current question restores immutable existing answer',async()=>{let {S,data,c}=harness('player-lobby');data.state={phase:'question',qIndex:0,questionStartedAt:42};data.answer={choice:1};await c.pollPlayerState();assert.equal(S.screen,'player-waiting');assert.equal(S.lastAnswer.choice,1);assert.equal(S.lastAnswer.points,100)});
test('reveal restores saved grade even after timeout',async()=>{let {S,data,c}=harness();data.state={phase:'reveal',qIndex:0};data.answer={choice:2};await c.pollPlayerState();assert.equal(S.screen,'player-reveal');assert.equal(S.lastAnswer.choice,2)});
test('older room response does not navigate a newer session; retry remains available',async()=>{let {S,data,c}=harness();let resolve;c.storeGet=()=>new Promise(r=>resolve=r);const p=c.pollPlayerState();S.pin='5678';resolve({phase:'final',qIndex:0});await p;assert.equal(S.screen,'player-waiting');c.storeGet=async()=>({phase:'final'});await c.pollPlayerState();assert.equal(S.screen,'player-final')});
