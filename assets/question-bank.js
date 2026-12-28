(function(root){
 'use strict';
 const clone=q=>({text:q.text,choices:q.choices.slice(),correct:q.correct});
 const key=q=>q.text.trim().normalize('NFKC').replace(/\s+/g,' ').toLocaleLowerCase('ko');
 function unique(pool){const seen=new Set();return pool.filter(q=>{const k=key(q);if(!k||seen.has(k))return false;seen.add(k);return true});}
 function draw(pool,count,random=Math.random){
  const source=unique(pool);if(!Number.isInteger(count)||count<1||count>source.length)throw Error('서로 다른 문제 '+source.length+'개 중 1~'+source.length+'개를 선택하세요.');
  const candidates=source.slice();for(let i=0;i<count;i++){const r=random();if(!Number.isFinite(r)||r<0||r>=1)throw Error('무작위 출제에 실패했습니다.');const j=i+Math.floor(r*(candidates.length-i));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
  return candidates.slice(0,count).map(clone);
 }
 const api=Object.freeze({uniqueCount:pool=>unique(pool).length,draw,cloneAll:pool=>pool.map(clone)});
 if(typeof module==='object'&&module.exports)module.exports=api;else root.QuizQuestionBank=api;
})(typeof globalThis!=='undefined'?globalThis:this);
