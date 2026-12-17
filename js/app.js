(function(){
"use strict";

const SESSION_TITLES = {
  1:"Cloud Foundations", 2:"Access & Shared Responsibility", 3:"Deployment Models & CAF",
  4:"IaaS / PaaS / SaaS", 5:"Global Infrastructure", 6:"EC2 Basics",
  7:"EC2 Types & Pricing", 8:"Elastic Beanstalk & Serverless", 9:"EBS & Backup",
  10:"S3 & Storage Classes", 11:"Glacier, EFS & Storage Gateway"
};

const PROGRESS_KEY = "awsquiz_progress_v1";
const ACTIVE_KEY = "awsquiz_active_v1";
const LETTERS = ["A","B","C","D"];

// ---------- persistence ----------
function loadProgress(){
  try{ return JSON.parse(localStorage.getItem(PROGRESS_KEY)) || {}; }catch(e){ return {}; }
}
function saveProgress(p){
  try{ localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); }catch(e){}
}
function loadActive(){
  try{ return JSON.parse(localStorage.getItem(ACTIVE_KEY)); }catch(e){ return null; }
}
function saveActive(a){
  try{ localStorage.setItem(ACTIVE_KEY, JSON.stringify(a)); }catch(e){}
}
function clearActive(){
  try{ localStorage.removeItem(ACTIVE_KEY); }catch(e){}
}

let progress = loadProgress(); // { [qid]: {correct:bool, flagged:bool} }

// ---------- app state ----------
let state = null; // active quiz state
/* state shape:
{
  ids: [qid,...], index, mode: 'study'|'exam',
  records: { [qid]: { selected:[], eliminated:[], answered:bool, correct:bool, flagged:bool, expandAll:bool, expandedOpts:[] } },
  startedAt, elapsedBeforePause
}
*/

function qById(id){ return QUESTIONS.find(q=>q.id===id); }

function shuffle(arr){
  const a = arr.slice();
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}

// Groups ids by their session (ascending), shuffling the order WITHIN each
// session group, so a question set stays organized by module/topic even
// when practicing "All Sessions" — this is what the question palette's
// section headers rely on to group contiguous runs of the same session.
function orderIdsBySession(ids){
  const bySession = {};
  ids.forEach(id=>{
    const s = qById(id).session;
    (bySession[s] = bySession[s] || []).push(id);
  });
  const sessions = Object.keys(bySession).map(Number).sort((a,b)=>a-b);
  const out = [];
  sessions.forEach(s=>{ out.push(...shuffle(bySession[s])); });
  return out;
}

function newRecord(){
  return { selected:[], eliminated:[], answered:false, correct:false, flagged:false, expandAll:false, expandedOpts:[] };
}

// ---------- screens ----------
function showScreen(id){
  document.querySelectorAll(".screen").forEach(s=>s.classList.remove("active"));
  document.getElementById(id).classList.add("active");
}

// ============ HOME SCREEN ============
let selectedFilter = "all";
let selectedMode = "study";

function sessionCounts(){
  const counts = {};
  QUESTIONS.forEach(q=>{ counts[q.session] = (counts[q.session]||0)+1; });
  return counts;
}

function buildHome(){
  const counts = sessionCounts();
  const chipRow = document.getElementById("session-chips");
  chipRow.innerHTML = "";
  const allChip = makeChip("all", `All Sessions`, QUESTIONS.length);
  chipRow.appendChild(allChip);
  for(let s=1;s<=11;s++){
    chipRow.appendChild(makeChip(String(s), `S${s}`, counts[s]||0));
  }
  updateChipActive();

  // home stats
  const ids = Object.keys(progress);
  const correctCount = ids.filter(id=>progress[id].correct).length;
  const flaggedCount = ids.filter(id=>progress[id].flagged).length;
  const wrongCount = ids.filter(id=>progress[id].answered===undefined ? false : (!progress[id].correct)).length;
  document.getElementById("home-stats").innerHTML = `
    <div class="stat-box"><strong>${QUESTIONS.length}</strong><span>Total Qs</span></div>
    <div class="stat-box"><strong>${correctCount}</strong><span>Mastered</span></div>
    <div class="stat-box"><strong>${flaggedCount}</strong><span>Flagged</span></div>
  `;

  const wrongOrFlagged = ids.filter(id => progress[id].flagged || progress[id].correct===false);
  const retryBtn = document.getElementById("btn-retry-weak");
  if(wrongOrFlagged.length>0){
    retryBtn.style.display = "block";
    retryBtn.textContent = `Practice Wrong & Flagged (${wrongOrFlagged.length})`;
  } else {
    retryBtn.style.display = "none";
  }

  const active = loadActive();
  const resumeBtn = document.getElementById("btn-resume");
  if(active && active.ids && active.index < active.ids.length){
    resumeBtn.style.display = "block";
  } else {
    resumeBtn.style.display = "none";
  }
}

function makeChip(key, label, count){
  const el = document.createElement("button");
  el.className = "chip";
  el.dataset.key = key;
  el.innerHTML = `${label} <span class="chip-count">${count}</span>`;
  el.addEventListener("click", ()=>{
    selectedFilter = key;
    updateChipActive();
  });
  return el;
}
function updateChipActive(){
  document.querySelectorAll(".chip").forEach(c=>{
    c.classList.toggle("active", c.dataset.key===selectedFilter);
  });
  const sub = document.getElementById("session-chip-sub");
  if(sub){
    sub.textContent = selectedFilter==="all"
      ? "All 11 sessions, grouped by topic as you go."
      : `Session ${selectedFilter} · ${SESSION_TITLES[selectedFilter]||""}`;
  }
}

document.getElementById("btn-mode-study").addEventListener("click", ()=>setMode("study"));
document.getElementById("btn-mode-exam").addEventListener("click", ()=>setMode("exam"));
function setMode(m){
  selectedMode = m;
  document.getElementById("btn-mode-study").classList.toggle("active", m==="study");
  document.getElementById("btn-mode-exam").classList.toggle("active", m==="exam");
}

document.getElementById("btn-start").addEventListener("click", ()=>{
  const ids = (selectedFilter==="all" ? QUESTIONS : QUESTIONS.filter(q=>String(q.session)===selectedFilter)).map(q=>q.id);
  startQuiz(orderIdsBySession(ids), selectedMode);
});

document.getElementById("btn-resume").addEventListener("click", ()=>{
  const active = loadActive();
  if(active){ resumeQuizFromState(active); }
});

document.getElementById("btn-retry-weak").addEventListener("click", ()=>{
  const ids = Object.keys(progress).filter(id => progress[id].flagged || progress[id].correct===false).map(Number);
  if(ids.length===0) return;
  startQuiz(orderIdsBySession(ids), "study");
});

// ============ START / RESUME ============
function startQuiz(ids, mode){
  const records = {};
  ids.forEach(id=>{ records[id] = newRecord(); });
  state = { ids, index:0, mode, records, startedAt: Date.now(), elapsedBeforePause:0 };
  persistActive();
  enterQuizScreen();
}

function resumeQuizFromState(active){
  state = active;
  state.startedAt = Date.now() - (state.elapsedBeforePause||0);
  enterQuizScreen();
}

function persistActive(){
  if(!state) return;
  const toSave = Object.assign({}, state, { elapsedBeforePause: Date.now()-state.startedAt });
  saveActive(toSave);
}

let timerInterval = null;
function enterQuizScreen(){
  showScreen("screen-quiz");
  renderQuestion();
  renderPalette();
  document.body.classList.toggle("exam-mode", state.mode==="exam");
  if(timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(updateTimer, 1000);
  updateTimer();
}

function updateTimer(){
  if(!state) return;
  const elapsed = Date.now() - state.startedAt;
  const s = Math.floor(elapsed/1000)%60;
  const m = Math.floor(elapsed/60000);
  document.getElementById("timer").textContent = `${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
  const answered = Object.values(state.records).filter(r=>r.answered).length;
  const pace = answered>0 ? Math.round((elapsed/1000)/answered) : 0;
  document.getElementById("stat-pace").textContent = answered>0 ? `${pace}s` : "—";
}

// ============ RENDER QUESTION ============
function currentQ(){ return qById(state.ids[state.index]); }
function currentRec(){ return state.records[state.ids[state.index]]; }

function renderQuestion(){
  const q = currentQ();
  const rec = currentRec();
  const isMulti = q.correct.length > 1;

  document.getElementById("session-tag").textContent = `Session ${q.session} · ${SESSION_TITLES[q.session]||""}`;
  document.getElementById("question-text").textContent = q.q;
  document.getElementById("multi-hint").style.display = isMulti ? "inline-block" : "none";
  const lockHint = document.getElementById("lock-hint");
  lockHint.style.display = rec.answered ? "none" : "block";
  lockHint.textContent = isMulti
    ? "Select every option that applies, then tap Check"
    : "Click an option to select it, click it again to lock in";

  const optsWrap = document.getElementById("options");
  optsWrap.innerHTML = "";

  q.options.forEach((optText, i)=>{
    const isCorrectOpt = q.correct.includes(i);
    const isSelected = rec.selected.includes(i);
    const isEliminated = rec.eliminated.includes(i);

    const el = document.createElement("div");
    el.className = "option";
    el.dataset.idx = i;
    if(isEliminated) el.classList.add("eliminated");
    if(isSelected && !rec.answered) el.classList.add("selected");

    if(rec.answered && (state.mode==="study")){
      if(isCorrectOpt) el.classList.add("correct-answer");
      else if(isSelected) el.classList.add("wrong-pick");
    }

    const showFeedback = rec.answered && state.mode==="study";
    const autoExpand = showFeedback && (isCorrectOpt || (isSelected && !isCorrectOpt));
    const isExpanded = rec.expandAll || autoExpand || rec.expandedOpts.includes(i);

    el.innerHTML = `
      <div class="opt-letter">${LETTERS[i]}</div>
      <div class="opt-body">
        <div class="opt-text">${escapeHtml(optText)}</div>
        <div class="opt-explain ${isExpanded && showFeedback ? "show":""}">${escapeHtml(q.explain[i]||"")}</div>
      </div>
      ${showFeedback ? `<div class="opt-chevron ${isExpanded?'spin':''}" data-chev="${i}"><span class="chev-arrow">⌄</span></div>` : ""}
    `;

    if(isLocking && isSelected) el.classList.add("locking");

    el.addEventListener("click", (e)=>{
      if(e.target.closest(".opt-chevron")){
        toggleExplain(i);
        return;
      }
      handleOptionClick(i);
    });
    el.addEventListener("contextmenu", (e)=>{
      e.preventDefault();
      toggleEliminate(i);
    });
    attachLongPress(el, ()=>toggleEliminate(i));

    optsWrap.appendChild(el);
  });

  document.getElementById("btn-expand-all").style.display = (rec.answered && state.mode==="study") ? "inline-block" : "none";
  document.getElementById("btn-expand-all").textContent = rec.expandAll ? "Collapse all explanations ⌃" : "Show all explanations ⌄";

  document.getElementById("q-counter").textContent = `${state.index+1} / ${state.ids.length}`;
  document.getElementById("bb-counter").textContent = `${state.index+1}/${state.ids.length}`;
  document.getElementById("progress-fill").style.width = `${((state.index)/state.ids.length)*100}%`;
  document.getElementById("btn-flag").classList.toggle("active", rec.flagged);

  let nextLabel, nextDisabled = false;
  if(isLocking){
    nextLabel = "🔒 Locking...";
    nextDisabled = true;
  } else if(!rec.answered){
    if(isMulti){
      nextLabel = "Check";
      nextDisabled = rec.selected.length===0;
    } else {
      nextLabel = "Next →";
      nextDisabled = true;
    }
  } else {
    nextLabel = state.index === state.ids.length-1 ? "Finish" : "Next →";
  }
  [document.getElementById("btn-next"), document.getElementById("btn-next-desktop")].forEach(btn=>{
    btn.textContent = nextLabel;
    btn.disabled = nextDisabled;
  });
  document.getElementById("btn-prev").disabled = state.index===0;
  document.getElementById("btn-prev-desktop").disabled = state.index===0;

  updateSidebarStats();
  renderPalette();
}

function escapeHtml(s){
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

function toggleExplain(i){
  const rec = currentRec();
  if(rec.expandedOpts.includes(i)) rec.expandedOpts = rec.expandedOpts.filter(x=>x!==i);
  else rec.expandedOpts.push(i);
  persistActive();
  renderQuestion();
}

document.getElementById("btn-expand-all").addEventListener("click", ()=>{
  const rec = currentRec();
  rec.expandAll = !rec.expandAll;
  persistActive();
  renderQuestion();
});

function toggleEliminate(i){
  const rec = currentRec();
  if(rec.answered) return;
  if(rec.eliminated.includes(i)) rec.eliminated = rec.eliminated.filter(x=>x!==i);
  else rec.eliminated.push(i);
  persistActive();
  renderQuestion();
}

function attachLongPress(el, cb){
  let timer = null;
  el.addEventListener("touchstart", ()=>{
    timer = setTimeout(()=>{ cb(); timer=null; if(navigator.vibrate) navigator.vibrate(15); }, 480);
  }, {passive:true});
  const cancel = ()=>{ if(timer){ clearTimeout(timer); timer=null; } };
  el.addEventListener("touchend", cancel);
  el.addEventListener("touchmove", cancel);
}

function handleOptionClick(i){
  const q = currentQ();
  const rec = currentRec();
  if(rec.answered || isLocking) return;
  if(rec.eliminated.includes(i)) return;
  const isMulti = q.correct.length > 1;

  if(isMulti){
    // Multiple answers are expected, so a click just toggles that option;
    // the Check button confirms the whole set.
    if(rec.selected.includes(i)) rec.selected = rec.selected.filter(x=>x!==i);
    else rec.selected.push(i);
    persistActive();
    renderQuestion();
    return;
  }

  // Single-answer: clicking the already-selected option confirms it,
  // regardless of how long ago it was first selected. Clicking a
  // not-yet-selected option just selects it.
  if(rec.selected.includes(i)){
    confirmSelection();
    return;
  }
  rec.selected = [i];
  persistActive();
  renderQuestion();
}

function submitCurrentAnswer(){
  const q = currentQ();
  const rec = currentRec();
  if(rec.answered || rec.selected.length===0) return;
  rec.answered = true;
  const correctSet = new Set(q.correct);
  const selSet = new Set(rec.selected);
  rec.correct = correctSet.size===selSet.size && [...correctSet].every(x=>selSet.has(x));

  progress[q.id] = progress[q.id] || {};
  progress[q.id].correct = rec.correct;
  progress[q.id].flagged = rec.flagged;
  saveProgress(progress);

  persistActive();
  renderQuestion();
}

// ============ LOCK-IN (click a selected option again) ============
let isLocking = false;
function confirmSelection(){
  const rec = currentRec();
  if(rec.answered || isLocking || rec.selected.length===0) return;
  isLocking = true;
  persistActive();
  renderQuestion();
  setTimeout(()=>{
    isLocking = false;
    submitCurrentAnswer();
    if(state.mode==="exam") goNext();
  }, 240);
}

// ============ NAV ============
function handleNextClick(){
  const q = currentQ();
  const rec = currentRec();
  if(!rec.answered){
    // For multi-select questions this button is the Check button.
    if(q.correct.length > 1 && rec.selected.length > 0) confirmSelection();
    return;
  }
  goNext();
}
document.getElementById("btn-next").addEventListener("click", handleNextClick);
document.getElementById("btn-next-desktop").addEventListener("click", handleNextClick);
document.getElementById("btn-prev").addEventListener("click", goPrev);
document.getElementById("btn-prev-desktop").addEventListener("click", goPrev);

function goNext(){
  if(state.index < state.ids.length-1){
    state.index++;
    persistActive();
    renderQuestion();
  } else {
    finishQuiz();
  }
}
function goPrev(){
  if(state.index>0){
    state.index--;
    persistActive();
    renderQuestion();
  }
}

document.getElementById("btn-flag").addEventListener("click", ()=>{
  const rec = currentRec();
  rec.flagged = !rec.flagged;
  const q = currentQ();
  progress[q.id] = progress[q.id] || {};
  progress[q.id].flagged = rec.flagged;
  saveProgress(progress);
  persistActive();
  renderQuestion();
});

document.getElementById("btn-exit").addEventListener("click", ()=>{
  if(timerInterval) clearInterval(timerInterval);
  persistActive();
  buildHome();
  showScreen("screen-home");
});

// ============ PALETTE / NAVIGATOR ============
function renderPalette(){
  // Per-session answered/total counts, for the section header subtext.
  const sessionStats = {};
  state.ids.forEach(id=>{
    const s = qById(id).session;
    const rec = state.records[id];
    sessionStats[s] = sessionStats[s] || { total:0, answered:0 };
    sessionStats[s].total++;
    if(rec.answered) sessionStats[s].answered++;
  });

  [document.getElementById("palette-grid"), document.getElementById("palette-grid-mobile")].forEach(grid=>{
    if(!grid) return;
    grid.innerHTML = "";
    let lastSession = null;
    state.ids.forEach((id, idx)=>{
      const q = qById(id);
      if(q.session !== lastSession){
        lastSession = q.session;
        const stats = sessionStats[q.session];
        const header = document.createElement("div");
        header.className = "palette-section-header";
        header.innerHTML = `<span>Session ${q.session} · ${SESSION_TITLES[q.session]||""}</span><span class="psh-count">${stats.answered}/${stats.total}</span>`;
        grid.appendChild(header);
      }
      const rec = state.records[id];
      const cell = document.createElement("div");
      cell.className = "palette-cell";
      if(idx===state.index) cell.classList.add("current");
      if(rec.answered) cell.classList.add(rec.correct ? "p-correct" : "p-wrong");
      if(rec.flagged) cell.classList.add("p-flag");
      cell.textContent = idx+1;
      cell.title = q.q.length>70 ? q.q.slice(0,70)+"…" : q.q;
      cell.addEventListener("click", ()=>{
        state.index = idx;
        persistActive();
        renderQuestion();
        closeNavDrawer();
      });
      grid.appendChild(cell);
    });
  });
}

function updateSidebarStats(){
  const answered = Object.values(state.records).filter(r=>r.answered);
  const correct = answered.filter(r=>r.correct).length;
  const pct = answered.length>0 ? Math.round((correct/answered.length)*100) : null;
  document.getElementById("stat-accuracy").textContent = pct===null ? "—" : pct+"%";
  document.getElementById("stat-answered").textContent = `${answered.length} / ${state.ids.length}`;
}

function openNavDrawer(){
  document.getElementById("nav-overlay").classList.add("show");
  document.getElementById("nav-drawer").classList.add("show");
}
function closeNavDrawer(){
  document.getElementById("nav-overlay").classList.remove("show");
  document.getElementById("nav-drawer").classList.remove("show");
}
document.getElementById("btn-nav-mobile").addEventListener("click", openNavDrawer);
document.getElementById("btn-nav-toggle").addEventListener("click", openNavDrawer);
document.getElementById("nav-overlay").addEventListener("click", closeNavDrawer);

// ============ SWIPE GESTURES ============
(function(){
  let startX=0, startY=0, tracking=false;
  const card = document;
  card.addEventListener("touchstart", (e)=>{
    if(!document.getElementById("screen-quiz").classList.contains("active")) return;
    if(!e.target.closest(".question-card")) return;
    startX = e.touches[0].clientX; startY = e.touches[0].clientY; tracking = true;
  }, {passive:true});
  card.addEventListener("touchend", (e)=>{
    if(!tracking) return; tracking=false;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;
    if(Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy)*1.5){
      // Delegate straight to the real buttons: a disabled button's .click()
      // fires no handler, so a swipe does exactly what tapping the visible
      // button would (Next / Check / Finish, or nothing if disabled).
      if(dx < 0) document.getElementById("btn-next").click();
      else document.getElementById("btn-prev").click();
    }
  }, {passive:true});
})();

// ============ KEYBOARD NAV ============
document.addEventListener("keydown", (e)=>{
  if(!document.getElementById("screen-quiz").classList.contains("active")) return;
  if(!state) return;
  const tag = (document.activeElement && document.activeElement.tagName) || "";
  if(tag==="INPUT"||tag==="TEXTAREA") return;

  const key = e.key;
  if(["1","2","3","4"].includes(key)){
    handleOptionClick(Number(key)-1);
  } else if(["a","A","b","B","c","C","d","D"].includes(key)){
    handleOptionClick("abcd".indexOf(key.toLowerCase()));
  } else if(key==="Enter" || key===" "){
    e.preventDefault();
    const rec = currentRec();
    if(!rec.answered){
      confirmSelection();
    } else {
      document.getElementById("btn-next").click();
    }
  } else if(key==="ArrowLeft"){
    goPrev();
  } else if(key==="ArrowRight"){
    const rec = currentRec();
    if(rec.answered) goNext();
  } else if(key==="f" || key==="F"){
    document.getElementById("btn-flag").click();
  } else if(key==="e" || key==="E"){
    const rec = currentRec();
    if(rec.answered) document.getElementById("btn-expand-all").click();
  } else if(key==="Escape"){
    closeNavDrawer();
  }
});

// ============ FINISH / RESULTS ============
function finishQuiz(){
  if(timerInterval) clearInterval(timerInterval);
  const elapsed = Date.now() - state.startedAt;
  const answered = state.ids.map(id=>state.records[id]);
  const correctCount = answered.filter(r=>r.correct).length;
  const wrongCount = answered.filter(r=>r.answered && !r.correct).length;
  const unanswered = answered.filter(r=>!r.answered).length;
  const total = state.ids.length;
  const pct = total>0 ? Math.round((correctCount/total)*100) : 0;

  document.getElementById("results-ring").style.setProperty("--pct", pct+"%");
  document.getElementById("results-pct").textContent = pct+"%";
  document.getElementById("results-title").textContent = pct>=80 ? "Excellent work!" : pct>=60 ? "Good progress" : "Keep practicing";
  document.getElementById("results-sub").textContent = `${correctCount} of ${total} correct${unanswered>0?` · ${unanswered} skipped`:""}`;
  document.getElementById("rstat-correct").textContent = correctCount;
  document.getElementById("rstat-wrong").textContent = wrongCount + unanswered;
  const m = Math.floor(elapsed/60000), s = Math.floor(elapsed/1000)%60;
  document.getElementById("rstat-time").textContent = `${m}:${String(s).padStart(2,"0")}`;

  window._lastResultsState = state;
  renderResultsBySession();
  renderResultsList("all");
  document.querySelectorAll(".rf-btn").forEach(b=>b.classList.toggle("active", b.dataset.filter==="all"));

  const wrongFlaggedIds = state.ids.filter(id=>{
    const r = state.records[id];
    return r.flagged || (r.answered && !r.correct) || !r.answered;
  });
  const retryBtn = document.getElementById("btn-retry-wrong");
  if(wrongFlaggedIds.length>0){
    retryBtn.style.display="block";
    retryBtn.textContent = `Practice Only Wrong & Flagged (${wrongFlaggedIds.length})`;
    retryBtn.onclick = ()=>{ startQuiz(orderIdsBySession(wrongFlaggedIds), "study"); };
  } else {
    retryBtn.style.display="none";
  }

  clearActive();
  showScreen("screen-results");
}

function renderResultsBySession(){
  const wrap = document.getElementById("results-by-session");
  const list = document.getElementById("rbs-list");
  const bySession = {};
  state.ids.forEach(id=>{
    const s = qById(id).session;
    const rec = state.records[id];
    bySession[s] = bySession[s] || { total:0, correct:0 };
    bySession[s].total++;
    if(rec.correct) bySession[s].correct++;
  });
  const sessions = Object.keys(bySession).map(Number).sort((a,b)=>a-b);
  if(sessions.length<2){ wrap.style.display="none"; return; }

  wrap.style.display = "block";
  list.innerHTML = "";
  sessions.forEach(s=>{
    const { total, correct } = bySession[s];
    const pct = total>0 ? Math.round((correct/total)*100) : 0;
    const row = document.createElement("div");
    row.className = "rbs-row";
    row.innerHTML = `
      <div class="rbs-row-top">
        <span class="rbs-name">S${s} · ${SESSION_TITLES[s]||""}</span>
        <span class="rbs-frac">${correct}/${total} · ${pct}%</span>
      </div>
      <div class="rbs-bar-track"><div class="rbs-bar-fill ${pct<60?'rbs-weak':''}" style="width:${pct}%"></div></div>
    `;
    list.appendChild(row);
  });
}

function renderResultsList(filter){
  const list = document.getElementById("results-list");
  list.innerHTML = "";
  const s = window._lastResultsState;
  s.ids.forEach(id=>{
    const rec = s.records[id];
    const q = qById(id);
    if(filter==="wrong" && (rec.correct || !rec.answered)) return;
    if(filter==="flagged" && !rec.flagged) return;

    const item = document.createElement("div");
    item.className = "result-item";
    const badge = rec.answered ? (rec.correct ? `<span class="ri-badge ok">Correct</span>` : `<span class="ri-badge bad">Wrong</span>`) : `<span class="ri-badge bad">Skipped</span>`;
    let optsHtml = "";
    q.options.forEach((opt,i)=>{
      const isCorrect = q.correct.includes(i);
      const picked = rec.selected.includes(i);
      let cls = "ri-opt";
      if(isCorrect) cls += " ri-correct";
      else if(picked) cls += " ri-picked-wrong";
      optsHtml += `<div class="${cls}">${LETTERS[i]}. ${escapeHtml(opt)}${isCorrect?" ✓":(picked?" ✗":"")}</div>`;
    });
    item.innerHTML = `${badge}<div class="ri-q">${escapeHtml(q.q)}</div>${optsHtml}`;
    list.appendChild(item);
  });
  if(list.children.length===0){
    list.innerHTML = `<div style="color:var(--muted);text-align:center;padding:20px;">Nothing here.</div>`;
  }
}

document.querySelectorAll(".rf-btn").forEach(btn=>{
  btn.addEventListener("click", ()=>{
    document.querySelectorAll(".rf-btn").forEach(b=>b.classList.remove("active"));
    btn.classList.add("active");
    renderResultsList(btn.dataset.filter);
  });
});

document.getElementById("btn-back-home").addEventListener("click", ()=>{
  buildHome();
  showScreen("screen-home");
});

// ============ INIT ============
buildHome();
showScreen("screen-home");

})();
