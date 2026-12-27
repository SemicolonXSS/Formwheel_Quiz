import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {ref,set,get,update,serverTimestamp,runTransaction} from 'firebase/database';
import fs from 'node:fs';
const env=await initializeTestEnvironment({projectId:'demo-chatquiz',database:{rules:fs.readFileSync(process.env.FORMWHEEL_RULES||'database.rules.json','utf8'),host:'127.0.0.1',port:19120}});
const a=env.authenticatedContext('host').database(),b=env.authenticatedContext('guest').database(),c=env.authenticatedContext('intruder').database(),u=env.unauthenticatedContext().database();
const p='formwheelV2/quizV2',room=p+'/rooms/1234';
const roomData={hostUid:'host',meta:{questions:[{text:'2+2?',choices:['2','4','6','8'],correct:1}],timeLimit:20},state:{phase:'lobby',qIndex:-1,questionStartedAt:0},createdAt:serverTimestamp()};
try{
await assertFails(set(ref(u,room),roomData));await assertSucceeds(set(ref(a,room),roomData));await assertFails(set(ref(c,room),{...roomData,hostUid:'intruder'}));await assertFails(get(ref(u,room)));await assertFails(get(ref(b,p+'/rooms')));await assertSucceeds(get(ref(b,room)));
await assertSucceeds(set(ref(b,room+'/players/guest'),{name:'G'}));await assertFails(set(ref(c,room+'/players/guest'),{name:'C'}));await assertFails(set(ref(b,room+'/state'),{phase:'question',qIndex:0,questionStartedAt:serverTimestamp()}));
await assertSucceeds(set(ref(a,room+'/state'),{phase:'question',qIndex:0,questionStartedAt:serverTimestamp()}));
const state=(await get(ref(b,room+'/state'))).val();const ans=room+'/players/guest/answers/0';await assertFails(set(ref(c,ans),{choice:1,startedAt:state.questionStartedAt,answeredAt:serverTimestamp()}));await assertFails(set(ref(b,ans),{choice:0,startedAt:0,answeredAt:serverTimestamp()}));await assertSucceeds(set(ref(b,ans),{choice:1,startedAt:state.questionStartedAt,answeredAt:serverTimestamp()}));
await assertFails(set(ref(b,ans),{choice:1,startedAt:state.questionStartedAt,answeredAt:serverTimestamp()}));await assertFails(set(ref(b,ans),null));await assertFails(set(ref(b,room+'/players/guest'),{name:'X'}));await assertFails(set(ref(c,room+'/players/intruder'),{name:'C'}));
await assertSucceeds(set(ref(a,room+'/state'),{phase:'reveal',qIndex:0,questionStartedAt:0}));await assertSucceeds(set(ref(a,room+'/state'),{phase:'final',qIndex:0,questionStartedAt:0}));
await assertSucceeds(set(ref(a,p+'/identity/ECHO/1234'),{pin:'1234',identity:'ECHO',createdAt:serverTimestamp()}));await assertFails(set(ref(c,p+'/identity/ECHO/1234'),{pin:'1234',identity:'ECHO',createdAt:serverTimestamp()}));
const lib={owner:'host',title:'Q',questions:roomData.meta.questions,timeLimit:20,createdAt:serverTimestamp()};await assertSucceeds(set(ref(a,p+'/library/abcdef1234'),lib));await assertSucceeds(get(ref(b,p+'/library')));await assertFails(get(ref(u,p+'/library')));await assertFails(set(ref(b,p+'/library/abcdef1234'),{...lib,owner:'guest'}));
await assertFails(get(ref(a,'data')));await assertFails(set(ref(a,'quizzes/old'),{}));
console.log('PASS quizV2: authenticated room/create/join/host transitions, duplicate/foreign answer deny, private room list deny, immutable quiz library and legacy isolation');
}finally{await env.cleanup()}
