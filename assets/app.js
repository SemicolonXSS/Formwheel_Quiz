(function(){

  var FORMWHEEL_HOME = 'https://semicolonxss.github.io/Formwheel/';

  // ---------- Firebase ----------
  var firebaseConfig = {
    apiKey: "AIzaSyBreTSe1m0-xlbF4aupnU5isRZCihR25IE",
    authDomain: "formwheel.firebaseapp.com",
    databaseURL: "https://formwheel-default-rtdb.firebaseio.com/",
    projectId: "formwheel",
    storageBucket: "formwheel.firebasestorage.app",
    messagingSenderId: "431583088241",
    appId: "1:431583088241:web:74e0e34ea1e3e1170c55d0"
  };
  var db = null;
  var fbReady = false;
  var IDENTITIES = ['ECHO','NOVA','VOID','RIFT'];
  var identityMode = 'number';
  function chosenIdentity(){try{var x=JSON.parse(localStorage.getItem('formwheel.aqs.v1')||'{}').identity;return IDENTITIES.includes(x)?x:''}catch(e){return ''}}
  try{
    firebase.initializeApp(firebaseConfig);
    db = firebase.database();
    fbReady = true;
  }catch(e){
    fbReady = false;
  }

  // ---------- utilities ----------
  function uid(len){
    return Array.from(crypto.getRandomValues(new Uint8Array(len)), b => (b % 36).toString(36)).join('');
  }
  function genPin(){
    return String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000);
  }
  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g, function(c){
      var map = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
      return map[c];
    });
  }
  function medalTag(i){
    var m = ['🥇','🥈','🥉'][i];
    return m ? '<span class="medal">' + m + '</span>' : '';
  }
  function timeAgoLabel(ts){
    if(!ts) return '';
    var diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if(diffSec < 60) return '방금 전';
    var diffMin = Math.floor(diffSec / 60);
    if(diffMin < 60) return diffMin + '분 전';
    var diffHr = Math.floor(diffMin / 60);
    if(diffHr < 24) return diffHr + '시간 전';
    var diffDay = Math.floor(diffHr / 24);
    return diffDay + '일 전';
  }

  // V2 scopes every operation to one room or one immutable quiz.
  var ROOT = 'formwheelV2/quizV2', authPromise = null;
  async function onlineUser(){
    if(!fbReady || !firebase.auth) throw Error('온라인 인증을 사용할 수 없습니다.');
    if(!authPromise)authPromise=new Promise((resolve,reject)=>{
      var auth=firebase.auth(), stop=auth.onAuthStateChanged(async user=>{
        stop();try{resolve(user || (await auth.signInAnonymously()).user);}catch(e){reject(e);}
      },reject);
    }).catch(e=>{authPromise=null;throw e;});
    return authPromise;
  }
  function paths(key){
    var a=key.split(':'),base=ROOT+'/rooms/'+a[1];
    if(a[1]==='identity')return ROOT+'/identity/'+a[2]+'/'+(a[3]||'');
    if(!/^\d{4}$/.test(a[1]))throw Error('invalid room code');
    if(a[2]==='meta'||a[2]==='state')return base+'/'+a[2];
    if(a[2]==='player')return base+'/players/'+(a[3]||'');
    if(a[2]==='ans')return base+'/players/'+a[4]+'/answers/'+a[3];
    throw Error('invalid quiz key');
  }
  async function storeGet(key){
    if(!fbReady)return null;
    await onlineUser();
    var value=(await db.ref(paths(key)).once('value')).val();
    var parts=key.split(':');
    if(value && parts[2]==='player'){
      value.score=Object.entries(value.answers||{}).reduce((total,[index,a])=>total+scoreRecord(a,index).points,0);
    }
    if(value && parts[2]==='ans'){value.points=scoreRecord(value,parts[3]).points;}
    return value;
  }
  function scoreRecord(record,index){
    var q=S.meta?.questions?.[Number(index)];
    if(!q || !Number.isFinite(record?.answeredAt) || !Number.isFinite(record?.startedAt))return {correct:false,points:0};
    return gradeAnswer(q,record.choice,Math.max(0,(record.answeredAt-record.startedAt)/1000),S.meta.timeLimit);
  }
  async function storeSet(key,val){
    await onlineUser();
    await db.ref(paths(key)).set(val);return true;
  }
  async function storeList(prefix){
    await onlineUser();
    var a=prefix.split(':');
    var snap=await db.ref(a[2]==='ans'?ROOT+'/rooms/'+a[1]+'/players':paths(prefix)).once('value');
    var val=snap.val()||{};
    return Object.keys(val).filter(id=>a[2]!=='ans'||val[id]?.answers?.[a[3]]).map(id=>prefix+id);
  }
  async function saveToLibrary(quizId,payload){
    var user=await onlineUser();await db.ref(ROOT+'/library/'+quizId).set({...payload,owner:user.uid});
  }

  // ---------- local draft (temporary save) ----------
  var DRAFT_STORAGE_KEY = 'formwheel_quiz_drafts_v1';
  var draftAutosaveTimer = null;
  var currentDraftId = null;

  function loadLocalDrafts(){
    try{
      var raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return (parsed && typeof parsed === 'object') ? parsed : {};
    }catch(e){
      return {};
    }
  }
  function saveLocalDrafts(drafts){
    try{
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(drafts));
      return true;
    }catch(e){
      return false;
    }
  }
  function upsertLocalDraft(id, data){
    var drafts = loadLocalDrafts();
    drafts[id] = data;
    return saveLocalDrafts(drafts);
  }
  function deleteLocalDraft(id){
    var drafts = loadLocalDrafts();
    delete drafts[id];
    saveLocalDrafts(drafts);
  }
  function listLocalDrafts(){
    var drafts = loadLocalDrafts();
    return Object.keys(drafts).map(function(id){
      var d = drafts[id];
      return {
        id: id,
        title: d.title || '',
        questionCount: (d.questions || []).length,
        timeLimit: d.timeLimit,
        savedAt: d.savedAt || 0
      };
    }).sort(function(a,b){ return b.savedAt - a.savedAt; });
  }

  function scheduleDraftAutosave(){
    var statusEl = document.getElementById('saveStatus');
    if(statusEl){
      statusEl.classList.add('saving');
      statusEl.querySelector('.stext').textContent = '저장 중...';
    }
    if(draftAutosaveTimer) clearTimeout(draftAutosaveTimer);
    draftAutosaveTimer = setTimeout(function(){
      persistCurrentDraft();
    }, 600);
  }
  function persistCurrentDraft(){
    if(!currentDraftId) currentDraftId = uid(10);
    var savedAt = Date.now();
    upsertLocalDraft(currentDraftId, {
      title: S.draftTitle || '',
      timeLimit: draftTimeLimit,
      questions: S.draftQuestions,
      drawMode: draftDrawMode, drawCount: draftDrawCount,
      savedAt: savedAt
    });
    var statusEl = document.getElementById('saveStatus');
    if(statusEl){
      statusEl.classList.remove('saving');
      statusEl.querySelector('.stext').textContent = '임시저장됨 · ' + timeAgoLabel(savedAt);
    }
  }

  // ---------- app state ----------
  var app = document.getElementById('app');
  var pollTimer = null;
  var questionTickTimer = null;
  var draftTimeLimit = 20;
  var draftDrawMode = "all", draftDrawCount = 1;
  var lobbyPlayers = [];
  var hostAnswerCount = 0;

  var S = {
    screen: 'home',
    role: null,
    pin: null,
    playerId: null,
    playerName: '',
    meta: null,
    draftQuestions: null,
    draftTitle: '',
    lastAnswer: null,
    _qIndex: 0,
    _questionStartedAt: 0
  };

  function clearTimers(){
    if(pollTimer){ clearInterval(pollTimer); pollTimer = null; }
    if(questionTickTimer){ clearInterval(questionTickTimer); questionTickTimer = null; }
    if(draftAutosaveTimer){ clearTimeout(draftAutosaveTimer); draftAutosaveTimer = null; }
  }

  function goto(screen){
    clearTimers();
    S.screen = screen;
    render();
  }

  function defaultQuestions(){
    return [
      { text: '다음 중 대한민국의 수도는 어디일까요?', choices: ['부산','서울','인천','대구'], correct: 1 },
      { text: '물의 화학식은 무엇일까요?', choices: ['CO2','O2','H2O','NaCl'], correct: 2 },
      { text: '태양계에서 가장 큰 행성은?', choices: ['지구','목성','화성','토성'], correct: 1 },
      { text: '1년은 총 며칠일까요? (평년 기준)', choices: ['364일','365일','366일','360일'], correct: 1 }
    ];
  }

  function navbarHtml(rightText){
    return '' +
      '<div class="navbar">' +
        '<button class="brand fw-hub-logo" id="brandBtn" aria-label="FormWheel 메인으로 이동">' +
          '<span class="fw-hub-form">Form</span><span class="fw-hub-icon" aria-hidden="true"></span><span class="fw-hub-wheel">Wheel</span>' +
        '</button>' +
        '<span class="nav-meta">' + (rightText || '') + '</span>' +
      '</div>';
  }
  function wireNavbar(){
    var b = document.getElementById('brandBtn');
    if(b) b.onclick = function(){ window.location.href = FORMWHEEL_HOME; };
  }

  // ---------- render router ----------
  function render(){
    if(!fbReady && !['home','host-setup','dry-run'].includes(S.screen)){
      app.innerHTML = navbarHtml('') +
        '<main><div class="stage"><div class="card">' +
          '<h1 class="title">연결에 문제가 있어요</h1>' +
          '<p class="sub">데이터베이스 연결을 초기화하지 못했어요. 인터넷 연결을 확인하고 새로고침 해주세요.</p>' +
        '</div></div></main>';
      wireNavbar();
      return;
    }
    if(S.screen === 'home') return renderHome();
    if(S.screen === 'host-setup') return renderHostSetup();
    if(S.screen === 'dry-run') return renderDryRun();
    if(S.screen === 'host-lobby') return renderHostLobby();
    if(S.screen === 'host-question') return renderHostQuestion();
    if(S.screen === 'host-reveal') return renderHostReveal();
    if(S.screen === 'host-final') return renderHostFinal();
    if(S.screen === 'join') return renderJoin();
    if(S.screen === 'player-lobby') return renderPlayerLobby();
    if(S.screen === 'player-question') return renderPlayerQuestion();
    if(S.screen === 'player-waiting') return renderPlayerWaiting();
    if(S.screen === 'player-reveal') return renderPlayerReveal();
    if(S.screen === 'player-final') return renderPlayerFinal();
  }

  // ---------- HOME ----------
  function renderHome(){
    var drafts = listLocalDrafts();
    var draftsHtml = drafts.length ? drafts.map(function(d){
      var titleLabel = d.title.trim() || '제목 없는 Quiz';
      return '' +
        '<div class="draft-card" data-id="' + d.id + '">' +
          '<div class="dinfo">' +
            '<div class="dtitle">' + escapeHtml(titleLabel) + '</div>' +
            '<div class="dmeta">문제 ' + d.questionCount + '개 · ' + timeAgoLabel(d.savedAt) + ' 저장됨</div>' +
          '</div>' +
          '<div class="dactions">' +
            '<button class="icon-btn resume-draft" data-id="' + d.id + '">이어하기</button>' +
            '<button class="icon-btn danger delete-draft" data-id="' + d.id + '">삭제</button>' +
          '</div>' +
        '</div>';
    }).join('') : '';

    app.innerHTML =
      navbarHtml('') +
      '<main><div class="stage">' +
        '<h1 class="title">Quiz 만들기</h1>' +
        '<p class="sub">각자 폰이나 PC로 접속해서 실시간으로 맞히는 퀴즈예요. 이 게임의 점수는 저장되지 않고, 창을 닫으면 사라져요.</p>' +
        draftsHtml +
        '<div class="home-choice">' +
          '<button type="button" class="home-card" id="pickHost"><span class="home-card-title">퀴즈 만들기</span><span class="home-card-description">문제를 준비하고 참가 코드를 발급해요. 큰 화면(발표용)에 띄워두세요.</span></button>' +
          '<button type="button" class="home-card" id="pickJoin"><span class="home-card-title">참가하기</span><span class="home-card-description">진행자에게 받은 코드를 입력하고 닉네임으로 들어가요.</span></button>' +
        '</div>' +
      '</div></main>';
    wireNavbar();
    document.getElementById('pickHost').onclick = function(){
      currentDraftId = null;
      S.draftQuestions = defaultQuestions();
      S.draftTitle = '';
      draftTimeLimit = 20; draftDrawMode = 'all'; draftDrawCount = 1;
      goto('host-setup');
    };
    document.getElementById('pickJoin').onclick = function(){ goto('join'); };

    document.querySelectorAll('.resume-draft').forEach(function(btn){
      btn.onclick = function(e){
        e.stopPropagation();
        var id = btn.dataset.id;
        var drafts = loadLocalDrafts();
        var d = drafts[id];
        if(!d) return;
        currentDraftId = id;
        S.draftQuestions = (d.questions && d.questions.length) ? d.questions : defaultQuestions();
        S.draftTitle = d.title || '';
        draftTimeLimit = d.timeLimit || 20; draftDrawMode = d.drawMode==='random'?'random':'all'; draftDrawCount = Number.isInteger(d.drawCount)&&d.drawCount>0?d.drawCount:1;
        goto('host-setup');
      };
    });
    document.querySelectorAll('.delete-draft').forEach(function(btn){
      btn.onclick = function(e){
        e.stopPropagation();
        deleteLocalDraft(btn.dataset.id);
        renderHome();
      };
    });
  }

  // ---------- HOST: setup ----------
  function renderHostSetup(){
    var qs = S.draftQuestions;
    var timeSegHtml = [10,15,20,30].map(function(t){
      return '<div class="seg-btn ' + (t===draftTimeLimit?'active':'') + '" data-t="' + t + '">' + t + '초</div>';
    }).join('');

    app.innerHTML =
      navbarHtml('') +
      '<main><div class="stage">' +
        '<h1 class="title">문제 준비하기</h1>' +
        '<p class="sub">문제와 보기 4개, 정답을 정해주세요. 필요하면 문제를 더 추가하거나 지울 수 있어요.</p>' +
        '<div class="save-status" id="saveStatus"><span class="dot"></span><span class="stext">이 브라우저에 자동으로 임시저장돼요</span></div>' +
        '<div class="field"><label class="flabel">Quiz 제목</label><input type="text" id="quizTitleInput" maxlength="30" placeholder="예: 상식 퀴즈" value="' + escapeHtml(S.draftTitle || '') + '" /></div>' +
        '<div class="field"><label class="flabel">문제당 제한 시간</label><div class="seglist" id="timeSeg">' + timeSegHtml + '</div></div>' +
        '<div class="field"><label class="flabel">참가 코드 유형</label><select id="identityMode" class="choice-input" style="width:100%;padding:12px;border-radius:10px"><option value="number">기본 숫자 코드</option>'+IDENTITIES.map(function(id){return '<option value="'+id+'" '+(identityMode===id?'selected':'')+'>'+id+' Identity 공개 방</option>'}).join('')+'</select><p class="sub" style="margin:7px 0 0">Identity 방도 별도의 숫자 코드가 생성되며, 같은 Identity로 여러 방을 만들 수 있어요.</p></div>' +
        '<section class="field" style="padding:12px;border:1px solid #94b7cb;border-radius:12px;margin-bottom:14px"><label class="flabel" for="drawMode">문제은행 출제 방식</label><select id="drawMode" class="choice-input" style="width:100%;padding:12px"><option value="all">전체 문제 · 작성한 순서</option><option value="random">지정 개수 무작위 출제 · 중복 없음</option></select><label class="flabel" for="drawCount" style="margin-top:10px">출제할 문제 수</label><input id="drawCount" type="number" min="1" step="1" style="width:100%;max-width:130px"><p class="sub" id="drawHint" role="status">작성한 문제 전체를 문제은행으로 보관합니다.</p><p class="sub">테스트 플레이와 실제 방 생성에 적용해요. 같은 문제 문구는 한 번만 출제하며 문제은행 원본은 이 기기에 그대로 보존됩니다. 한 게임 최대 100개입니다.</p></section>' +
        '<div id="qlist"></div>' +
        '<button class="btn ghost" id="addQ" style="margin-bottom:12px;">질문 추가</button>' +
        '<button class="btn ghost" id="saveDraftBtn" style="margin-bottom:18px;">지금 임시저장</button>' +
        '<button class="btn ghost" id="dryRunBtn" style="margin-bottom:12px;">테스트 플레이 (DRY RUN)</button>' +
        '<button class="btn" id="createGame">게임 만들고 코드 받기</button>' +
        '<div class="errmsg" id="createErr"></div>' +
      '</div></main>';
    wireNavbar();

    document.getElementById('identityMode').value=identityMode;
    document.getElementById('identityMode').onchange=function(){identityMode=this.value};
    var modeSelect=document.getElementById('drawMode'), countField=document.getElementById('drawCount');
    function updateDrawInfo(){
      var available=QuizQuestionBank.uniqueCount(qs);countField.max=Math.max(1,Math.min(100,available));countField.disabled=draftDrawMode!=='random';
      document.getElementById('drawHint').textContent='문제은행 '+qs.length+'개 · 서로 다른 문제 '+available+'개';
    }
    modeSelect.value=draftDrawMode;countField.value=draftDrawCount;updateDrawInfo();
    modeSelect.onchange=function(){draftDrawMode=this.value;updateDrawInfo();scheduleDraftAutosave();};
    countField.oninput=function(){draftDrawCount=this.valueAsNumber; scheduleDraftAutosave();};
    var qlist = document.getElementById('qlist');
    qlist.innerHTML = qs.map(function(q, qi){
      var choicesHtml = q.choices.map(function(c, ci){
        return '' +
          '<div class="qedit-choice-row">' +
            '<input type="radio" name="correct-' + qi + '" data-qi="' + qi + '" data-ci="' + ci + '" class="correct-radio" ' + (q.correct===ci?'checked':'') + ' />' +
            '<input type="text" class="choice-input" data-qi="' + qi + '" data-ci="' + ci + '" value="' + escapeHtml(c) + '" placeholder="보기 ' + (ci+1) + '" />' +
          '</div>';
      }).join('');
      return '' +
        '<div class="qedit-card" data-qi="' + qi + '">' +
          '<div class="field"><label class="flabel">문제 ' + (qi+1) + '</label>' +
          '<input type="text" class="qtext-input" data-qi="' + qi + '" value="' + escapeHtml(q.text) + '" placeholder="문제를 입력하세요" /></div>' +
          choicesHtml +
          (qs.length > 1 ? '<button class="remove-link" data-qi="' + qi + '">이 문제 삭제</button>' : '') +
        '</div>';
    }).join('');

    document.getElementById('timeSeg').querySelectorAll('.seg-btn').forEach(function(el){
      el.onclick = function(){ draftTimeLimit = parseInt(el.dataset.t, 10); renderHostSetup(); scheduleDraftAutosave(); };
    });
    qlist.querySelectorAll('.qtext-input').forEach(function(el){
      el.oninput = function(){ qs[+el.dataset.qi].text = el.value; updateDrawInfo(); scheduleDraftAutosave(); };
    });
    qlist.querySelectorAll('.choice-input').forEach(function(el){
      el.oninput = function(){ qs[+el.dataset.qi].choices[+el.dataset.ci] = el.value; scheduleDraftAutosave(); };
    });
    qlist.querySelectorAll('.correct-radio').forEach(function(el){
      el.onchange = function(){ qs[+el.dataset.qi].correct = +el.dataset.ci; scheduleDraftAutosave(); };
    });
    qlist.querySelectorAll('.remove-link').forEach(function(el){
      el.onclick = function(){ qs.splice(+el.dataset.qi, 1); renderHostSetup(); scheduleDraftAutosave(); };
    });
    document.getElementById('addQ').onclick = function(){
      qs.push({ text: '', choices: ['','','',''], correct: 0 });
      renderHostSetup();
      scheduleDraftAutosave();
    };
    document.getElementById('quizTitleInput').oninput = function(){
      S.draftTitle = this.value;
      scheduleDraftAutosave();
    };
    document.getElementById('saveDraftBtn').onclick = function(){
      persistCurrentDraft();
    };

    // if this draft was loaded (or already autosaved once), show its last-saved time
    if(currentDraftId){
      var drafts = loadLocalDrafts();
      var existing = drafts[currentDraftId];
      if(existing && existing.savedAt){
        var statusEl = document.getElementById('saveStatus');
        if(statusEl) statusEl.querySelector('.stext').textContent = '임시저장됨 · ' + timeAgoLabel(existing.savedAt);
      }
    }

    document.getElementById('dryRunBtn').onclick = function(){
      if(!validateQuestions(qs)) return;
      var drawn=chooseQuestions(qs);if(!drawn)return;
      persistCurrentDraft();
      dryRun = {questions: drawn, timeLimit:draftTimeLimit,index:0,results:[],startedAt:Date.now()};
      goto('dry-run');
    };
    document.getElementById('createGame').onclick = async function(){
      var errEl = document.getElementById('createErr');
      if(!validateQuestions(qs)) return;
      var drawn=chooseQuestions(qs);if(!drawn)return;
      if(!fbReady){ errEl.textContent='온라인 연결 후 게임을 만들어주세요.'; return; }
      errEl.textContent = '생성 중...';
      var createBtn=document.getElementById('createGame');createBtn.disabled=true;
      try{var user=await onlineUser();
      S.meta = { questions: drawn, timeLimit: draftTimeLimit };
      var pin = null;
      for(var a=0;a<8;a++){
        var candidate = genPin();
        var candidateRef=db.ref(ROOT+'/rooms/'+candidate);if((await candidateRef.once('value')).exists())continue;
        var tx=await candidateRef.transaction(old=>old===null?{hostUid:user.uid,meta:S.meta,state:{phase:'lobby',qIndex:-1,questionStartedAt:0},createdAt:firebase.database.ServerValue.TIMESTAMP}:undefined,undefined,false);
        if(tx.committed){pin=candidate;break;}
      }
      if(!pin){
        errEl.textContent = '코드 생성에 실패했어요. 다시 시도해주세요.';
        return;
      }
      S.pin = pin;

      if(IDENTITIES.includes(identityMode)){var published=await storeSet('qz:identity:'+identityMode+':'+pin,{pin:pin,identity:identityMode,createdAt:firebase.database.ServerValue.TIMESTAMP}).catch(()=>false);if(!published){errEl.textContent='방은 만들어졌지만 Identity 목록 등록에 실패했어요. 숫자 코드 '+pin+'으로 참가할 수 있어요.';}}
      
      await saveToLibrary(uid(10), {
        title: (S.draftTitle || '').trim() || '제목 없는 Quiz',
        questions: QuizQuestionBank.cloneAll(qs.length<=100?qs:drawn),
        timeLimit: S.meta.timeLimit,
        createdAt: firebase.database.ServerValue.TIMESTAMP
      }).catch(e=>console.warn('Quiz library save failed',e));
      // 임시저장은 게임을 배포해도 삭제하지 않고 그대로 유지합니다.
      persistCurrentDraft();
      S.role = 'host';
      S._qIndex = 0;
      goto('host-lobby');
      }catch(e){errEl.textContent='생성 실패: '+e.message;}finally{createBtn.disabled=false;}
    };
  }

  // ---------- HOST: lobby ----------
  function renderHostLobby(){
    app.innerHTML =
      navbarHtml('코드 <b>' + S.pin + '</b>') +
      '<main><div class="stage wide">' +
        '<div class="pin-box"><div class="plabel">참가 코드</div><div class="pin">' + S.pin + '</div></div>' +
        '<p class="sub" style="text-align:center;" id="lobbySub">참가자들은 이 코드와 닉네임으로 접속해요. (0명 참가 중)</p>' +
        '<div class="player-wrap" id="players"></div>' +
        '<div class="footer-actions">' +
          '<button class="btn" id="startBtn" disabled>게임 시작하기</button>' +
          '<button class="btn ghost" id="cancelBtn">취소하고 처음으로</button>' +
        '</div>' +
      '</div></main>';
    wireNavbar();
    renderPlayerChips();

    document.getElementById('startBtn').onclick = async function(){
      S._qIndex = 0;
      await storeSet('qz:'+S.pin+':state', { phase: 'question', qIndex: 0, questionStartedAt: firebase.database.ServerValue.TIMESTAMP });
      goto('host-question');
    };
    document.getElementById('cancelBtn').onclick = function(){ resetToHome(); };

    pollTimer = setInterval(pollLobby, 1500);
    pollLobby();
  }
  function renderPlayerChips(){
    var el = document.getElementById('players');
    if(!el) return;
    el.innerHTML = lobbyPlayers.length
      ? lobbyPlayers.map(function(p){ return '<span class="player-chip">' + escapeHtml(p.name) + '</span>'; }).join('')
      : '<span style="color:var(--muted);font-size:13.5px;">아직 참가자가 없어요. 코드를 알려주세요.</span>';
  }
  async function pollLobby(){
    var keys = await storeList('qz:'+S.pin+':player:');
    var players = [];
    for(var i=0;i<keys.length;i++){
      var v = await storeGet(keys[i]);
      if(v) players.push(v);
    }
    lobbyPlayers = players;
    renderPlayerChips();
    var btn = document.getElementById('startBtn');
    if(btn) btn.disabled = lobbyPlayers.length === 0;
    var sub = document.getElementById('lobbySub');
    if(sub) sub.textContent = '참가자들은 이 코드와 닉네임으로 접속해요. (' + lobbyPlayers.length + '명 참가 중)';
  }

  // ---------- HOST: question ----------
  function renderHostQuestion(){
    var qi = S._qIndex;
    var q = S.meta.questions[qi];
    var choicesHtml = q.choices.map(function(c,i){
      return '<div class="choice-btn ' + ['a','b','c','d'][i] + '">' + escapeHtml(c) + '</div>';
    }).join('');

    app.innerHTML =
      navbarHtml('코드 <b>' + S.pin + '</b>') +
      '<main><div class="stage wide">' +
        '<div class="topbar"><span class="pinmini">문제 ' + (qi+1) + ' / ' + S.meta.questions.length + '</span><span></span></div>' +
        '<div class="timerbar-track"><div class="timerbar-fill" id="tfill" style="width:100%"></div></div>' +
        '<div class="qtext">' + escapeHtml(q.text) + '</div>' +
        '<div class="choices-grid">' + choicesHtml + '</div>' +
        '<p class="sub" style="margin-top:16px;text-align:center;" id="answeredCount">응답 0명</p>' +
        '<button class="btn" id="revealBtn" style="margin-top:6px;">지금 결과 보기</button>' +
      '</div></main>';
    wireNavbar();
    document.getElementById('revealBtn').onclick = function(){ goToReveal(); };

    pollTimer = setInterval(pollAnswerCount, 1000);
    pollAnswerCount();

    var started = Date.now();
    storeGet('qz:'+S.pin+':state').then(function(st){ if(st) started = st.questionStartedAt; });

    questionTickTimer = setInterval(function(){
      var elapsed = (Date.now() - started) / 1000;
      var pct = Math.max(0, 100 * (1 - elapsed / S.meta.timeLimit));
      var fill = document.getElementById('tfill');
      if(fill) fill.style.width = pct + '%';
      if(elapsed >= S.meta.timeLimit){
        goToReveal();
      }
    }, 200);
  }

  async function pollAnswerCount(){
    var keys = await storeList('qz:'+S.pin+':ans:'+S._qIndex+':');
    hostAnswerCount = keys.length;
    var el = document.getElementById('answeredCount');
    if(el) el.textContent = '응답 ' + hostAnswerCount + '명';
  }

  async function goToReveal(){
    clearTimers();
    await storeSet('qz:'+S.pin+':state', { phase: 'reveal', qIndex: S._qIndex, questionStartedAt: 0 });
    goto('host-reveal');
  }

  // ---------- HOST: reveal ----------
  async function renderHostReveal(){
    var qi = S._qIndex;
    var q = S.meta.questions[qi];
    app.innerHTML = navbarHtml('코드 <b>' + S.pin + '</b>') + '<main><div class="stage wide"><p class="sub">결과 집계 중...</p></div></main>';

    var ansKeys = await storeList('qz:'+S.pin+':ans:'+qi+':');
    var answers = [];
    for(var i=0;i<ansKeys.length;i++){
      var v = await storeGet(ansKeys[i]);
      if(v) answers.push(v);
    }
    var counts = [0,0,0,0];
    answers.forEach(function(a){ if(a.choice>=0 && a.choice<4) counts[a.choice]++; });
    var total = answers.length || 1;

    var pKeys = await storeList('qz:'+S.pin+':player:');
    var players = [];
    for(var j=0;j<pKeys.length;j++){
      var pv = await storeGet(pKeys[j]);
      if(pv) players.push(pv);
    }
    players.sort(function(a,b){ return b.score - a.score; });

    var colorVars = ['var(--c-a)','var(--c-b)','var(--c-c)','var(--c-d)'];
    var isLast = qi === S.meta.questions.length - 1;

    var barsHtml = q.choices.map(function(c,i){
      return '' +
        '<div class="bar-row">' +
          '<div class="barlabel"><span>' + (i===q.correct?'✓ ':'') + escapeHtml(c) + '</span><span>' + counts[i] + '명</span></div>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + Math.round(counts[i]/total*100) + '%; background:' + colorVars[i] + ';"></div></div>' +
        '</div>';
    }).join('');

    var leadHtml = players.slice(0,5).map(function(p,i){
      return '' +
        '<div class="lead-row">' +
          '<span class="rank">' + (i+1) + '</span>' +
          '<span class="name">' + medalTag(i) + escapeHtml(p.name) + '</span>' +
          '<span class="score">' + p.score + '</span>' +
        '</div>';
    }).join('');

    app.innerHTML =
      navbarHtml('코드 <b>' + S.pin + '</b>') +
      '<main><div class="stage wide">' +
        '<div class="topbar"><span class="pinmini">문제 ' + (qi+1) + ' / ' + S.meta.questions.length + '</span><span></span></div>' +
        '<div class="qtext">' + escapeHtml(q.text) + '</div>' +
        barsHtml +
        '<p class="sub" style="margin-top:18px;margin-bottom:8px;">현재 순위</p>' +
        leadHtml +
        '<button class="btn" id="nextBtn" style="margin-top:16px;">' + (isLast ? '최종 결과 보기' : '다음 문제') + '</button>' +
      '</div></main>';
    wireNavbar();

    document.getElementById('nextBtn').onclick = async function(){
      if(isLast){
        await storeSet('qz:'+S.pin+':state', { phase: 'final', qIndex: qi, questionStartedAt: 0 });
        goto('host-final');
      } else {
        var nextI = qi + 1;
        S._qIndex = nextI;
        await storeSet('qz:'+S.pin+':state', { phase: 'question', qIndex: nextI, questionStartedAt: firebase.database.ServerValue.TIMESTAMP });
        goto('host-question');
      }
    };
  }

  // ---------- HOST: final ----------
  async function renderHostFinal(){
    app.innerHTML = navbarHtml('코드 <b>' + S.pin + '</b>') + '<main><div class="stage wide"><p class="sub">최종 결과 불러오는 중...</p></div></main>';
    var pKeys = await storeList('qz:'+S.pin+':player:');
    var players = [];
    for(var i=0;i<pKeys.length;i++){
      var v = await storeGet(pKeys[i]);
      if(v) players.push(v);
    }
    players.sort(function(a,b){ return b.score - a.score; });

    var leadHtml = players.map(function(p,i){
      return '' +
        '<div class="lead-row">' +
          '<span class="rank">' + (i+1) + '</span>' +
          '<span class="name">' + medalTag(i) + escapeHtml(p.name) + '</span>' +
          '<span class="score">' + p.score + '</span>' +
        '</div>';
    }).join('');

    app.innerHTML =
      navbarHtml('') +
      '<main><div class="stage wide">' +
        '<h1 class="title">최종 결과</h1>' +
        '<p class="sub">수고하셨어요! 이 게임의 점수는 저장되지 않아요.</p>' +
        leadHtml +
        '<button class="btn" id="newGameBtn" style="margin-top:20px;">새 게임 만들기</button>' +
      '</div></main>';
    wireNavbar();
    document.getElementById('newGameBtn').onclick = function(){ resetToHome(); };
  }

  // ---------- JOIN ----------
  function renderJoin(){
    app.innerHTML =
      navbarHtml('') +
      '<main><div class="stage">' +
        '<h1 class="title">참가하기</h1>' +
        '<p class="sub">진행자가 알려준 코드와 사용할 닉네임을 입력하세요.</p>' +
        '<div class="field"><label class="flabel">참가 코드</label><input type="text" inputmode="text" id="pinInput" maxlength="4" autocomplete="off" placeholder="4821 또는 ECHO" /></div>' +
        '<div id="identityOptions" class="card" style="display:none;margin-bottom:14px"></div>' +
        '<div class="field"><label class="flabel">닉네임</label><input type="text" id="nameInput" maxlength="12" placeholder="닉네임" /></div>' +
        '<button class="btn" id="joinBtn">참가하기</button>' +
        '<div class="errmsg" id="joinErr"></div>' +
        '<button class="btn ghost" id="backBtn" style="margin-top:10px;">뒤로가기</button>' +
      '</div></main>';
    wireNavbar();
    document.getElementById('backBtn').onclick = function(){ resetToHome(); };
    document.getElementById('joinBtn').onclick = async function(){
      var pin = document.getElementById('pinInput').value.trim();
      if(IDENTITIES.includes(pin.toUpperCase())){await showIdentityOptions(pin.toUpperCase());return;}
      var name = document.getElementById('nameInput').value.trim();
      var errEl = document.getElementById('joinErr');
      if(!/^\d{4}$/.test(pin)){ errEl.textContent = '4자리 코드를 입력해주세요.'; return; }
      if(!name){ errEl.textContent = '닉네임을 입력해주세요.'; return; }
      errEl.textContent = '확인 중...';
      try{var user=await onlineUser();
      var meta = await storeGet('qz:'+pin+':meta');
      if(!meta){ errEl.textContent = '존재하지 않는 코드예요. 다시 확인해주세요.'; return; }
      S.pin = pin;
      S.meta = meta;
      S.playerId = user.uid;
      S.playerName = name;
      S.role = 'player';
      var joined=await db.ref(paths('qz:'+pin+':player:'+S.playerId)).transaction(old=>old===null?{name:name}:undefined,undefined,false);
      if(!joined.committed&&!joined.snapshot.exists())throw Error('참가하지 못했습니다.');
      goto('player-lobby');
      }catch(e){errEl.textContent='참가 실패: '+e.message;}
    };
  }

  async function showIdentityOptions(id){
    var box=document.getElementById('identityOptions');box.style.display='block';box.innerHTML='<h3>'+id+' Identity</h3><p class="sub">'+(id==='ECHO'?'공개 방 목록입니다.':'특별 퀴즈를 시작하거나 공개 방에 참가할 수 있어요.')+'</p>'+(id==='ECHO'?'<details style="margin:0 0 12px;font-size:11px;color:#817a94"><summary style="cursor:pointer;width:max-content;opacity:.55" aria-label="숨겨진 신호">···</summary><p style="font-size:12px">되돌아오는 것은 언제나 같은 모습일까?</p><button type="button" id="echoSignal" class="btn ghost small" style="opacity:.8">신호 따라가기 ↗</button></details>':'<button class="btn" id="specialQuiz">'+id+' 특별 퀴즈</button>')+'<div id="identityRooms" style="margin-top:12px">공개 방 확인 중…</div>';
    var special=document.getElementById('specialQuiz');if(special)special.onclick=function(){location.href='./orbit-quiz.html?identity='+id};
    var secret=document.getElementById('echoSignal');if(secret)secret.onclick=function(){location.href='./orbit-quiz.html?identity=ECHO'};
    var keys=await storeList('qz:identity:'+id+':');var roomHtml=[];
    for(var i=0;i<keys.length;i++){var entry=await storeGet(keys[i]);if(!entry||!/^\d{4}$/.test(String(entry.pin)))continue;var state=await storeGet('qz:'+entry.pin+':state');if(state&&state.phase==='lobby')roomHtml.push('<button class="btn ghost identity-join" data-pin="'+entry.pin+'" style="margin:5px 0">방 '+entry.pin+' 참가</button>')}
    document.getElementById('identityRooms').innerHTML=roomHtml.length?roomHtml.join(''):'현재 참가 가능한 공개 방이 없어요.';
    document.querySelectorAll('.identity-join').forEach(function(b){b.onclick=function(){document.getElementById('pinInput').value=b.dataset.pin;document.getElementById('joinBtn').click()}});
  }

  // ---------- PLAYER: lobby ----------
  function renderPlayerLobby(){
    app.innerHTML =
      navbarHtml('코드 <b>' + S.pin + '</b>') +
      '<main><div class="stage">' +
        '<div class="center-msg">' +
          '<div class="big">⏳</div>' +
          '<h1 class="title">' + escapeHtml(S.playerName) + '님, 준비됐어요!</h1>' +
          '<p class="sub">진행자가 게임을 시작하면 바로 문제가 나와요.</p>' +
        '</div>' +
      '</div></main>';
    wireNavbar();
    pollTimer = setInterval(pollPlayerState, 1200);
    pollPlayerState();
  }

  // Resume from the latest room phase even if the client missed a short reveal.
  // Ignore requests started on an older screen/room (mobile resume and slow networks).
  var playerPollBusy = false;
  async function pollPlayerState(){
    if(playerPollBusy || !S.pin || S.role!=='player') return;
    playerPollBusy=true;
    var pin=S.pin,screen=S.screen,qi=S._qIndex,playerId=S.playerId;
    var current=()=>S.pin===pin && S.screen===screen && S._qIndex===qi && S.playerId===playerId;
    try {
      var st = await storeGet('qz:'+pin+':state');
      if(!st || !current()) return;
      if(st.phase === 'final'){
        goto('player-final');
      } else if(st.phase === 'question' && (screen==='player-lobby' || st.qIndex!==qi)){
        var saved=await storeGet('qz:'+pin+':ans:'+st.qIndex+':'+playerId);
        if(!current()) return;
        S._qIndex = st.qIndex;
        S._questionStartedAt = st.questionStartedAt;
        S.lastAnswer = saved?{choice:saved.choice,...scoreRecord(saved,st.qIndex)}:null;
        goto(saved?'player-waiting':'player-question');
      } else if(st.phase === 'reveal' && screen!=='player-reveal'){
        var answer=await storeGet('qz:'+pin+':ans:'+st.qIndex+':'+playerId);
        if(!current()) return;
        S._qIndex=st.qIndex;
        S.lastAnswer=answer?{choice:answer.choice,...scoreRecord(answer,st.qIndex)}:null;
        goto('player-reveal');
      }
    }catch(error){
      // Retry on the next poll; a transient read failure must not freeze gameplay.
      console.warn('Quiz state refresh failed',error);
    }finally{playerPollBusy=false;}
  }

  function chooseQuestions(qs){
    try{var chosen=draftDrawMode==='random'?QuizQuestionBank.draw(qs,draftDrawCount):QuizQuestionBank.cloneAll(qs);if(chosen.length>100)throw Error('한 게임에는 최대 100개까지 출제할 수 있어요. 무작위 출제 개수를 줄여주세요.');return chosen;}
    catch(error){document.getElementById('createErr').textContent=error.message;return null;}
  }
  function validateQuestions(qs){
    if(!qs.length || qs.some(q=>!q.text.trim() || q.choices.length!==4 || q.choices.some(c=>!c.trim()) || !Number.isInteger(q.correct) || q.correct<0 || q.correct>3)){
      document.getElementById('createErr').textContent='모든 문제와 보기 4개, 정답을 채워주세요.';
      return false;
    }
    return true;
  }
  function gradeAnswer(q, choiceIdx, elapsedSec, timeLimit){
    var correct = choiceIdx === q.correct && elapsedSec <= timeLimit;
    var points = correct ? Math.round(500 + 500 * Math.max(0, 1 - elapsedSec / timeLimit)) : 0;
    return {correct, points};
  }
  var dryRun = null;
  function answerDryRun(choice){
    if(!dryRun || dryRun.results.length!==dryRun.index || dryRun.index>=dryRun.questions.length) return;
    var elapsed = Math.max(0,(Date.now()-dryRun.startedAt)/1000);
    var result = gradeAnswer(dryRun.questions[dryRun.index],choice,elapsed,dryRun.timeLimit);
    dryRun.results.push({...result,choice});
    clearTimers();
    renderDryRun();
  }
  function renderDryRun(){
    var run = dryRun;
    if(!run) return goto('host-setup');
    var q = run.questions[run.index], result=run.results[run.index];
    var complete = run.index>=run.questions.length;
    var content;
    if(complete){
      var count=run.results.filter(r=>r.correct).length, points=run.results.reduce((a,r)=>a+r.points,0);
      content='<h2>테스트 결과</h2><p>'+count+' / '+run.questions.length+' 정답 · '+points+'점</p>'+
        run.questions.map((question,i)=>'<div class="card"><b>'+escapeHtml(question.text)+'</b><p>응답: '+escapeHtml(run.results[i].choice===null?'시간 초과':question.choices[run.results[i].choice])+' · 정답: '+escapeHtml(question.choices[question.correct])+' · '+run.results[i].points+'점</p></div>').join('')+
        '<button class="btn" id="dryAgain">다시 테스트</button>';
    }else if(result){
      content='<h2>'+(result.choice===null?'시간 초과':result.correct?'정답이에요!':'아쉬워요')+'</h2><p>정답: '+escapeHtml(q.choices[q.correct])+' · +'+result.points+'점</p><button class="btn" id="dryNext">다음</button>';
    }else{
      content='<p>'+ (run.index+1)+' / '+run.questions.length+'</p><div class="timerbar-track"><div class="timerbar-fill" id="dryTimer" style="width:100%"></div></div><div class="qtext">'+escapeHtml(q.text)+'</div><div class="choices-grid">'+q.choices.map((c,i)=>'<button class="choice-btn '+['a','b','c','d'][i]+'" data-i="'+i+'">'+escapeHtml(c)+'</button>').join('')+'</div>';
    }
    app.innerHTML=navbarHtml('DRY RUN')+'<main><div class="stage"><p class="sub" role="status">테스트 전용 · 실제 방, 점수, 저장 데이터에 반영되지 않습니다.</p>'+content+'<button class="btn ghost" id="dryExit">편집기로 돌아가기</button></div></main>';
    wireNavbar();
    document.getElementById('dryExit').onclick=function(){dryRun=null;goto('host-setup')};
    if(complete) document.getElementById('dryAgain').onclick=function(){run.index=0;run.results=[];run.startedAt=Date.now();renderDryRun()};
    else if(result) document.getElementById('dryNext').onclick=function(){run.index++;run.startedAt=Date.now();renderDryRun()};
    else {
      app.querySelectorAll('.choice-btn').forEach(btn=>btn.onclick=()=>answerDryRun(+btn.dataset.i));
      questionTickTimer=setInterval(function(){
        var elapsed=(Date.now()-run.startedAt)/1000;
        var fill=document.getElementById('dryTimer');
        if(fill)fill.style.width=Math.max(0,100*(1-elapsed/run.timeLimit))+'%';
        if(elapsed>=run.timeLimit)answerDryRun(null);
      },100);
    }
  }

  // ---------- PLAYER: question ----------
  function renderPlayerQuestion(){
    var qi = S._qIndex;
    var q = S.meta.questions[qi];
    var choicesHtml = q.choices.map(function(c,i){
      return '<button class="choice-btn ' + ['a','b','c','d'][i] + '" data-i="' + i + '">' + escapeHtml(c) + '</button>';
    }).join('');

    app.innerHTML =
      navbarHtml('') +
      '<main><div class="stage">' +
        '<div class="timerbar-track"><div class="timerbar-fill" id="tfill" style="width:100%"></div></div>' +
        '<div class="qtext">' + escapeHtml(q.text) + '</div>' +
        '<div class="choices-grid" id="choiceGrid">' + choicesHtml + '</div>' +
      '</div></main>';
    wireNavbar();

    document.querySelectorAll('#choiceGrid .choice-btn').forEach(function(btn){
      btn.onclick = function(){ submitAnswer(+btn.dataset.i); };
    });

    questionTickTimer = setInterval(function(){
      var elapsed = (Date.now() - S._questionStartedAt) / 1000;
      var pct = Math.max(0, 100 * (1 - elapsed / S.meta.timeLimit));
      var fill = document.getElementById('tfill');
      if(fill) fill.style.width = pct + '%';
      if(elapsed >= S.meta.timeLimit){
        clearInterval(questionTickTimer);
        if(!S.lastAnswer){ goto('player-waiting'); }
      }
    }, 200);

    pollTimer = setInterval(pollPlayerState, 1000);
  }

  async function submitAnswer(choiceIdx){
    var qi = S._qIndex, pin=S.pin, playerId=S.playerId;
    var stillCurrent=()=>S.pin===pin && S.playerId===playerId && S._qIndex===qi;
    var q = S.meta.questions[qi];
    document.querySelectorAll('#choiceGrid .choice-btn').forEach(function(b){
      b.disabled = true;
      if(+b.dataset.i !== choiceIdx) b.classList.add('dim');
      else b.classList.add('picked');
    });

    var elapsedSec = Math.max(0, (Date.now() - S._questionStartedAt) / 1000);
    var graded = gradeAnswer(q, choiceIdx, elapsedSec, S.meta.timeLimit);
    var isCorrect = graded.correct, points = graded.points;

    var answerKey='qz:'+S.pin+':ans:'+qi+':'+S.playerId;
    var playerKey='qz:'+S.pin+':player:'+S.playerId;
    if(!fbReady){alert('온라인 연결 후 다시 제출해주세요.');return;}
    try{
      var state=await storeGet('qz:'+S.pin+':state');
      if(!stillCurrent())return;
      if(state?.phase!=='question'||state.qIndex!==qi)throw Error('문제가 이미 종료됐습니다.');
      var result=await db.ref(paths(answerKey)).transaction(function(old){
        return old===null?{choice:choiceIdx,startedAt:state.questionStartedAt,answeredAt:firebase.database.ServerValue.TIMESTAMP}:undefined;
      },undefined,false);
      if(!stillCurrent())return;
      var existing=result.snapshot.val();
      if(existing){var grade=scoreRecord(existing,qi);S.lastAnswer={choice:existing.choice,points:grade.points,correct:grade.correct};}
      else throw Error('응답이 저장되지 않았습니다.');
    }catch(error){
      if(!stillCurrent()||S.screen!=='player-question')return;
      document.querySelectorAll('#choiceGrid .choice-btn').forEach(function(b){b.disabled=false;b.classList.remove('picked','dim')});
      alert('답안 저장에 실패했습니다. 다시 제출해주세요.');return;
    }

    setTimeout(function(){ if(stillCurrent()&&S.screen === 'player-question') goto('player-waiting'); }, 500);
  }

  function renderPlayerWaiting(){
    app.innerHTML =
      navbarHtml('') +
      '<main><div class="stage">' +
        '<div class="center-msg">' +
          '<div class="big">✅</div>' +
          '<h1 class="title">제출 완료!</h1>' +
          '<p class="sub">다른 사람들이 답하는 중이에요. 결과를 기다려주세요.</p>' +
        '</div>' +
      '</div></main>';
    wireNavbar();
    pollTimer = setInterval(pollPlayerState, 1000);
  }

  // ---------- PLAYER: reveal ----------
  function renderPlayerReveal(){
    var a = S.lastAnswer;
    var correct = a ? a.correct : false;
    var points = a ? a.points : 0;

    app.innerHTML =
      navbarHtml('') +
      '<main><div class="stage">' +
        '<div class="center-msg">' +
          '<div class="big">' + (a ? (correct ? '🎉' : '😵') : '⌛') + '</div>' +
          '<h1 class="title">' + (a ? (correct ? '정답이에요!' : '아쉬워요') : '시간 초과') + '</h1>' +
          '<p class="sub">' + (a ? ('+' + points + '점 획득') : '이번 문제는 응답하지 못했어요.') + '</p>' +
        '</div>' +
      '</div></main>';
    wireNavbar();

    pollTimer = setInterval(pollPlayerState, 1200);
  }

  // ---------- PLAYER: final ----------
  async function renderPlayerFinal(){
    app.innerHTML = navbarHtml('') + '<main><div class="stage"><p class="sub">최종 결과 불러오는 중...</p></div></main>';
    var myKey = 'qz:'+S.pin+':player:'+S.playerId;
    var pKeys = await storeList('qz:'+S.pin+':player:');
    var players = [];
    for(var i=0;i<pKeys.length;i++){
      var v = await storeGet(pKeys[i]);
      if(v) players.push({ name: v.name, score: v.score, isMe: pKeys[i] === myKey });
    }
    players.sort(function(a,b){ return b.score - a.score; });
    var myRank = players.findIndex(function(p){ return p.isMe; }) + 1;

    var leadHtml = players.map(function(p,i){
      return '' +
        '<div class="lead-row ' + (p.isMe?'me':'') + '">' +
          '<span class="rank">' + (i+1) + '</span>' +
          '<span class="name">' + medalTag(i) + escapeHtml(p.name) + (p.isMe?' (나)':'') + '</span>' +
          '<span class="score">' + p.score + '</span>' +
        '</div>';
    }).join('');

    app.innerHTML =
      navbarHtml('') +
      '<main><div class="stage">' +
        '<div class="center-msg" style="margin-bottom:16px;padding:16px 0;">' +
          '<div class="big">🏁</div>' +
          '<h1 class="title">최종 순위 ' + myRank + '위</h1>' +
          '<p class="sub">수고하셨어요!</p>' +
        '</div>' +
        leadHtml +
      '</div></main>';
    wireNavbar();
  }

  // ---------- reset ----------
  function resetToHome(){
    clearTimers();
    currentDraftId = null;
    S.screen = 'home';
    S.role = null;
    S.pin = null;
    S.playerId = null;
    S.playerName = '';
    S.meta = null;
    S.draftQuestions = null;
    S.draftTitle = '';
    S.lastAnswer = null;
    S._qIndex = 0;
    render();
  }

  render();
})();
