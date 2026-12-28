const {test}=require('node:test'),assert=require('node:assert/strict'),{draw,uniqueCount,cloneAll}=require('../assets/question-bank.js');
const bank=['A',' B ','b','C','D'].map(text=>({text,choices:['1','2','3','4'],correct:2}));
test('draw exact number without replacement and same normalized question never repeats',()=>{
 assert.equal(uniqueCount(bank),4);const original=JSON.stringify(bank),out=draw(bank,3,()=>.999);
 assert.equal(out.length,3);assert.equal(new Set(out.map(q=>q.text.trim().toLowerCase())).size,3);assert.ok(out.every(q=>q.correct===2));
 out[0].choices[0]='changed';assert.equal(JSON.stringify(bank),original);
});
test('all mode clones complete bank without altering order; invalid counts rejected',()=>{
 assert.deepEqual(cloneAll(bank),bank);for(const n of [0,-1,1.2,5,NaN,Infinity])assert.throws(()=>draw(bank,n));
 assert.throws(()=>draw(bank,2,()=>1));
});
