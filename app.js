/* ===== 설정 ===== */
const SUPABASE_URL="https://btrbzwbzljuejwtqkzho.supabase.co";
const SUPABASE_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0cmJ6d2J6bGp1ZWp3dHFremhvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc1NTU5MDIsImV4cCI6MjEwMzEzMTkwMn0.f34uxPemdGSKjHUoc1G4ibEo7tXMQUzGG0ykpx0NgiQ";
const SHEET_CSV="https://docs.google.com/spreadsheets/d/e/2PACX-1vREbCOidG_f7JAd2uBAofsV0YARd1RSJS_cA8eHu3PPfNCip9QF7aAAUPDzWMMVKKDB85gC-fugHsqV/pub?output=csv";
const BADGE="assets/badge-naeng.webp";
const BADGES={
  "전국|빵집":"assets/badge-jeonguk-bbang.webp",
  "서울|족발":"assets/badge-seoul-jokbal.webp",
  "서울|순댓국":"assets/badge-seoul-sundae.webp",
  "서울|평양냉면":"assets/badge-seoul-naeng.webp",
  "서울|떡볶이":"assets/badge-seoul-tteok.webp",
  "대구|떡볶이":"assets/badge-daegu-tteok.webp",
  "대구|치킨":"assets/badge-daegu-chicken.webp",
  "제주|김밥":"assets/badge-jeju-gimbap.webp",
  "수원|갈비":"assets/badge-suwon-galbi.webp",
  "서울|떡":"assets/badge-seoul_tteokjip.webp",
  "인천|짬뽕":"assets/badge-incheon_jjamppong.webp",
  "인천|닭강정":"assets/badge-incheon_gangjeong.webp",
  "전주|콩나물국밥":"assets/badge-jeonju_kongnamul.webp"
};
function badgeFor(region,cat){ return BADGES[region+"|"+cat]||"assets/badge-back.webp"; }
// 각 뱃지 코인이 캔버스를 채우는 비율 (측정값) — 이걸로 시각 크기 통일
const COIN_RATIO={"badge-jeonguk-bbang":0.556,"badge-seoul-jokbal":0.55,"badge-seoul-sundae":0.681,"badge-seoul-naeng":0.575,"badge-seoul-tteok":0.65,"badge-daegu-tteok":0.681,"badge-daegu-chicken":0.669,"badge-jeju-gimbap":0.681,"badge-suwon-galbi":0.662,"badge-back":0.675,"badge-seoul_tteokjip":0.639,"badge-incheon_jjamppong":0.639,"badge-incheon_gangjeong":0.688,"badge-jeonju_kongnamul":0.666};
function badgeBgOf(src,frac){ const key=src.replace("assets/","").replace(/\.(png|webp)$/,""); const r=COIN_RATIO[key]||0.62; const size=((frac||0.92)/r*100).toFixed(1); return `url('${src}') center/${size}% auto no-repeat`; }
function badgeBg(region,cat,frac){ return badgeBgOf(badgeFor(region,cat),frac); }
const BADGE_BACK="assets/badge-back.webp";
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const LS={get:k=>{try{return localStorage.getItem(k);}catch(e){return null;}},set:(k,v)=>{try{localStorage.setItem(k,v);}catch(e){}},del:k=>{try{localStorage.removeItem(k);}catch(e){}}};

const KAKAO_JS_KEY="e68a8c03892662422fdb6e65fab25bf4"; // 카카오맵 JavaScript 키(공개용, 콘솔에 등록된 도메인에서만 동작)

/* ===== 방문 통계 (Microsoft Clarity · 실제 사이트에서만) =====
   화면을 녹화하므로 ① 로그인 직후 주소의 인증 정보가 지워진 뒤에 시작 ② 인증 사진은 blob 주소로만 표시(photoUrl) ③ 개인 화면은 data-clarity-mask */
const CLARITY_ID="1001s2784bb";
function startStats(){
  if(!CLARITY_ID||location.hostname!=="samdae.zip"||window.clarity) return;
  if(/access_token|refresh_token|[?&#]code=/.test(location.href)) history.replaceState(null,"",location.pathname);
  window.clarity=function(){ (window.clarity.q=window.clarity.q||[]).push(arguments); };
  const t=document.createElement("script"); t.async=true; t.src="https://www.clarity.ms/tag/"+CLARITY_ID; document.head.appendChild(t);
}
function track(name){ try{ if(window.clarity) window.clarity("event",name); }catch(e){} }

/* ===== 상태 ===== */
const state={ screen:"home", region:null, curListId:null, lists:{}, order:[], regions:[], votes:{}, loaded:false, stamp:false, certRegion:"전체", expanded:{}, comments:{}, commentErr:{}, myLikes:{}, places:{}, mapOpen:{}, shots:{}, userShots:{}, photoHome:{admin:false,todo:0,photos:[]}, offer:null, review:null, myPub:undefined, pub:null, pubHandle:null, form:null };
let myVotes={}; // { listId: [candId,...] } — 카테고리당 최대 3곳, 로그인 시 서버(user_votes)에서 로드
let myLockAt={}; // { candId: 투표시각(ms) } — 7일 변경 잠금 계산용
const MAX_PICKS=3;
const LOCK_DAYS=7;      // 투표 후 이 기간 동안 해당 표 변경 불가(서버 RPC에서도 동일 강제)
const picksOf=lid=>myVotes[lid]||[];
function lockLeftMs(id){ const t=myLockAt[id]; if(!t) return 0; return Math.max(0, t+LOCK_DAYS*864e5 - Date.now()); }
function lockDaysLeft(id){ return Math.ceil(lockLeftMs(id)/864e5); }
let session=null; let guest=(LS.get("sdj_guest")==="1");
function currentUser(){
  if(session){ const u=session.user, m=u.user_metadata||{}, a=u.app_metadata||{};
    return {provider:a.provider||"kakao", name:(m.name||m.nickname||m.full_name||u.email||"사용자"), id:u.id}; }
  if(guest) return {provider:"guest", name:"게스트", guest:true};
  return null;
}
async function loadMyVotes(){
  if(!session){ myVotes={}; myLockAt={}; return; }
  try{
    const {data,error}=await db.from("user_votes").select("list_id,candidate_id,updated_at"); if(error) throw error;
    const mv={}, ml={};
    (data||[]).forEach(r=>{ (mv[r.list_id]=mv[r.list_id]||[]).push(r.candidate_id); if(r.updated_at) ml[r.candidate_id]=new Date(r.updated_at).getTime(); });
    myVotes=mv; myLockAt=ml;
  }catch(e){ console.warn("[삼대집] 내 표 로드 실패:", e.message); }   // 실패 시 기존 값 유지
}
function photos(){ try{ return JSON.parse(LS.get("sdj_photos")||"{}"); }catch(e){ return {}; } }
// 사진 원본(data:)을 화면 코드에 넣지 않고 이 탭에서만 열리는 blob 주소로 바꿔 표시 → 방문 통계에 사진이 섞이지 않음
const blobUrls={};
function photoUrl(d){ if(!/^data:/.test(d||"")) return ""; if(blobUrls[d]) return blobUrls[d];
  try{ const [h,b]=d.split(","), bin=atob(b), a=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) a[i]=bin.charCodeAt(i); return blobUrls[d]=URL.createObjectURL(new Blob([a],{type:(h.match(/data:([^;]+)/)||[])[1]||"image/jpeg"})); }catch(e){ return ""; } }
function setPhotos(o){ LS.set("sdj_photos", JSON.stringify(o)); }
function isCertified(id){ return !!photos()[id]; }
function certCount(){ return Object.keys(photos()).length; }

/* ===== CSV 파싱 ===== */
function splitCsvLine(line){ const out=[]; let cur="",q=false; for(let i=0;i<line.length;i++){ const ch=line[i];
  if(q){ if(ch=='"'){ if(line[i+1]=='"'){cur+='"';i++;} else q=false; } else cur+=ch; }
  else { if(ch=='"')q=true; else if(ch==','){ out.push(cur); cur=""; } else cur+=ch; } } out.push(cur); return out; }
function parseCSV(text){ const lines=text.replace(/\r/g,"").split("\n").filter(l=>l.trim().length);
  const head=splitCsvLine(lines[0]).map(h=>h.trim());
  return lines.slice(1).map(l=>{ const c=splitCsvLine(l); const o={}; head.forEach((h,i)=>o[h]=(c[i]||"").trim()); return o; }); }
function buildLists(rows){
  const lists={}, order=[], regions=[], rseen={};
  rows.forEach(r=>{ if(!r.list||!r.id) return;
    if(!lists[r.list]){ lists[r.list]={id:r.list,region:r.region||"",category:r.category||"",title:r.list||((r.region||"")+" "+(r.category||"")).trim(),cands:[]}; order.push(r.list);
      if(!rseen[r.region]){ rseen[r.region]=1; regions.push(r.region); } }
    lists[r.list].cands.push({id:r.id,name:r.name||r.id,district:r.district||"",blurb:r.blurb||"",signature:r.signature||"",order:parseInt(r.order)||999});
  });
  Object.values(lists).forEach(L=>L.cands.sort((a,b)=>a.order-b.order));
  return {lists,order,regions};
}

/* ===== 로드 ===== */
async function fetchSheet(){ const res=await fetch(SHEET_CSV,window.AbortSignal&&AbortSignal.timeout?{signal:AbortSignal.timeout(12000)}:{}); if(!res.ok) throw new Error("sheet "+res.status); return (t=>{ const r=parseCSV(t); if(!r.some(x=>x.list&&x.id)) throw new Error("sheet empty"); LS.set("sdj_sheet",t); return r; })(await res.text()); }
async function fetchVotes(){ const {data,error}=await db.from("vote_counts").select("id,count"); if(error) throw error; const m={}; (data||[]).forEach(r=>m[r.id]=r.count); return m; }
async function load(){
  try{ const {data}=await db.auth.getSession(); session=data.session||null; }catch(e){}
  startStats();
  db.auth.onAuthStateChange((_e,s)=>{ session=s; setTimeout(async ()=>{ await Promise.all([loadMyVotes(),loadMyPub(),loadPhotoHome()]); if(!isTyping()) render(); },0); });  // 콜백 안에서 db 호출을 기다리면 인증 잠금과 교착될 수 있음
  const userP=loadUserShots();
  const shotsP=fetch("photos.json").then(r=>r.ok?r.json():{}).catch(()=>({}));
  const placesP=fetch("places.json").then(r=>r.ok?r.json():{}).catch(()=>({}));
  let rows;
  try{ rows=await fetchSheet(); }
  catch(e){ console.warn("[삼대집] 시트 로드 실패:", e.message); const old=LS.get("sdj_sheet");
    if(!old){ state.loadErr=true; render(); hideSplash(); return; }
    rows=parseCSV(old); }   // 마지막으로 받은 목록 사용
  let votes={}; try{ votes=await fetchVotes(); }catch(e){ console.warn("[삼대집] 표 로드 실패:", e.message); toast("서버 연결이 불안정해요. 표 수가 정확하지 않을 수 있어요"); }
  await Promise.all([loadMyVotes(),loadMyPub(),loadPhotoHome()]); state.userShots=await userP; state.places=await placesP; state.shots=await shotsP;
  const b=buildLists(rows); state.lists=b.lists; state.order=b.order; state.regions=b.regions; state.votes=votes;
  if(!state.region) state.region=b.regions[0]||null;
  if(!state.curListId) state.curListId=b.order[0]||null;
  state.loaded=true; saveDone(); routeFromUrl(); render(); hideSplash();
}
function hideSplash(){ const s=document.getElementById("splash"); if(s){ s.style.opacity=0; setTimeout(()=>{ if(s.parentNode) s.remove(); },550); } }
setTimeout(hideSplash, 5000); // 안전장치
async function refreshVotes(){ state.votes=await fetchVotes(); render(); }

/* ===== 파생 ===== */
const vote=id=>state.votes[id]||0;                       // 실제 표(서버 vote_counts)
function listsInRegion(rg){ return state.order.filter(id=>state.lists[id].region===rg); }
// 실제 표 순. 동점이거나 표가 없으면 에디터 순서(cands는 order순으로 정렬돼 있음)
function candsRanked(listId){ const L=state.lists[listId]; if(!L) return []; return [...L.cands].map(c=>({...c,v:vote(c.id)})).sort((a,b)=>b.v-a.v); }
function listTotal(listId){ const L=state.lists[listId]; return L? L.cands.reduce((a,c)=>a+vote(c.id),0):0; }
function top3(listId){ return candsRanked(listId).slice(0,3); }
// 성지순례 대상 3곳. 한 번 완주한 목록은 그때의 3곳으로 고정 → 이후 순위가 바뀌어도 완주가 풀리지 않음
function doneMap(){ try{ return JSON.parse(LS.get("sdj_done")||"{}"); }catch(e){ return {}; } }
function certTop(listId){ const d=doneMap()[listId], rk=candsRanked(listId); const t=d?rk.filter(c=>d.includes(c.id)):[]; return t.length===3?t:rk.slice(0,3); }
function allCertified(listId){ const t=certTop(listId); return t.length===3 && t.every(s=>isCertified(s.id)); }
function saveDone(){ const m=doneMap(); let ch=false;
  state.order.forEach(id=>{ if(m[id]) return; const ok=[top3(id),state.lists[id].cands.slice(0,3)].find(t=>t.length===3&&t.every(c=>isCertified(c.id))); if(ok){ m[id]=ok.map(c=>c.id); ch=true; } });
  if(ch) LS.set("sdj_done",JSON.stringify(m)); }

/* ===== 투표 (카테고리당 최대 3곳 선택 · 토글) ===== */
let busy=false;
async function castVote(listId,id){
  if(busy) return;
  if(!session){ toast("카카오로 로그인하고 투표하세요"); go("me"); return; }
  const picks=picksOf(listId); const has=picks.includes(id);
  if(has){
    // 이미 준 표를 회수/변경하려는 경우 — 7일 잠금 확인
    if(lockLeftMs(id)>0){ toast("투표 후 "+LOCK_DAYS+"일간 변경할 수 없어요 · D-"+lockDaysLeft(id)); return; }
  }else{
    if(picks.length>=MAX_PICKS){ toast("최대 3곳까지 선택할 수 있어요"); return; }
    if(!confirm("이 집에 투표하면 "+LOCK_DAYS+"일 동안 표를 변경(취소)할 수 없어요.\n신중히 선택해주세요. 계속할까요?")) return;
  }
  busy=true; const adding=!has; const prev={votes:vote(id),lock:myLockAt[id]};   // 실패 시 되돌리기용
  if(has){ state.votes[id]=Math.max(0,vote(id)-1); myVotes[listId]=picks.filter(x=>x!==id); delete myLockAt[id]; }
  else{ state.votes[id]=vote(id)+1; myVotes[listId]=[...picks,id]; myLockAt[id]=Date.now(); }
  if(navigator.vibrate)navigator.vibrate(adding?[8,26,12]:16);
  render();                       // animEnter=false → 화면 깜빡임 없음
  if(adding) popVote(id);         // 방금 누른 버튼만 팝
  let fail="";
  try{
    const {data,error}=await db.rpc("toggle_vote",{p_list:listId,p_candidate:id}); if(error) throw error;
    if(data&&data.status==="locked") fail="투표 후 "+LOCK_DAYS+"일간 변경할 수 없어요";
    else if(data&&data.status==="max") fail="최대 3곳까지 선택할 수 있어요";
  }catch(e){ console.error(e); fail=(adding?"투표가":"취소가")+" 저장되지 않았어요. 잠시 후 다시 시도해주세요"; }
  if(fail){
    state.votes[id]=prev.votes; myVotes[listId]=picks; if(prev.lock) myLockAt[id]=prev.lock; else delete myLockAt[id];
    render(); toast(fail); busy=false; await refreshAll(); return;
  }
  busy=false; if(adding){ track("vote"); if(picksOf(listId).length===MAX_PICKS) track("vote_3"); }
  if(adding&&picksOf(listId).length===MAX_PICKS) setTimeout(()=>{ const d=document.getElementById("pickDone"); if(d) d.scrollIntoView({behavior:"smooth",block:"center"}); },450);   // 3곳 완성 → 공유 안내로 이동
  try{ state.votes=await fetchVotes(); }catch(e){}   // 서버 최신값 조용히 반영(재렌더 X → 애니메이션 안 끊김)
}
async function refreshAll(){ try{ state.votes=await fetchVotes(); }catch(e){} await loadMyVotes(); render(); }

/* ===== 사진 인증 (EXIF 촬영일) ===== */
let pickTarget=null;
const picker=document.getElementById("picker");
function openCert(id){ pickTarget=id; picker.value=""; picker.click(); }
async function exifDate(file){
  try{
    const buf=await file.slice(0,256*1024).arrayBuffer(); const dv=new DataView(buf);
    if(dv.getUint16(0)!==0xFFD8) return null; let off=2;
    while(off<dv.byteLength-4){ const marker=dv.getUint16(off);
      if(marker===0xFFE1){ const s=off+4; if(dv.getUint32(s)!==0x45786966) return null;
        const tiff=s+6; const little=dv.getUint16(tiff)===0x4949; const g16=o=>dv.getUint16(o,little),g32=o=>dv.getUint32(o,little);
        const ifd0=tiff+g32(tiff+4); let exifIFD=0,n=g16(ifd0);
        for(let i=0;i<n;i++){ const e=ifd0+2+i*12; if(g16(e)===0x8769){ exifIFD=tiff+g32(e+8); break; } }
        if(!exifIFD) return null; n=g16(exifIFD);
        for(let i=0;i<n;i++){ const e=exifIFD+2+i*12; const tag=g16(e);
          if(tag===0x9003||tag===0x9004){ const cnt=g32(e+4); const vo=cnt>4?tiff+g32(e+8):e+8; let str="";
            for(let c=0;c<cnt-1;c++) str+=String.fromCharCode(dv.getUint8(vo+c));
            const m=str.match(/(\d{4}):(\d{2}):(\d{2})/); if(m) return new Date(+m[1],+m[2]-1,+m[3]); } }
        return null; }
      if((marker&0xFF00)!==0xFF00) break; const size=dv.getUint16(off+2); if(size<2) break; off+=2+size; }
  }catch(e){} return null;
}
picker.addEventListener("change", async (e)=>{
  const f=e.target.files[0]; if(!f||!pickTarget) return;
  const wasComplete=allCertified(state.curListId);
  const ex=await exifDate(f); const d=ex||(f.lastModified? new Date(f.lastModified): new Date());
  const dateStr=d.toLocaleDateString("ko-KR",{year:"2-digit",month:"2-digit",day:"2-digit"});
  const rd=new FileReader();
  rd.onload=(ev)=>{ const img=new Image(); img.onload=()=>{
    const max=720; let{width:w,height:h}=img;
    if(w>h&&w>max){h=h*max/w;w=max;} else if(h>max){w=w*max/h;h=max;}
    const cv=document.createElement("canvas"); cv.width=w; cv.height=h; cv.getContext("2d").drawImage(img,0,0,w,h);
    const url=cv.toDataURL("image/jpeg",0.72);
    const p=photos(); p[pickTarget]={photo:url,date:dateStr,src:ex?"exif":"file"}; setPhotos(p); saveDone();
    if(session&&!sentPhoto(pickTarget)){ const k=Math.min(1,1080/Math.max(img.width,img.height)), big=document.createElement("canvas"), id=pickTarget; big.width=Math.round(img.width*k); big.height=Math.round(img.height*k); big.getContext("2d").drawImage(img,0,0,big.width,big.height); offerBlob=null; big.toBlob(b=>{ if(b) offerBlob={id,blob:b}; },"image/jpeg",0.84);
      state.offer={id,name:(state.myPub&&state.myPub.nickname)||"",ok:false,err:""}; }   // 다시 그리면서 사진의 위치 정보(EXIF)는 빠짐
    pickTarget=null; if(navigator.vibrate)navigator.vibrate(40);
    if(!wasComplete && allCertified(state.curListId)){ state.stamp=true; if(navigator.vibrate)navigator.vibrate([0,55,60,130]); }
    toast((ex?"📷 촬영일 ":"🗓 ")+dateStr+" 방문으로 인증됐어요"); render();
  }; img.src=ev.target.result; };
  rd.readAsDataURL(f);
});

/* ===== 라우팅 ===== */
// 목록별 주소(samdae.zip/슬러그). 새 목록을 추가하면 여기에 넣고 build-pages.py를 다시 실행 (슬러그는 공개된 주소라 바꾸지 말 것)
const SLUGS={
  "전국|빵집":"jeonguk-bbang",
  "서울|족발":"seoul-jokbal",
  "서울|순댓국":"seoul-sundaeguk",
  "서울|평양냉면":"seoul-naengmyeon",
  "서울|떡볶이":"seoul-tteokbokki",
  "서울|떡":"seoul-tteok",
  "대구|떡볶이":"daegu-tteokbokki",
  "대구|치킨":"daegu-chicken",
  "제주|김밥":"jeju-gimbap",
  "수원|갈비":"suwon-galbi",
  "인천|짬뽕":"incheon-jjamppong",
  "인천|닭강정":"incheon-dakgangjeong",
  "전주|콩나물국밥":"jeonju-kongnamul-gukbap"
};
const HOME_TITLE="삼대집 — 집단지성으로 정하는 한국의 3대 맛집";
function pathOf(listId){ const L=state.lists[listId], s=L&&SLUGS[L.region+"|"+L.category]; return s?"/"+s:"/"; }
function pathNow(){ return state.screen==="list"?pathOf(state.curListId):state.screen==="pick"?"/@"+state.pubHandle:"/"; }
function syncTitle(){ const L=state.screen==="list"&&state.lists[state.curListId], d=state.screen==="pick"&&state.pub&&state.pub.data;
  document.title=L?L.title+" 맛집 투표 | 삼대집":d?d.nickname+"님의 3대 맛집 | 삼대집":HOME_TITLE; }
const hist=()=>({screen:state.screen,listId:state.curListId,handle:state.pubHandle});
function go(screen){
  state.screen=screen; const h=history.state;
  if(state.loaded&&!(h&&h.screen===screen&&h.listId===state.curListId&&(screen!=="pick"||h.handle===state.pubHandle))) history.pushState(hist(),"",pathNow());
  syncTitle(); animEnter=true; window.scrollTo(0,0); render();
}
// 처음 열었을 때: /슬러그면 그 목록, /@아이디면 그 사람의 픽을 바로 보여줌
function routeFromUrl(){
  const p=location.pathname.replace(/\/+$/,"")||"/"; const id=p==="/"?null:state.order.find(l=>pathOf(l)===p);
  if(id&&state.screen==="home"){ state.screen="list"; state.curListId=id; state.region=state.lists[id].region; }
  let at=null; try{ at=decodeURIComponent(p).match(/^\/@([^\/]+)$/); }catch(e){}
  if(at&&state.screen==="home"){ state.screen="pick"; state.pubHandle=at[1].toLowerCase(); loadPub(state.pubHandle); }
  history.replaceState(hist(),""); syncTitle();
}
window.addEventListener("popstate",e=>{ if(!e.state||!state.loaded) return; state.screen=e.state.screen; state.curListId=e.state.listId; state.stamp=false; state.offer=null; if(state.screen==="review"&&!state.review) openReview();
  if(state.screen==="pick"&&(state.pubHandle!==e.state.handle||!state.pub)){ state.pubHandle=e.state.handle; loadPub(state.pubHandle); }
  syncTitle(); animEnter=true; window.scrollTo(0,0); render(); });
async function shareList(listId){
  track("share_list");
  const L=state.lists[listId], url=location.origin+pathOf(listId), text=L.title+", 어디가 진짜일까요? 직접 투표해보세요";
  try{
    if(navigator.share) await navigator.share({title:L.title+" | 삼대집",text,url});
    else { await navigator.clipboard.writeText(url); toast("링크를 복사했어요"); }
  }catch(e){ if(e&&e.name!=="AbortError") prompt("아래 주소를 복사해 공유하세요",url); }
}
function pickRegion(id){ state.region=id; render(); }
function pickCertRegion(r){ state.certRegion=r; render(); }
function toggleExpand(id){ state.expanded[id]=!state.expanded[id]; if(state.expanded[id]&&!state.comments[id]) loadComments(id); render(); }
async function loadComments(spotId){
  try{
    const {data,error}=await db.from("comments").select("id,nickname,text,likes,created_at").eq("spot_id",spotId).order("likes",{ascending:false}).order("created_at",{ascending:false}).limit(30);
    if(error) throw error;
    state.comments[spotId]=data||[]; delete state.commentErr[spotId];
    if(session){ const {data:ml,error:e2}=await db.from("comment_likes").select("comment_id"); if(!e2){ state.myLikes={}; (ml||[]).forEach(r=>state.myLikes[r.comment_id]=true); } }
  }catch(e){ console.warn(e); state.commentErr[spotId]=true; }
  render();
}
let sendingComment=false;
async function addComment(spotId){
  if(!session){ toast("카카오 로그인하고 한줄평 남겨요"); go("me"); return; }
  const el=document.getElementById("ci_"+spotId); const t=el?el.value.trim():""; if(!t||sendingComment) return;
  sendingComment=true;
  try{ const {error}=await db.rpc("add_comment",{p_spot:spotId,p_text:t,p_nick:(currentUser()||{}).name||"익명"}); if(error) throw error; }
  catch(e){ console.error(e); toast("한줄평이 저장되지 않았어요. 잠시 후 다시 시도해주세요");
    const cur=document.getElementById("ci_"+spotId); if(cur&&!cur.value) cur.value=t; return; }   // 쓴 글은 지우지 않음
  finally{ sendingComment=false; }
  await loadComments(spotId);
}
async function likeComment(cid,spotId){
  if(!session){ toast("로그인하고 좋아요를 눌러요"); go("me"); return; }
  try{ const {error}=await db.rpc("toggle_comment_like",{c_id:cid}); if(error) throw error; }catch(e){ console.error(e); toast("좋아요가 저장되지 않았어요"); return; }
  await loadComments(spotId);
}
function commentsHtml(spotId){
  const list=state.comments[spotId];
  if(!list&&state.commentErr[spotId]) return `<div style="font:500 11.5px/1.5 Pretendard;color:rgba(10,10,10,.35);padding:8px 2px">한줄평을 불러오지 못했어요. <button onclick="loadComments('${spotId}')" style="border:none;background:none;padding:0;font:700 11.5px/1.5 Pretendard;color:#f53d0c;cursor:pointer">다시 시도</button></div>`;
  if(!list) return `<div style="font:500 11.5px/1.5 Pretendard;color:rgba(10,10,10,.35);padding:6px 2px">불러오는 중…</div>`;
  if(list.length===0) return `<div style="font:500 11.5px/1.5 Pretendard;color:rgba(10,10,10,.35);padding:8px 2px">아직 한줄평이 없어요. 첫 한줄평을 남겨보세요 ✍️</div>`;
  return list.map(c=>{ const liked=!!state.myLikes[c.id];
    return `<div style="display:flex;gap:10px;align-items:flex-start;padding:9px 2px;border-top:1px solid rgba(10,10,10,.06)">
      <div style="flex:1;min-width:0">
        <div style="font:700 11px/1.3 Pretendard;color:rgba(10,10,10,.5)">${esc(c.nickname||"익명")}</div>
        <div style="font:500 12.5px/1.5 Pretendard;color:#0a0a0a;margin-top:2px;word-break:break-word">${esc(c.text)}</div>
      </div>
      <button onclick="likeComment(${c.id},'${spotId}')" style="flex:none;display:flex;flex-direction:column;align-items:center;gap:1px;border:none;background:none;cursor:pointer;color:${liked?"#f53d0c":"rgba(10,10,10,.4)"};min-width:24px">
        <span style="font:400 16px/1 Pretendard">${liked?"♥":"♡"}</span>
        <span style="font:700 10px/1 Pretendard">${c.likes}</span>
      </button>
    </div>`;
  }).join("");
}
function openList(listId){ state.curListId=listId; go("list"); }
function openDetail(listId){ state.curListId=listId; go("detail"); try{ ensureH2C().catch(()=>{}); }catch(e){} }

/* ===== 렌더 ===== */
const isTyping=()=>(state.screen==="pickedit"||state.offer)&&/^(INPUT|TEXTAREA)$/.test((document.activeElement||{}).tagName||"");   // 입력 중에 다시 그리면 키보드가 닫힘
const esc=s=>(s==null?"":String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"));
let animEnter=false; // 화면 '전환' 시에만 진입 애니메이션 (투표·새로고침 땐 깜빡임 방지)
const ea=(name,dur)=>animEnter?`animation:${name} ${dur} ease both`:"";
// 가게 사진: photos.json(add-photos.py가 생성) {가게id:{f:파일,c:출처,u:출처 링크,k:1이면 변경 금지(공공누리 3유형, r=원본 비율)}}
const shotOf=id=>{ const u=state.userShots[id]; return u?{f:PHOTO_URL(u.id),c:u.nick,i:u.id}:state.shots[id]||null; };   // 승인된 이용자 사진이 우선
const creditOf=p=>p.i?`<span style="position:absolute;left:8px;bottom:8px;max-width:80%;background:rgba(0,0,0,.55);color:#fff;border-radius:6px;padding:4px 7px;font:500 10px/1.2 Pretendard">사진 ${esc(p.c)}<button onclick="event.stopPropagation();reportPhoto('${p.i}')" style="border:none;background:none;color:rgba(255,255,255,.75);font:500 10px/1.2 Pretendard;cursor:pointer;padding:4px 2px 4px 9px;margin:-4px 0">신고</button></span>`:p.c?`<${p.u?`a href="${esc(p.u)}" target="_blank" rel="noopener" onclick="event.stopPropagation()"`:"span"} style="position:absolute;left:8px;bottom:8px;max-width:70%;background:rgba(0,0,0,.55);color:#fff;border-radius:6px;padding:4px 7px;font:500 10px/1.2 Pretendard;text-decoration:none">사진 ${esc(p.c)}</${p.u?"a":"span"}>`:"";
const shotImg=(p,alt,css)=>`<img src="${esc(p.f)}" alt="${esc(alt)}" loading="lazy" decoding="async"${p.i?' crossorigin="anonymous"':""} onerror="this.parentNode.style.display='none'" style="display:block;width:100%;height:100%;object-fit:${p.k?"contain":"cover"};${css||""}">`;
const thumb=(id,name,size)=>{ const p=shotOf(id); return p?`<div style="flex:none;width:${size}px;height:${size}px;border-radius:12px;overflow:hidden;background:#eceae5">${shotImg(p,name)}</div>`:""; };
// 작은 사진들의 출처 모음
const credits=cs=>{ const m={}; cs.forEach(c=>{ const p=shotOf(c.id); if(p&&p.c) m[p.c]=p.u; }); const k=Object.keys(m); return k.length?`<div style="font:500 10.5px/1.5 Pretendard;color:rgba(10,10,10,.45);margin:8px 0">사진 ${k.map(n=>m[n]?`<a href="${esc(m[n])}" target="_blank" rel="noopener" style="color:inherit">${esc(n)}</a>`:esc(n)).join(", ")}</div>`:""; };
function popVote(id){ requestAnimationFrame(()=>{ let b; try{ b=document.querySelector('[data-vote="'+CSS.escape(id)+'"]'); }catch(e){} if(b){ b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); } }); }
function render(){
  const app=document.getElementById("app"); let html="";
  if(state.loadErr&&state.screen!=="me") html=`<div style="min-height:80vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;font:600 13px/1.6 Pretendard;color:rgba(10,10,10,.5)">목록을 불러오지 못했어요<button onclick="location.reload()" style="border:none;cursor:pointer;background:#0a0a0a;color:#fff;border-radius:99px;padding:13px 20px;font:700 13px/1 Pretendard">다시 시도</button></div>`;
  else if(!state.loaded&&state.screen!=="me") html=`<div style="min-height:80vh;display:flex;align-items:center;justify-content:center;font:600 13px/1.6 Pretendard;color:rgba(10,10,10,.4)">불러오는 중…</div>`;
  else if(state.screen==="home") html=viewHome();
  else if(state.screen==="list") html=viewList();
  else if(state.screen==="cert") html=viewCert();
  else if(state.screen==="detail") html=viewDetail();
  else if(state.screen==="me") html=viewMe();
  else if(state.screen==="pick") html=viewPick();
  else if(state.screen==="pickedit") html=viewPickEdit();
  else if(state.screen==="review") html=viewReview();
  else html=viewSoon();
  html+=navBar(); if(state.stamp) html+=stampOverlay(); else if(state.offer) html+=offerSheet();
  app.innerHTML=html;
  app.style.background=(state.screen==="list"||state.screen==="detail")?"#fff":"#f3f1ec";
  animEnter=false; mountMap();
}

/* ---- 홈 ---- */
function viewHome(){
  const v=state.order.filter(id=>allCertified(id)).length; const rgLists=state.region?listsInRegion(state.region):[];
  // 가장 치열한 곳: 표가 있는 목록 중 3·4위 차이가 가장 작은 곳
  const race=rgLists.map(id=>({id,rk:candsRanked(id)})).filter(x=>x.rk.length>=4&&x.rk[2].v>0).sort((a,b)=>(a.rk[2].v-a.rk[3].v)-(b.rk[2].v-b.rk[3].v))[0];
  const hot=!!race, hotId=hot?race.id:null, rk=hot?race.rk:[], gap=hot?(rk[2].v-rk[3].v):0;
  return `
  <div style="padding:16px 0 104px;${ea('b3in','.32s')}">
    <div style="display:flex;align-items:flex-start;justify-content:space-between;padding:8px 20px 18px">
      <div style="min-width:0">
        <div style="display:flex;align-items:center;gap:10px"><img src="logo.png" alt="" width="30" height="30" decoding="async" style="width:30px;height:30px;border-radius:7px;display:block"><div style="width:98px;height:23px;background:url('assets/wordmark.webp') left center/98px auto no-repeat" role="img" aria-label="삼대집"></div></div>
        <div style="font:600 12.5px/1.45 Pretendard;color:rgba(10,10,10,.5);margin-top:11px;max-width:220px">집단지성으로 정하는 진짜 3대 맛집</div>
      </div>
      <div style="flex:none;display:flex;flex-direction:column;align-items:center;gap:6px">
        <div style="font:700 10px/1 Pretendard;letter-spacing:.06em;color:rgba(10,10,10,.45)">성지순례</div>
        <button onclick="go('cert')" style="width:46px;height:46px;border-radius:99px;border:none;background:rgba(10,10,10,.07);color:#0a0a0a;font:800 15px/1 Pretendard;cursor:pointer">${v}</button>
      </div>
    </div>
    <div style="display:flex;gap:6px;overflow-x:auto;padding:0 20px 16px">
      ${state.regions.map(r=>{const on=r===state.region;return `<button onclick="pickRegion('${r}')" style="flex:none;border:none;cursor:pointer;border-radius:99px;padding:9px 16px;font:700 13px/1 Pretendard;${on?"background:#0a0a0a;color:#fff":"background:rgba(10,10,10,.06);color:rgba(10,10,10,.55)"}">${esc(r)}</button>`;}).join("")}
    </div>
    ${rgLists.length?`<div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;padding:0 20px">${rgLists.map(id=>tileCard(id)).join("")}</div>`
      :`<div style="margin:12px 20px 0;background:rgba(10,10,10,.04);border-radius:20px;padding:30px 22px;text-align:center;font:600 13px/1.6 Pretendard;color:rgba(10,10,10,.5)">아직 이 지역 목록이 없어요.<br>후보지 제안으로 첫 3대를 만들어보세요.</div>`}
    ${hot?`<div style="padding:22px 20px 0">
      <div style="font:700 11px/1 Pretendard;letter-spacing:.16em;color:rgba(10,10,10,.4);margin-bottom:12px">순위 경쟁이 가장 치열한 곳</div>
      <div onclick="openList('${hotId}')" style="cursor:pointer;background:#0a0a0a;border-radius:22px;padding:18px 18px 16px;color:#fff">
        <div style="display:flex;align-items:center;gap:11px">
          <div style="font:800 13px/1 Pretendard;color:#f53d0c;letter-spacing:.1em">3위 ↔ 4위</div>
          <div style="flex:1;height:1px;background:rgba(255,255,255,.18)"></div>
          <div style="font:700 11.5px/1 Pretendard;color:#f53d0c">${gap?gap+"표 차":"동점"}</div>
        </div>
        <div style="font:500 11px/1.4 Pretendard;color:rgba(255,255,255,.6);margin-top:11px">${esc(state.lists[hotId].title)}</div>
        <div style="margin-top:11px;display:flex;flex-direction:column;gap:9px">
          <div style="display:flex;align-items:center;gap:9px">
            <div style="width:62px;flex:none;font:700 12px/1 Pretendard;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(rk[2].name)}</div>
            <div style="flex:1;height:9px;background:rgba(255,255,255,.14);border-radius:99px;overflow:hidden"><div style="height:100%;width:100%;background:#f53d0c;border-radius:99px"></div></div>
            <div style="width:30px;flex:none;text-align:right;font:800 12px/1 Pretendard;color:#fff">${rk[2].v}</div>
          </div>
          <div style="display:flex;align-items:center;gap:9px">
            <div style="width:62px;flex:none;font:700 12px/1 Pretendard;color:rgba(255,255,255,.7);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(rk[3].name)}</div>
            <div style="flex:1;height:9px;background:rgba(255,255,255,.14);border-radius:99px;overflow:hidden"><div style="height:100%;width:${Math.round(rk[3].v/(rk[2].v||1)*100)}%;background:rgba(255,255,255,.85);border-radius:99px;transition:width .5s"></div></div>
            <div style="width:30px;flex:none;text-align:right;font:800 12px/1 Pretendard;color:rgba(255,255,255,.7)">${rk[3].v}</div>
          </div>
        </div>
        <div style="font:500 11px/1.4 Pretendard;color:rgba(255,255,255,.5);margin-top:11px">${gap?(gap+1)+"표면":"한 표면"} 순위가 뒤집힙니다 ↗</div>
      </div></div>`:""}
  </div>`;
}
function tileCard(id){
  const L=state.lists[id]; const b=badgeFor(L.region,L.category);
  return `<a href="${pathOf(id)}" onclick="event.preventDefault();openList('${id}')" style="text-decoration:none;position:relative;cursor:pointer;height:158px;border-radius:20px;overflow:hidden;background:linear-gradient(160deg,#ff6a3d,#f53d0c);display:flex;flex-direction:column">
    <div style="position:absolute;right:-14px;top:48%;transform:translateY(-50%);width:120px;height:120px;background:${badgeBg(L.region,L.category,0.92)};filter:drop-shadow(0 6px 14px rgba(0,0,0,.28))"></div>
    <div style="position:relative;display:flex;align-items:flex-start;justify-content:space-between;padding:15px 15px 0">
      <div style="font:700 9.5px/1 Pretendard;letter-spacing:.14em;color:rgba(255,255,255,.9)">${esc(L.region)}</div>
      <div style="font:700 15px/1 Pretendard;color:#fff">↗</div></div>
    <div style="position:relative;margin-top:auto;padding:0 15px 15px">
      <div class="dp" style="font:800 20px/1.1 Pretendard;letter-spacing:-.03em;color:#fff">${esc(L.category)}</div>
      <div style="font:600 11px/1.4 Pretendard;color:rgba(255,255,255,.9);margin-top:3px">${L.cands.length}곳 후보 · ${listTotal(id)?listTotal(id).toLocaleString()+"표":"투표 전"}</div></div></a>`;
}

/* ---- 포장마차 스타일 제목(검은 박스 + 느림보고딕, 왼쪽 정렬) ---- */
function titleBoxes(title,fontSize,boxH,minW){
  fontSize=fontSize||30; boxH=boxH||52; minW=minW||44;
  const t=title||""; const i=t.indexOf("3대");
  const parts=(i>=0?[t.slice(0,i+2),t.slice(i+2)]:[t]).filter(p=>p.trim());
  const box=ch=>`<span style="display:inline-flex;align-items:center;justify-content:center;background:#0a0a0a;color:#fff;font-family:'SlowGothic',Pretendard,sans-serif;font-size:${fontSize}px;min-width:${minW}px;height:${boxH}px;padding:0 5px;border-radius:5px">${esc(ch)}</span>`;
  return `<div style="display:flex;flex-direction:column;gap:5px;align-items:flex-start">${parts.map(p=>`<div style="display:flex;flex-wrap:wrap;gap:5px">${p.split("").filter(ch=>ch.trim()).map(box).join("")}</div>`).join("")}</div>`;
}

/* ---- 위치·지도 (카카오맵) ---- */
// 시트에서 같은 id의 가게가 바뀌면 옛 위치를 쓰지 않도록 이름까지 확인
function placeOf(c){ const p=state.places[c.id]; return p&&p.s===c.name?p:null; }
function mapUrl(c){ const p=placeOf(c); return p?(p.k?"https://place.map.kakao.com/"+p.k:"https://map.kakao.com/link/map/"+encodeURIComponent(p.n)+","+p.y+","+p.x):"https://map.kakao.com/link/search/"+encodeURIComponent((c.district+" "+c.name).trim()); }
function routeUrl(c){ const p=placeOf(c); return p?"https://map.kakao.com/link/to/"+encodeURIComponent(p.n.replace(/,/g," "))+","+p.y+","+p.x:mapUrl(c); }
let kakaoP=null;
function ensureKakao(){ if(!kakaoP){ kakaoP=new Promise((res,rej)=>{ const s=document.createElement("script"); s.src="https://dapi.kakao.com/v2/maps/sdk.js?appkey="+KAKAO_JS_KEY+"&autoload=false"; s.onload=()=>{ try{ kakao.maps.load(res); }catch(e){ rej(e); } }; s.onerror=()=>rej(new Error("kakao map load fail")); document.head.appendChild(s); }); kakaoP.catch(()=>{ kakaoP=null; }); } return kakaoP; }
function toggleMap(listId){ state.mapOpen[listId]=!state.mapOpen[listId]; render(); }
let kmap=null; // {el,map,pins,listId,sig,info} — render()가 화면을 새로 그려도 지도는 다시 만들지 않고 옮겨 붙임
async function mountMap(){
  if(!document.getElementById("mapSlot")) return; const listId=state.curListId;
  try{ await ensureKakao(); }catch(e){ console.error(e); const sl=document.getElementById("mapSlot"); if(sl) sl.textContent="지도를 불러오지 못했어요. 닫았다가 다시 열어주세요"; return; }
  const slot=document.getElementById("mapSlot"); if(!slot||state.curListId!==listId) return;
  const K=kakao.maps, shops=candsRanked(listId).map((c,i)=>({c,rank:i+1,p:placeOf(c)})).filter(x=>x.p);
  if(!shops.length){ slot.textContent="아직 위치가 등록된 가게가 없어요"; return; }
  if(!kmap||!kmap.el.contains(slot.firstChild)) slot.textContent="";
  if(!kmap){ const el=document.createElement("div"); el.style.cssText="width:100%;height:100%"; slot.appendChild(el); kmap={el,map:new K.Map(el,{center:new K.LatLng(shops[0].p.y,shops[0].p.x),level:5}),pins:[],info:null}; }
  else slot.appendChild(kmap.el);
  kmap.map.relayout();
  const sig=listId+"|"+shops.map(x=>x.c.id).join(); if(kmap.sig===sig) return;
  kmap.pins.forEach(o=>o.setMap(null)); if(kmap.info){ kmap.info.setMap(null); kmap.info=null; }
  const b=new K.LatLngBounds();
  kmap.pins=shops.map(({c,rank,p})=>{ const pos=new K.LatLng(p.y,p.x); b.extend(pos);
    const el=document.createElement("button"); el.setAttribute("aria-label",rank+"위 "+c.name); el.onclick=()=>showPin(c,rank,pos);
    el.style.cssText="border:none;cursor:pointer;border-radius:99px;padding:0;display:block;box-shadow:0 2px 6px rgba(0,0,0,.35);"+(rank<=3?"width:34px;height:34px;background:#fff url('assets/medal/"+["gold","silver","bronze"][rank-1]+".webp') center/175% no-repeat":"width:24px;height:24px;background:#0a0a0a;color:#fff;font:800 12px/24px Pretendard,sans-serif;text-align:center");
    if(rank>3) el.textContent=rank;
    return new K.CustomOverlay({map:kmap.map,position:pos,content:el,yAnchor:.5,zIndex:20-rank,clickable:true}); });
  if(kmap.listId!==listId){ if(shops.length>1) kmap.map.setBounds(b,34,34,34,34); else { kmap.map.setLevel(4); kmap.map.setCenter(b.getSouthWest()); } }
  kmap.listId=listId; kmap.sig=sig;
}
function showPin(c,rank,pos){
  if(kmap.info) kmap.info.setMap(null);
  const d=document.createElement("div"); d.style.cssText="background:#fff;border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,.28);padding:10px 12px;margin-bottom:24px;white-space:nowrap;font:500 12px/1.4 Pretendard,sans-serif;color:#0a0a0a;text-align:left";
  const t=document.createElement("div"); t.style.cssText="font-weight:800;font-size:14px;margin-bottom:5px"; t.textContent=rank+"위 "+c.name; d.appendChild(t);
  [["지도 보기",mapUrl(c)],["길찾기",routeUrl(c)]].forEach(([n,u],i)=>{ const a=document.createElement("a"); a.href=u; a.target="_blank"; a.rel="noopener"; a.textContent=n; a.style.cssText="color:#f53d0c;font-weight:700;text-decoration:none;padding:4px 0;display:inline-block"+(i?";margin-left:14px":""); d.appendChild(a); });
  kmap.info=new kakao.maps.CustomOverlay({map:kmap.map,position:pos,content:d,yAnchor:1,zIndex:50,clickable:true}); kmap.map.panTo(pos);
}

/* ---- 목록·투표 ---- */
function viewList(){
  const L=state.lists[state.curListId]; if(!L) return viewSoon();
  const rk=candsRanked(L.id); const total=listTotal(L.id); const t3=rk.slice(0,3),cands=rk.slice(3);
  const picks=picksOf(L.id); const nPick=picks.length;
  const gap=rk.length>=4?(rk[2].v-rk[3].v):0;
  return `
  <div style="${ea('b3slide','.3s')};padding-bottom:104px">
    <div style="background:#f53d0c;padding:14px 20px 24px">
      <div style="display:flex;align-items:center;margin-bottom:22px">
        <button onclick="go('home')" style="width:44px;height:44px;border-radius:99px;border:none;background:rgba(255,255,255,.2);color:#fff;font:700 19px/1 Pretendard;cursor:pointer">←</button>
        <button onclick="shareList('${L.id}')" aria-label="이 목록 공유하기" style="margin-left:auto;height:44px;padding:0 16px;border-radius:99px;border:none;background:rgba(255,255,255,.2);color:#fff;font:700 13px/1 Pretendard;cursor:pointer">공유하기</button>
      </div>
      <div style="margin-top:2px">${titleBoxes(L.title)}</div>
      <div style="display:flex;align-items:flex-end;justify-content:flex-end;gap:12px;margin-top:16px">
        <div style="text-align:right;flex:none">
          ${total?`<div style="font:800 22px/1 Pretendard;color:#fff">${total.toLocaleString()}</div>
          <div style="font:500 10.5px/1 Pretendard;color:rgba(255,255,255,.7);margin-top:4px">누적 투표</div>`:`<div style="font:800 15px/1.3 Pretendard;color:#fff">첫 투표자가 되어주세요</div>`}</div>
      </div>
      <div style="display:flex;align-items:center;gap:12px;background:rgba(255,255,255,.22);border-radius:16px;padding:13px 15px;margin-top:16px">
        <div style="flex:1;min-width:0">
          <div style="font:700 12.5px/1.4 Pretendard;color:#fff;word-break:keep-all">내가 꼽은 삼대집을 골라주세요</div>
          <div style="font:500 10.5px/1.4 Pretendard;color:rgba(255,255,255,.85);margin-top:3px;word-break:keep-all">1인당 3표 · 투표 후 7일간 변경 불가</div></div>
        <div style="flex:none;font:800 13px/1 Pretendard;background:${nPick?"#fff":"rgba(255,255,255,.2)"};border-radius:99px;padding:9px 13px;color:${nPick?"#f53d0c":"#fff"}">${nPick}<span style="font-weight:600;color:${nPick?"rgba(10,10,10,.4)":"rgba(255,255,255,.6)"}">/3</span></div>
      </div>
    </div>
    <div style="padding:14px 20px 0">
      ${pickDone(L.id)}
      <button onclick="toggleMap('${L.id}')" aria-expanded="${!!state.mapOpen[L.id]}" style="width:100%;cursor:pointer;border:1px solid rgba(10,10,10,.13);background:#fff;color:#0a0a0a;border-radius:14px;padding:13px;font:700 13px/1 Pretendard">${state.mapOpen[L.id]?"지도 닫기":"📍 지도로 한눈에 보기"}</button>
      ${state.mapOpen[L.id]?`<div id="mapSlot" style="zoom:.83333;isolation:isolate;margin-top:10px;height:300px;border-radius:16px;overflow:hidden;background:rgba(10,10,10,.05);display:flex;align-items:center;justify-content:center;text-align:center;font:600 13px/1.5 Pretendard;color:rgba(10,10,10,.45)">지도를 불러오는 중…</div>`:""}
      <div style="display:flex;flex-direction:column;gap:9px;margin-top:12px">${total?"":`<div style="font:500 11px/1.5 Pretendard;color:rgba(10,10,10,.5)">아직 투표가 없어 에디터 추천 순서로 보여드려요</div>`}${t3.map((s,i)=>top3Card(L.id,s,i+1,total)).join("")}</div>
      ${cands.length?`<div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:26px 0 0">
        <div class="dp" style="font:800 18px/1 Pretendard;letter-spacing:-.03em;color:#0a0a0a">${total?"3위 밖 후보":"다른 후보"}</div>
        <div style="font:500 11px/1 Pretendard;color:rgba(10,10,10,.45)">${total?(gap?gap+"표 차로 갈렸어요":"3위와 동점이에요"):""}</div></div>
      <div style="height:1px;background:rgba(10,10,10,.12);margin:11px 0 12px"></div>
      <div style="display:flex;flex-direction:column;gap:7px">${cands.map((c,i)=>candCard(L.id,c,i+4)).join("")}</div>${credits(cands)}`:""}
      <div style="margin-top:22px;background:#0a0a0a;border-radius:22px;padding:18px">
        <div style="font:800 17px/1.2 Pretendard;letter-spacing:-.03em;color:#fff">후보지 추가 제안</div>
        <div style="font:500 11.5px/1.6 Pretendard;color:rgba(255,255,255,.6);margin-top:7px">여기 빠졌다 싶은 곳을 올려주세요. 다른 이용자 <b style="color:#f53d0c">100명의 동의</b>를 받으면 후보로 정식 등록됩니다.</div>
        <button onclick="toast('후보 제안은 곧 열려요')" style="margin-top:14px;border:none;background:#f53d0c;color:#fff;font:700 13px/1 Pretendard;padding:14px 18px;border-radius:99px;cursor:pointer;width:100%">가게 제안하기</button>
      </div>
      ${allCertified(L.id)?`<div style="margin-top:16px;background:linear-gradient(160deg,#fff,#ffe9e0);border:2px solid #f53d0c;border-radius:22px;padding:20px">
        <div style="font:800 24px/1.05 Pretendard;letter-spacing:-.04em;color:#0a0a0a">3곳 다 갔어요</div>
        <div style="font:500 12px/1.5 Pretendard;color:rgba(10,10,10,.6);margin:8px 0 14px">${esc(L.title)} 완주 — 인증 뱃지를 받으세요.</div>
        <button onclick="openDetail('${L.id}')" style="border:none;background:#0a0a0a;color:#fff;font:700 13px/1 Pretendard;padding:13px 18px;border-radius:99px;cursor:pointer">성지순례 보기</button></div>`:""}
    </div>
  </div>`;
}
function top3Card(listId,s,rank,total){
  const pct=Math.round((s.v||0)/(total||1)*100); const mine=picksOf(listId).includes(s.id); const cert=isCertified(s.id); const exp=!!state.expanded[s.id];
  const ico=exp
    ?`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/></svg>`
    :`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>`;
  const shot=shotOf(s.id);
  return `<div style="position:relative;background:#fff;border-radius:18px;border:1px solid ${mine?"#f53d0c":"rgba(10,10,10,.13)"}${mine?";box-shadow:0 0 0 1px #f53d0c":""}">
    ${shot?`<div onclick="toggleExpand('${s.id}')" style="position:relative;cursor:pointer;aspect-ratio:${shot.k&&shot.r?shot.r:"4/3"};border-radius:17px 17px 0 0;overflow:hidden;background:#eceae5">${shotImg(shot,s.name+" 사진")}${creditOf(shot)}</div>`:`<button onclick="addShot('${s.id}')" style="display:block;width:calc(100% - 22px);margin:11px 11px 0;padding:22px 10px;border:1.5px dashed rgba(10,10,10,.2);border-radius:13px;background:rgba(10,10,10,.025);cursor:pointer;font:700 12.5px/1.5 Pretendard;color:rgba(10,10,10,.6)">📷 첫 사진의 주인공이 되어주세요</button>`}
    <button onclick="toggleExpand('${s.id}')" style="position:absolute;top:${shot?11:90}px;right:11px;z-index:2;width:${shot?"32px;height:32px":"24px;height:24px"};border-radius:${shot?10:8}px;border:none;cursor:pointer;background:${shot?"rgba(255,255,255,.92)":"rgba(10,10,10,.06)"};display:flex;align-items:center;justify-content:center" aria-label="상세 확장">${ico}</button>
    <div style="display:flex;align-items:flex-start;gap:6px;padding:13px 40px 8px 13px">
      <div style="flex:none;width:17px;height:17px;margin-top:3px;background:url('assets/medal/${['gold','silver','bronze'][rank-1]||'bronze'}.webp') center/175% auto no-repeat" role="img" aria-label="${rank}위"></div>
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:baseline;gap:7px;flex-wrap:wrap">
          <div style="font:800 18px/1.25 Pretendard;letter-spacing:-.03em;color:#0a0a0a;word-break:keep-all">${esc(s.name)}</div>
          <div style="flex:none;font:500 11px/1 Pretendard;color:rgba(10,10,10,.42)">${esc(s.district)}</div>
        </div>
        ${s.blurb?`<div style="font:600 12px/1.45 Pretendard;color:#f53d0c;margin-top:5px;${exp?"":"display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden"}">“${esc(s.blurb)}”</div>`:""}
      </div>
    </div>
    ${exp?`<div style="padding:0 13px 12px">
      <div style="margin-top:4px">
        <div style="font:800 12px/1 Pretendard;letter-spacing:.02em;color:rgba(10,10,10,.5);margin-bottom:9px">한줄평 <span style="color:#f53d0c">${(state.comments[s.id]||[]).length}</span></div>
        ${s.blurb?`<div style="display:flex;gap:8px;align-items:flex-start;background:rgba(245,61,12,.07);border-radius:12px;padding:10px 12px;margin-bottom:6px">
          <div style="flex:none;font:800 9px/1.3 Pretendard;color:#fff;background:#f53d0c;border-radius:5px;padding:3px 6px">에디터</div>
          <div style="flex:1;font:600 12px/1.5 Pretendard;color:#0a0a0a;word-break:break-word">${esc(s.blurb)}</div></div>`:""}
        ${commentsHtml(s.id)}
        <div style="display:flex;gap:6px;margin-top:10px">
          <input id="ci_${s.id}" placeholder="한줄평 남기기" maxlength="140" style="flex:1;min-width:0;background:rgba(10,10,10,.05);border:none;border-radius:10px;padding:11px 12px;font:500 12px/1.3 Pretendard;color:#0a0a0a;outline:none">
          <button onclick="addComment('${s.id}')" style="flex:none;border:none;background:#0a0a0a;color:#fff;border-radius:10px;padding:0 15px;font:700 12px/1 Pretendard;cursor:pointer">등록</button>
        </div>
      </div>
    </div>`:""}
    <div style="padding:0 13px 10px 36px;font:500 11px/1.5 Pretendard;color:rgba(10,10,10,.5)">
      ${placeOf(s)?`<div style="margin-bottom:2px;word-break:keep-all">${esc(placeOf(s).a)}</div>`:""}
      <a href="${esc(mapUrl(s))}" target="_blank" rel="noopener" style="display:inline-block;padding:4px 0;font-weight:700;color:#0a0a0a;text-decoration:none">${placeOf(s)?"지도 보기":"카카오맵에서 찾기"}</a>${placeOf(s)?`<a href="${esc(routeUrl(s))}" target="_blank" rel="noopener" style="display:inline-block;padding:4px 0;margin-left:14px;font-weight:700;color:#0a0a0a;text-decoration:none">길찾기</a>`:""}
    </div>
    <div style="padding:0 13px 12px">
      <div style="display:flex;align-items:center;gap:9px;margin-bottom:9px">
        <div style="flex:1;height:5px;background:rgba(10,10,10,.07);border-radius:99px;overflow:hidden"><div style="height:100%;background:#f53d0c;border-radius:99px;transition:width .45s cubic-bezier(.2,.8,.2,1);width:${pct}%"></div></div>
        <div style="flex:none;font:800 12px/1 Pretendard;color:#0a0a0a">${s.v}표</div></div>
      <div style="display:flex;gap:7px">
        <button onclick="castVote('${listId}','${s.id}')" data-vote="${esc(s.id)}" class="vbtn${mine?" on":""}" style="flex:1;padding:9px 0;font-size:13px">${mine?(lockLeftMs(s.id)>0?"내 표 🔒 D-"+lockDaysLeft(s.id):"내 표 ✓"):"이 집에 한표"}</button>
        <button onclick="openCert('${s.id}')" style="flex:none;border:none;cursor:pointer;border-radius:11px;padding:8px 15px;font:700 12.5px/1 Pretendard;${cert?"background:#0a0a0a;color:#fff":"background:rgba(10,10,10,.06);color:#0a0a0a"}">${cert?"인증됨":"도장 찍기"}</button></div>
    </div></div>`;
}
function candCard(listId,c,rank){
  const mine=picksOf(listId).includes(c.id);
  return `<div style="display:flex;align-items:center;gap:11px;background:#fff;border-radius:14px;padding:10px 11px 10px 14px;border:1px solid ${mine?"#f53d0c":"rgba(10,10,10,.1)"}">
    <div style="flex:none;font:800 15px/1 Pretendard;color:rgba(10,10,10,.32);width:12px">${rank}</div>
    ${thumb(c.id,c.name+" 사진",58)||`<button onclick="addShot('${c.id}')" aria-label="${esc(c.name)} 사진 올리기" style="flex:none;width:58px;height:58px;border-radius:12px;border:1.5px dashed rgba(10,10,10,.2);background:rgba(10,10,10,.025);cursor:pointer;font:700 10.5px/1.4 Pretendard;color:rgba(10,10,10,.5);padding:0">📷<br>사진</button>`}
    <div style="flex:1;min-width:0">
      <div style="font:700 15px/1.25 Pretendard;letter-spacing:-.02em;color:#0a0a0a;word-break:break-word">${esc(c.name)}</div>
      <div style="font:500 10.5px/1.45 Pretendard;color:rgba(10,10,10,.42);margin-top:2px;word-break:keep-all">${esc(c.district)}${c.district?" · ":""}<a href="${esc(mapUrl(c))}" target="_blank" rel="noopener" style="display:inline-block;white-space:nowrap;font-weight:700;color:rgba(10,10,10,.7);text-decoration:none">지도 보기</a></div></div>
    <div style="flex:none;font:700 11.5px/1 Pretendard;color:rgba(10,10,10,.5)">${c.v}표</div>
    <button onclick="castVote('${listId}','${c.id}')" data-vote="${esc(c.id)}" class="vbtn${mine?" on":""}" style="flex:none;padding:9px 16px;font-size:12px;border-radius:99px">${mine?(lockLeftMs(c.id)>0?"🔒":"✓"):"투표"}</button>
  </div>`;
}

/* ---- 성지순례 리스트 ---- */
function viewCert(){
  const doneCount=state.order.filter(id=>allCertified(id)).length;
  const regs=["전체",...state.regions]; const cr=state.certRegion||"전체";
  const info=id=>{const t=certTop(id);const n=t.filter(s=>isCertified(s.id)).length;return {id,n,complete:allCertified(id)};};
  const sortItems=a=>a.sort((x,y)=>(y.complete-x.complete)||(y.n-x.n));
  const card=({id,n,complete})=>{ const L=state.lists[id];
    return `<div onclick="openDetail('${id}')" style="cursor:pointer;background:${complete?"linear-gradient(160deg,#fff,#ffeee7)":"#fff"};border-radius:20px;padding:16px;${complete?"box-shadow:0 0 0 2px #f53d0c":""}">
        <div style="display:flex;align-items:center;gap:14px">
          <div style="flex:none;width:52px;height:52px;border-radius:99px;background:${complete?badgeBg(L.region,L.category,1.02):"rgba(10,10,10,.06)"}"></div>
          <div style="flex:1;min-width:0">
            <div style="font:800 16px/1.2 Pretendard;letter-spacing:-.03em;color:#0a0a0a">${esc(L.title)}</div>
            <div style="font:500 11.5px/1.4 Pretendard;color:rgba(10,10,10,.5);margin-top:4px">${complete?"완주 · 인증 뱃지 획득":n+"/3 인증"}</div></div>
          <div style="flex:none;font:800 14px/1 Pretendard;color:${complete?"#f53d0c":"rgba(10,10,10,.35)"}">${n}/3</div>
          <div style="flex:none;font:700 18px/1 Pretendard;color:rgba(10,10,10,.3)">›</div>
        </div></div>`; };
  const regDivider=(rg,items)=>`<div style="display:flex;align-items:center;gap:10px;margin:22px 0 11px">
      <div class="dp" style="font:800 15px/1 Pretendard;letter-spacing:-.02em;color:#0a0a0a">${esc(rg)}</div>
      <div style="flex:1;height:1px;background:rgba(10,10,10,.13)"></div>
      <div style="font:600 11px/1 Pretendard;color:rgba(10,10,10,.4)">${items.filter(x=>x.complete).length}/${items.length} 완주</div>
    </div>`;
  let listHtml;
  if(cr==="전체"){
    listHtml=state.regions.map(rg=>{ const items=sortItems(state.order.filter(id=>state.lists[id].region===rg).map(info));
      if(!items.length) return "";
      return regDivider(rg,items)+`<div style="display:flex;flex-direction:column;gap:8px">${items.map(card).join("")}</div>`;
    }).join("");
  }else{
    const items=sortItems(state.order.filter(id=>state.lists[id].region===cr).map(info));
    listHtml=`<div style="display:flex;flex-direction:column;gap:8px">${items.map(card).join("")}</div>`;
  }
  return `
  <div style="${ea('b3in','.3s')};padding:16px 20px 104px">
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:8px 0 16px">
      <div style="min-width:0">
        <div style="display:flex;align-items:center;gap:10px"><img src="logo.png" alt="" width="30" height="30" decoding="async" style="width:30px;height:30px;border-radius:7px;display:block"><div style="width:98px;height:23px;background:url('assets/wordmark.webp') left center/98px auto no-repeat" role="img" aria-label="삼대집"></div></div>
        <div style="font:600 12.5px/1.45 Pretendard;color:rgba(10,10,10,.5);margin-top:11px;max-width:220px">사진으로 인증하는 나만의 성지순례</div>
      </div>
      <div style="flex:none;display:flex;flex-direction:column;align-items:center;gap:6px">
        <div style="font:700 10px/1 Pretendard;letter-spacing:.06em;color:rgba(10,10,10,.45)">완주</div>
        <div style="width:46px;height:46px;border-radius:99px;background:rgba(10,10,10,.07);color:#0a0a0a;font:800 15px/1 Pretendard;display:flex;align-items:center;justify-content:center">${doneCount}</div>
      </div>
    </div>
    <div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:6px">
      ${regs.map(r=>{const on=r===cr;return `<button onclick="pickCertRegion('${r}')" style="flex:none;border:none;cursor:pointer;border-radius:99px;padding:8px 15px;font:700 12.5px/1 Pretendard;${on?"background:#0a0a0a;color:#fff":"background:rgba(10,10,10,.06);color:rgba(10,10,10,.55)"}">${esc(r)}</button>`;}).join("")}
    </div>
    ${listHtml}
    <div style="margin-top:18px;border:1px dashed rgba(10,10,10,.2);border-radius:20px;padding:18px;font:500 12.5px/1.7 Pretendard;color:rgba(10,10,10,.5)">목록을 눌러 성지순례 삼각형을 열고, 사진을 올려 인증하세요. 세 곳을 모두 채우면 완주 뱃지가 등장합니다.</div>
  </div>`;
}

/* ---- 삼각형 detail ---- */
function viewDetail(){
  const L=state.lists[state.curListId]; if(!L) return viewSoon();
  const t3=certTop(L.id); const p=photos(); const n=t3.filter(s=>isCertified(s.id)).length; const complete=allCertified(L.id);
  const rest=candsRanked(L.id).filter(c=>!t3.some(t=>t.id===c.id));
  const MEDALS=["gold","silver","bronze"];
  const lockIco=`<svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="rgba(10,10,10,.4)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
  const cards=t3.map((s,i)=>{ const cert=isCertified(s.id); const ph=p[s.id];
    return `<div>
      <div style="display:flex;align-items:center;gap:7px;margin:0 2px 5px">
        <div style="flex:none;width:18px;height:18px;background:url('assets/medal/${MEDALS[i]||'bronze'}.webp') center/175% auto no-repeat;${cert?"":"filter:grayscale(1);opacity:.55"}" role="img" aria-label="${i+1}위"></div>
        <div style="font:800 14px/1.2 Pretendard;letter-spacing:-.02em;color:#0a0a0a">${esc(s.name)}</div>
        <div style="font:700 10.5px/1 Pretendard;color:rgba(10,10,10,.38);margin-left:auto">${i+1}번집</div>
      </div>
      <div onclick="openCert('${s.id}')" style="position:relative;width:100%;padding-bottom:33%;border-radius:14px;overflow:hidden;cursor:pointer;background:${cert?`#eee url('${photoUrl(ph.photo)}') center/cover`:"rgba(10,10,10,.06)"};${cert?"animation:certGlow 1.9s ease-in-out infinite":"border:1px dashed rgba(10,10,10,.22)"}">
        ${cert
          ?`<div style="position:absolute;left:11px;bottom:10px;background:rgba(10,10,10,.72);color:#fff;font:700 11px/1 Pretendard;padding:6px 11px;border-radius:99px">✓ ${esc(ph.date)}</div>${sentPhoto(s.id)?"":`<button data-html2canvas-ignore onclick="event.stopPropagation();openOffer('${s.id}')" style="position:absolute;right:9px;bottom:8px;border:none;cursor:pointer;background:#fff;color:#0a0a0a;font:700 11px/1 Pretendard;padding:8px 11px;border-radius:99px">가게 사진으로 공개</button>`}`
          :`<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:8px">${lockIco}<span style="font:700 12px/1 Pretendard;color:rgba(10,10,10,.45)">눌러서 인증하기</span></div>`}
      </div>
    </div>`; }).join("");
  return `
  <div style="${ea('b3slide','.3s')};padding-bottom:104px">
    <div id="shareArea" style="background:#fff">
    <div style="background:#f53d0c;padding:12px 20px 14px;position:relative;overflow:hidden">
      <div style="position:absolute;right:14px;top:42%;transform:translateY(-50%);width:100px;height:100px;background:${badgeBg(L.region,L.category,0.92)};pointer-events:none;${complete?"filter:drop-shadow(0 6px 16px rgba(0,0,0,.3))":"filter:grayscale(.65);opacity:.3"}"></div>
      <div style="position:relative;z-index:1">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
          <button onclick="go('cert')" data-html2canvas-ignore style="width:40px;height:40px;border-radius:99px;border:none;background:rgba(255,255,255,.2);color:#fff;font:700 18px/1 Pretendard;cursor:pointer">←</button>
        </div>
        ${titleBoxes(L.title,27,46,40)}
        <div style="font:500 12px/1.4 Pretendard;color:rgba(255,255,255,.85);margin-top:10px">${complete?"완주 · 인증 뱃지 획득 🎉":"3곳 중 "+n+"곳 인증 · 세 곳을 모두 채우면 완주"}</div>
      </div>
      <button onclick="shareCert()" data-html2canvas-ignore aria-label="성지순례 공유하기" style="position:absolute;right:18px;bottom:12px;z-index:3;width:38px;height:38px;border-radius:99px;border:none;background:rgba(255,255,255,.22);cursor:pointer;display:flex;align-items:center;justify-content:center">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>
      </button>
    </div>
    <div style="padding:14px 20px 4px">
      <div style="display:flex;flex-direction:column;gap:11px">${cards}</div>
      <div style="display:flex;align-items:center;justify-content:center;gap:7px;margin-top:12px;padding-top:10px;border-top:1px solid rgba(10,10,10,.08)">
        <img src="logo.png" alt="" width="18" height="18" decoding="async" style="width:18px;height:18px;border-radius:5px;display:block">
        <div style="font:700 11px/1 Pretendard;color:rgba(10,10,10,.55)">삼대집 · 집단지성으로 정하는 진짜 3대 맛집</div>
      </div>
    </div>
    </div>
    ${rest.length?`<div style="padding:24px 20px 0">
      <div class="dp" style="font:800 16px/1 Pretendard;letter-spacing:-.03em;color:#0a0a0a;margin-bottom:12px">그 외 후보</div>
      <div style="display:flex;flex-direction:column;gap:7px">
        ${rest.map((c,i)=>`<div style="display:flex;align-items:center;gap:11px;background:#fff;border-radius:14px;padding:11px 13px;border:1px solid rgba(10,10,10,.09)">
            <div style="flex:none;font:800 15px/1 Pretendard;color:rgba(10,10,10,.32);width:22px;text-align:center">${i+4}</div>
            <div style="flex:1;min-width:0"><div style="font:700 14px/1.25 Pretendard;letter-spacing:-.02em;color:#0a0a0a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.name)}</div>
              <div style="font:500 10.5px/1.3 Pretendard;color:rgba(10,10,10,.42);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.district)}</div></div>
            <div style="flex:none;font:700 11.5px/1 Pretendard;color:rgba(10,10,10,.5)">${c.v}표</div>
          </div>`).join("")}
      </div>
    </div>`:""}
  </div>`;
}

/* ---- 성지순례 공유(스크린샷) ---- */
function ensureH2C(){ return new Promise((res,rej)=>{ if(window.html2canvas) return res(); const s=document.createElement('script'); s.src='https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'; s.onload=()=>res(); s.onerror=()=>rej(new Error('h2c load fail')); document.head.appendChild(s); }); }
function saveBlob(blob,name){ try{ const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),5000); }catch(e){ console.error(e); } }
let sharing=false;
async function shareCert(){
  if(sharing) return; const el=document.getElementById('shareArea'); if(!el) return;
  const L=state.lists[state.curListId]; const title=L?L.title:'성지순례';
  sharing=true; toast('이미지 만드는 중…');
  let blob;
  try{
    await ensureH2C();
    // #app의 zoom을 html2canvas가 글자 크기에 반영하지 못해 자간이 벌어짐 → 복제본은 zoom 없이 그리고 배율로 보정
    const z=parseFloat(getComputedStyle(document.getElementById('app')).zoom)||1, w=el.offsetWidth;
    const canvas=await html2canvas(el,{backgroundColor:'#ffffff',scale:2*z,useCORS:true,logging:false,onclone:(_d,c)=>{ const a=c.closest('#app'); a.style.zoom='1'; a.style.width=w+'px'; }});
    blob=await new Promise(r=>canvas.toBlob(r,'image/png',0.95));
  }catch(e){ console.error(e); toast('이미지 생성에 실패했어요'); sharing=false; return; }
  if(!blob){ toast('이미지 생성에 실패했어요'); sharing=false; return; }
  await shareBlob(blob,'삼대집_'+title+'.png','삼대집 성지순례',title+' 성지순례 인증! · 삼대집'); sharing=false;
}
async function shareBlob(blob,name,title,text){
  const file=new File([blob],name,{type:'image/png'});
  try{
    if(navigator.canShare && navigator.canShare({files:[file]})) await navigator.share({files:[file],title,text});   // 네이티브 공유 시트
    else{ saveBlob(blob,name); toast('이미지를 저장했어요 — 공유해보세요'); }
  }catch(e){
    if(e && e.name==='AbortError') return;   // 사용자가 공유를 취소함
    console.warn('share failed → 저장으로 대체', e); saveBlob(blob,name); toast('공유가 안 돼서 이미지를 저장했어요');
  }
}

/* ---- 완주 뱃지 ---- */
function stampOverlay(){
  const L=state.lists[state.curListId]; const title=L?L.title:"";
  return `<div onclick="closeStamp()" style="position:fixed;inset:0;max-width:440px;margin:0 auto;background:rgba(10,10,10,.72);display:flex;align-items:center;justify-content:center;padding:32px;cursor:pointer;z-index:110">
    <div style="background:linear-gradient(160deg,#ff5a2e,#f53d0c);border-radius:28px;padding:40px 26px 26px;text-align:center;width:100%;animation:cardShake .42s ease .34s both">
      <div style="position:relative;width:180px;height:180px;margin:0 auto">
        <div style="position:absolute;inset:0;border-radius:99px;border:3px solid rgba(255,255,255,.8);animation:shockR .7s ease .34s both"></div>
        <div style="position:absolute;inset:0;border-radius:99px;border:2px solid rgba(255,255,255,.5);animation:shockR .95s ease .5s both"></div>
        <div style="position:absolute;left:14%;right:14%;bottom:2%;height:22px;border-radius:99px;background:rgba(0,0,0,.34);filter:blur(11px);animation:coinEnter .6s ease both"></div>
        <div style="position:absolute;inset:0;filter:drop-shadow(0 10px 20px rgba(0,0,0,.35));animation:coinEnter 2.1s cubic-bezier(.12,.62,.24,1) both,coinBob2 2.6s ease-in-out 2.15s infinite">
          <div style="position:absolute;inset:0;animation:coinFlipX 2.1s linear both">
            <div style="position:absolute;inset:0;background:${badgeBg(L?L.region:'',L?L.category:'',0.92)};animation:opaFront 2.1s linear both"></div>
            <div style="position:absolute;inset:0;background:${badgeBgOf(BADGE_BACK,0.92)};animation:opaBack 2.1s linear both"></div>
          </div>
        </div>
        ${[["6%","6%",16],["10%","85%",12],["80%","3%",13],["84%","87%",18]].map((s,i)=>`<div style="position:absolute;top:${s[0]};left:${s[1]};font:900 ${s[2]}px/1 Pretendard;color:#fff;text-shadow:0 0 9px rgba(255,255,255,.9);animation:sparkle 1.1s ease ${(2.0+i*0.2).toFixed(2)}s infinite;pointer-events:none">✦</div>`).join("")}
      </div>
      <div class="dp" style="font:800 27px/1.1 Pretendard;letter-spacing:-.04em;color:#0a0a0a;margin-top:18px;animation:txtUp .4s ease .62s both">${esc(title)} 완주</div>
      <div style="font:600 12.5px/1.6 Pretendard;color:rgba(255,255,255,.95);margin-top:8px;animation:txtUp .4s ease .74s both">3대 맛집 전부 방문 인증 완료</div>
      <div style="font:500 10px/1 ui-monospace,Menlo,monospace;color:rgba(10,10,10,.5);margin-top:20px;letter-spacing:.1em;animation:txtUp .4s ease .92s both">TAP TO CLOSE</div>
    </div></div>`;
}
function closeStamp(){ state.stamp=false; render(); }

/* ---- 마이 (로그인/로그아웃) ---- */
const APP_AUTH_REDIRECT="com.samdaejip.app://login-callback"; // 앱 딥링크(= Supabase Redirect URLs에 등록 필요)
async function loginKakao(){
  try{
    if(isNativeApp()){
      // 네이티브: 시스템 브라우저로 카카오 로그인 → 딥링크로 앱 복귀(appUrlOpen에서 세션 처리)
      const { data, error } = await db.auth.signInWithOAuth({ provider:"kakao", options:{ redirectTo:APP_AUTH_REDIRECT, skipBrowserRedirect:true, scopes:"profile_nickname" } });
      if(error) throw error;
      await window.Capacitor.Plugins.Browser.open({ url:data.url });
    }else{
      // 웹: 기존 방식 그대로(전체 페이지 리다이렉트)
      await db.auth.signInWithOAuth({ provider:"kakao", options:{ redirectTo:location.origin, scopes:"profile_nickname" } });
    }
  }catch(e){ toast("로그인 시작 실패"); console.error(e); }
}
// 앱 딥링크 복귀 처리: 로그인 콜백 URL에서 세션 수립 (PKCE code / implicit 토큰 모두 대응)
function setupDeepLinks(){
  if(!isNativeApp()) return;
  const App = window.Capacitor.Plugins.App, Browser = window.Capacitor.Plugins.Browser;
  if(!App) return;
  App.addListener("appUrlOpen", async ({url})=>{
    if(!url || url.indexOf("login-callback")<0) return;
    try{
      const q = url.split("?")[1]||"", h = url.split("#")[1]||"";
      const code = new URLSearchParams(q).get("code");
      if(code){ await db.auth.exchangeCodeForSession(code); }          // PKCE 플로우
      else { const p=new URLSearchParams(h); const at=p.get("access_token"), rt=p.get("refresh_token");
        if(at&&rt) await db.auth.setSession({access_token:at, refresh_token:rt}); } // implicit 플로우
      // onAuthStateChange가 세션 반영·재렌더 담당
    }catch(e){ console.error(e); toast("로그인 처리 실패"); }
    try{ if(Browser) await Browser.close(); }catch(e){}
  });
}
function naverSoon(){ toast("네이버 로그인은 준비 중이에요"); }
function loginGuest(){ guest=true; LS.set("sdj_guest","1"); render(); }
async function loginEmail(){
  const e=document.getElementById('le_email'), p=document.getElementById('le_pw');
  const email=e?e.value.trim():'', pw=p?p.value:'';
  if(!email||!pw){ toast("이메일과 비밀번호를 입력하세요"); return; }
  try{ const {error}=await db.auth.signInWithPassword({email,password:pw}); if(error) throw error; /* onAuthStateChange가 반영 */ }
  catch(err){ console.error(err); toast("로그인 실패 — 이메일/비밀번호를 확인하세요"); }
}
function loginMock(p){ return p==="kakao"?loginKakao():p==="naver"?naverSoon():loginGuest(); }
async function logout(){ guest=false; LS.del("sdj_guest"); try{ await db.auth.signOut(); }catch(e){} session=null; myVotes={}; myLockAt={}; state.myPub=undefined; state.form=null; state.offer=null; state.review=null; state.photoHome={admin:false,todo:0,photos:[]}; toast("로그아웃됐어요"); render(); }
function viewMe(){ return currentUser()? meIn(): meOut(); }
function meOut(){
  return `<div style="${ea('b3in','.3s')};padding:14px 20px 104px">
    <div style="padding:28px 0 6px;text-align:center">
      <div style="width:150px;height:34px;margin:0 auto;background:url('assets/wordmark.webp') center/152px auto no-repeat" role="img" aria-label="삼대집"></div>
      <div class="dp" style="font:800 25px/1.3 Pretendard;letter-spacing:-.04em;color:#0a0a0a;margin-top:22px">내 도장, 내 한 표<br>기기가 바뀌어도 그대로</div>
      <div style="font:500 12.5px/1.7 Pretendard;color:rgba(10,10,10,.5);margin-top:11px">3초 만에 시작하고 인증 기록과 투표를 저장하세요.</div>
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;margin-top:26px">
      <button onclick="loginMock('kakao')" style="width:100%;cursor:pointer;border:none;background:#FEE500;color:#191600;border-radius:14px;padding:15px 18px;display:flex;align-items:center;gap:10px;font:700 14px/1 Pretendard">
        <span style="width:22px;height:22px;border-radius:7px;background:#191600;color:#FEE500;display:flex;align-items:center;justify-content:center;font:800 12px/1 Pretendard">k</span>
        <span style="flex:1;text-align:left">카카오로 시작</span><span style="font:500 11px/1 Pretendard;color:rgba(25,22,0,.5)">3초</span></button>
    </div>
    <div style="display:flex;align-items:center;gap:10px;margin:20px 0">
      <div style="flex:1;height:1px;background:rgba(10,10,10,.12)"></div><div style="font:500 11px/1 Pretendard;color:rgba(10,10,10,.35)">또는</div><div style="flex:1;height:1px;background:rgba(10,10,10,.12)"></div></div>
    <button onclick="loginMock('guest')" style="width:100%;cursor:pointer;border:1px solid rgba(10,10,10,.14);background:transparent;color:#0a0a0a;font:700 13px/1 Pretendard;padding:15px;border-radius:99px">둘러보기로 계속</button>
    <details style="margin-top:16px">
      <summary style="cursor:pointer;list-style:none;font:600 12px/1 Pretendard;color:rgba(10,10,10,.5);text-align:center;padding:6px">이메일로 로그인</summary>
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">
        <input id="le_email" type="email" autocomplete="username" placeholder="이메일" style="width:100%;background:rgba(10,10,10,.05);border:none;border-radius:12px;padding:13px 14px;font:500 13px/1.3 Pretendard;color:#0a0a0a;outline:none">
        <input id="le_pw" type="password" autocomplete="current-password" placeholder="비밀번호" style="width:100%;background:rgba(10,10,10,.05);border:none;border-radius:12px;padding:13px 14px;font:500 13px/1.3 Pretendard;color:#0a0a0a;outline:none">
        <button onclick="loginEmail()" style="width:100%;cursor:pointer;border:none;background:#0a0a0a;color:#fff;font:700 13px/1 Pretendard;padding:14px;border-radius:12px">로그인</button>
      </div>
    </details>
    <div style="font:500 10.5px/1.7 Pretendard;color:rgba(10,10,10,.38);text-align:center;margin-top:18px">가입 시 <a href="/privacy-policy.html" style="color:inherit">개인정보처리방침</a>에 동의하게 됩니다.<br>1계정 1표 원칙을 위해 소셜 계정 인증이 필요합니다.</div>
  </div>`;
}
function meIn(){
  const user=currentUser();
  const P={kakao:{t:"카카오",bg:"#FEE500",c:"#191600"},naver:{t:"네이버",bg:"#03C75A",c:"#fff"},guest:{t:"게스트",bg:"rgba(255,255,255,.16)",c:"#fff"}}[user.provider]||{t:"계정",bg:"rgba(255,255,255,.16)",c:"#fff"};
  const votes=Object.values(myVotes).filter(b=>b&&b.length).length, certs=certCount(), done=state.order.filter(id=>allCertified(id)).length;
  const stats=[[votes,"투표한 목록"],[certs,"인증 사진"],[done,"완주"]];
  const rows=[["인증 방식",P.t+" 계정"],["투표 기록","서버에 저장"],["인증 사진","기기에 저장 (공개 신청분 제외)"],["버전","0.1 베타"]];
  return `<div data-clarity-mask="true" style="${ea('b3in','.3s')};padding:14px 20px 104px">
    <div style="display:flex;align-items:center;gap:14px;background:#0a0a0a;border-radius:24px;padding:20px">
      <div style="flex:none;width:52px;height:52px;border-radius:99px;background:#f53d0c;color:#fff;display:flex;align-items:center;justify-content:center;font:800 22px/1 Pretendard">${esc(user.name[0])}</div>
      <div style="flex:1;min-width:0">
        <div style="font:800 19px/1.2 Pretendard;letter-spacing:-.03em;color:#fff">${esc(user.name)}</div>
        <div style="display:flex;align-items:center;gap:6px;margin-top:7px">
          <span style="font:700 10px/1 Pretendard;padding:4px 8px;border-radius:99px;background:${P.bg};color:${P.c}">${P.t}</span>
          <span style="font:500 11px/1 Pretendard;color:rgba(255,255,255,.5)">${esc(user.since||"")}</span></div></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:7px;margin-top:8px">
      ${stats.map(s=>`<div style="background:#fff;border-radius:18px;padding:16px 12px;text-align:center"><div style="font:800 26px/1 Pretendard;letter-spacing:-.04em;color:#f53d0c">${s[0]}</div><div style="font:600 11px/1.3 Pretendard;color:rgba(10,10,10,.45);margin-top:7px;word-break:keep-all">${s[1]}</div></div>`).join("")}
    </div>
    <div style="font:700 11px/1 Pretendard;letter-spacing:.14em;color:rgba(10,10,10,.4);margin:24px 0 11px">계정</div>
    <div style="display:flex;flex-direction:column;gap:7px">
      ${rows.map(r=>`<div style="display:flex;align-items:center;gap:12px;background:#fff;border-radius:18px;padding:15px 16px"><div style="flex:1;font:600 13.5px/1.3 Pretendard;color:#0a0a0a">${r[0]}</div><div style="font:500 12px/1 Pretendard;color:rgba(10,10,10,.4)">${r[1]}</div></div>`).join("")}
    </div>
    ${session?`<button onclick="${state.myPub?`openPub('${esc(state.myPub.handle)}')`:"openPickEdit()"}" style="width:100%;margin-top:18px;cursor:pointer;border:none;background:#f53d0c;color:#fff;font:700 13px/1 Pretendard;padding:16px;border-radius:99px">${state.myPub?"내 공개 픽 페이지":"내 픽 공개 페이지 만들기"}</button>`:""}
    ${myPhotosHtml()}
    <button onclick="logout()" style="width:100%;margin-top:18px;cursor:pointer;border:1px solid rgba(10,10,10,.14);background:transparent;color:rgba(10,10,10,.55);font:700 12.5px/1 Pretendard;padding:15px;border-radius:99px">로그아웃</button>
  </div>`;
}

/* ---- 기타 폴백 ---- */
function viewSoon(){
  return `<div style="min-height:60vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:40px;text-align:center;${ea('b3in','.3s')}">
    <div style="font:800 22px/1.2 Pretendard;color:#0a0a0a">곧 나와요</div>
    <button onclick="go('home')" style="border:none;background:#0a0a0a;color:#fff;font:700 13px/1 Pretendard;padding:13px 20px;border-radius:99px;cursor:pointer">홈으로</button></div>`;
}

/* ---- 네비 ---- */
/* ===== 공개 픽 (samdae.zip/@아이디) — 서버: schema-pick.sql ===== */
const HANDLE_RE=/^[a-z0-9][a-z0-9._]{1,18}[a-z0-9_]$/;
const pickedLists=()=>state.order.filter(id=>picksOf(id).length===MAX_PICKS);
const candOf=(listId,id)=>{ const L=state.lists[listId]; return L&&L.cands.find(c=>c.id===id); };
const isPublic=listId=>!!(state.myPub&&state.myPub.picks.some(p=>p.list_id===listId));
const listByName=t=>state.lists[t]?t:null;
// 내 공개 설정: undefined=아직 못 불러옴, null=만든 적 없음
async function loadMyPub(){
  if(!session){ state.myPub=undefined; return; }
  try{ const {data,error}=await db.rpc("my_public_profile"); if(error) throw error; state.myPub=data||null; }
  catch(e){ console.warn("[삼대집] 공개 설정 로드 실패:", e.message); state.myPub=undefined; }
}
async function loadPub(handle){
  state.pub={handle,status:"loading"};
  try{ const {data,error}=await db.rpc("get_public_profile",{p_handle:handle}); if(error) throw error; if(state.pub.handle!==handle) return; state.pub={handle,status:data?"ok":"none",data}; }
  catch(e){ console.warn("[삼대집] 픽 페이지 로드 실패:", e.message); if(state.pub.handle!==handle) return; state.pub={handle,status:"error"}; }
  syncTitle(); if(state.screen==="pick") render();
}
function openPub(handle){ state.pubHandle=handle; loadPub(handle); go("pick"); }
const pubUrl=h=>location.origin+"/@"+h;

/* ---- 공개 설정 화면 ---- */
async function openPickEdit(listId){
  if(!session){ toast("카카오로 로그인하면 내 픽을 공개할 수 있어요"); go("me"); return; }
  if(state.myPub===undefined) await loadMyPub();
  if(state.myPub===undefined){ toast("공개 설정을 불러오지 못했어요. 잠시 후 다시 시도해주세요"); return; }
  const m=state.myPub, on={}, reason={}; if(m) m.picks.forEach(p=>{ on[p.list_id]=true; reason[p.list_id]=p.reason; });
  if(listId) on[listId]=true;
  state.form={handle:m?m.handle:"",nickname:m?m.nickname:"",avatar:!!(m&&m.avatar),on,reason,err:""};
  go("pickedit");
}
function formOn(listId){ const f=state.form; f.on[listId]=!f.on[listId]; render(); }
const RPC_MSG={taken:"이미 쓰고 있는 주소예요. 다른 주소를 넣어주세요",reserved:"사용할 수 없는 주소예요",bad_handle:"주소는 영문 소문자, 숫자, 점, 밑줄로 3~20자예요",bad_nickname:"표시할 이름을 1~20자로 넣어주세요"};
let savingPub=false;
async function savePub(){
  const f=state.form; if(savingPub||!f) return; const h=f.handle.trim().toLowerCase().replace(/^@/,""), n=f.nickname.trim();
  const picks=pickedLists().filter(id=>f.on[id]).map(id=>({list_id:id,reason:(f.reason[id]||"").trim()}));
  f.err=!HANDLE_RE.test(h)?RPC_MSG.bad_handle:!n||n.length>20?RPC_MSG.bad_nickname:!picks.length?"공개할 목록을 하나 이상 켜주세요":"";
  if(f.err){ render(); toast(f.err); return; }
  savingPub=true; toast("저장하는 중…");
  try{
    const {data,error}=await db.rpc("save_public_profile",{p_handle:h,p_nickname:n,p_show_avatar:!!f.avatar,p_picks:picks}); if(error) throw error;
    if(data.status!=="ok"){ f.err=RPC_MSG[data.status]||"저장하지 못했어요"; render(); toast(f.err); return; }
    track("pick_public"); await loadMyPub(); toast("공개 픽을 저장했어요"); openPub(h);
  }catch(e){ console.error(e); toast("저장되지 않았어요. 잠시 후 다시 시도해주세요"); }
  finally{ savingPub=false; }
}
async function deletePub(){
  if(!confirm("공개 픽 페이지를 삭제할까요?\n주소를 열어도 아무것도 보이지 않게 됩니다. 투표는 그대로 남아요.")) return;
  try{ const {error}=await db.rpc("delete_public_profile"); if(error) throw error; state.myPub=null; state.pub=null; toast("공개 픽 페이지를 삭제했어요"); go("me"); }
  catch(e){ console.error(e); toast("삭제되지 않았어요. 잠시 후 다시 시도해주세요"); }
}
const INPUT="width:100%;background:rgba(10,10,10,.05);border:none;border-radius:12px;padding:13px 14px;font:500 14px/1.3 Pretendard;color:#0a0a0a;outline:none";
const BACK=(to,dark)=>`<button onclick="${to}" aria-label="뒤로" style="width:44px;height:44px;border-radius:99px;border:none;background:${dark?"rgba(255,255,255,.2)":"rgba(10,10,10,.07)"};color:${dark?"#fff":"#0a0a0a"};font:700 19px/1 Pretendard;cursor:pointer">←</button>`;
function viewPickEdit(){
  const f=state.form; if(!f||!session) return viewHome(); const ls=pickedLists(), left=state.order.filter(id=>{const n=picksOf(id).length;return n>0&&n<MAX_PICKS;});
  const label=t=>`<div style="font:700 12px/1.4 Pretendard;color:rgba(10,10,10,.55);margin:20px 0 7px">${t}</div>`;
  return `<div data-clarity-mask="true" style="${ea('b3in','.3s')};padding:14px 20px 110px">
    ${BACK("history.back()")}
    <div style="font:800 24px/1.3 Pretendard;letter-spacing:-.04em;margin-top:16px">내 픽 공개하기</div>
    <div style="font:500 12.5px/1.6 Pretendard;color:rgba(10,10,10,.55);margin-top:7px;word-break:keep-all">아래에서 켠 목록만 누구나 볼 수 있어요. 나중에 투표를 바꾸면 공개 픽도 함께 바뀝니다.</div>
    ${label("내 페이지 주소")}
    <div style="display:flex;align-items:center;background:#fff;border-radius:12px;padding-left:14px"><span style="flex:none;font:600 14px/1 Pretendard;color:rgba(10,10,10,.45)">samdae.zip/@</span>
      <input id="pf_handle" value="${esc(f.handle)}" oninput="state.form.handle=this.value" maxlength="21" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="아이디" aria-label="내 페이지 주소" style="${INPUT};background:none;padding-left:2px;min-width:0"></div>
    <div style="font:500 11px/1.5 Pretendard;color:rgba(10,10,10,.45);margin-top:6px">${state.myPub?"주소를 바꾸면 전에 공유한 링크는 열리지 않아요":"영문 소문자·숫자·점·밑줄 3~20자"}</div>
    ${label("표시할 이름")}
    <input id="pf_nick" value="${esc(f.nickname)}" oninput="state.form.nickname=this.value" maxlength="20" placeholder="예: 평냉러버" aria-label="표시할 이름" style="${INPUT};background:#fff">
    <label style="display:flex;align-items:center;gap:9px;margin-top:12px;font:600 13px/1.4 Pretendard;cursor:pointer"><input type="checkbox" ${f.avatar?"checked":""} onchange="state.form.avatar=this.checked" style="width:18px;height:18px;accent-color:#f53d0c">카카오 프로필 사진도 보이기</label>
    ${label("공개할 목록")}
    ${ls.length?`<div style="display:flex;flex-direction:column;gap:8px">${ls.map(id=>`<div style="background:#fff;border-radius:16px;padding:14px;border:1px solid ${f.on[id]?"#f53d0c":"transparent"}">
      <label style="display:flex;align-items:flex-start;gap:10px;cursor:pointer"><input type="checkbox" ${f.on[id]?"checked":""} onchange="formOn('${esc(id)}')" style="flex:none;width:20px;height:20px;accent-color:#f53d0c">
        <span style="min-width:0"><span style="display:block;font:800 15px/1.35 Pretendard">${esc(id)}</span><span style="display:block;font:500 12px/1.5 Pretendard;color:rgba(10,10,10,.55);margin-top:2px;word-break:keep-all">${picksOf(id).map(c=>esc((candOf(id,c)||{name:""}).name)).filter(Boolean).join(" · ")}</span></span></label>
      ${f.on[id]?`<input value="${esc(f.reason[id]||"")}" data-reason="${esc(id)}" oninput="state.form.reason[this.dataset.reason]=this.value" maxlength="60" placeholder="한 줄 이유 (선택)" aria-label="${esc(id)} 한 줄 이유" style="${INPUT};margin-top:11px">`:""}</div>`).join("")}</div>`
      :`<div style="background:#fff;border-radius:16px;padding:18px;font:500 12.5px/1.6 Pretendard;color:rgba(10,10,10,.55)">한 목록에서 3곳을 모두 고르면 공개할 수 있어요.</div>`}
    ${left.length?`<div style="font:500 11.5px/1.6 Pretendard;color:rgba(10,10,10,.5);margin-top:10px">3곳을 다 고르면 공개할 수 있는 목록: ${left.map(id=>`<a href="${pathOf(id)}" onclick="event.preventDefault();openList('${esc(id)}')" style="color:#f53d0c;font-weight:700;text-decoration:none">${esc(id)}</a>`).join(", ")}</div>`:""}
    ${f.err?`<div role="alert" style="font:600 12.5px/1.5 Pretendard;color:#d63400;margin-top:16px">${esc(f.err)}</div>`:""}
    <button onclick="savePub()" style="width:100%;margin-top:18px;border:none;cursor:pointer;background:#f53d0c;color:#fff;border-radius:99px;padding:16px;font:700 14px/1 Pretendard">${state.myPub?"저장하기":"공개 페이지 만들기"}</button>
    ${state.myPub?`<button onclick="deletePub()" style="width:100%;margin-top:8px;border:none;cursor:pointer;background:none;color:rgba(10,10,10,.5);padding:13px;font:600 12.5px/1 Pretendard">공개 페이지 삭제</button>`:""}
  </div>`;
}

/* ---- 공개 픽 페이지 ---- */
function viewPick(){
  const p=state.pub||{status:"loading"}, d=p.data;
  if(p.status!=="ok") return `<div style="min-height:80vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;padding:0 24px;font:600 13.5px/1.6 Pretendard;color:rgba(10,10,10,.5)">${p.status==="loading"?"불러오는 중…":p.status==="none"?"없거나 비공개로 바뀐 페이지예요":"페이지를 불러오지 못했어요"}
    ${p.status==="loading"?"":`<button onclick="${p.status==="none"?"go('home')":"loadPub(state.pubHandle);render()"}" style="border:none;cursor:pointer;background:#0a0a0a;color:#fff;border-radius:99px;padding:13px 20px;font:700 13px/1 Pretendard">${p.status==="none"?"3대 맛집 보러 가기":"다시 시도"}</button>`}</div>`;
  const mine=!!(state.myPub&&state.myPub.handle===d.handle), picks=d.picks.filter(k=>listByName(k.list_id));
  const face=`<div style="position:relative;flex:none;width:58px;height:58px;border-radius:99px;background:#0a0a0a;color:#fff;display:flex;align-items:center;justify-content:center;font:800 24px/1 Pretendard;overflow:hidden">${esc([...d.nickname][0])}${d.avatar?`<img src="${esc(d.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`:""}</div>`;
  return `<div style="${ea('b3in','.3s')};padding-bottom:104px">
    <div style="background:#f53d0c;padding:14px 20px 24px;color:#fff">
      <div style="display:flex;align-items:center;justify-content:space-between">${BACK("go('home')",true)}<button onclick="sharePub()" style="height:44px;padding:0 16px;border-radius:99px;border:none;background:rgba(255,255,255,.2);color:#fff;font:700 13px/1 Pretendard;cursor:pointer">공유하기</button></div>
      <div style="display:flex;align-items:center;gap:14px;margin-top:18px">${face}<div style="min-width:0"><div style="font:800 21px/1.25 Pretendard;letter-spacing:-.03em;word-break:break-word">${esc(d.nickname)}님의 <span style="white-space:nowrap">3대 맛집</span></div><div style="font:600 12px/1.3 Pretendard;color:rgba(255,255,255,.8);margin-top:5px;word-break:break-all">@${esc(d.handle)}</div></div></div>
    </div>
    <div style="padding:16px 20px 0;display:flex;flex-direction:column;gap:12px">
      ${mine?`<button onclick="openPickEdit()" style="border:1px solid rgba(10,10,10,.14);cursor:pointer;background:#fff;border-radius:99px;padding:13px;font:700 13px/1 Pretendard;color:#0a0a0a">공개 설정 바꾸기</button>`:""}
      ${picks.length?picks.map(k=>pickCard(k,mine)).join(""):`<div style="background:#fff;border-radius:18px;padding:26px 18px;text-align:center;font:500 13px/1.6 Pretendard;color:rgba(10,10,10,.5)">지금 공개한 픽이 없어요</div>`}
      ${mine?"":`<a href="mailto:unspired100@gmail.com?subject=${encodeURIComponent("[삼대집] @"+d.handle+" 페이지 신고")}" style="align-self:center;padding:8px;font:500 11.5px/1 Pretendard;color:rgba(10,10,10,.45)">이 페이지 신고</a>`}
    </div></div>`;
}
function pickCard(k,mine){
  const L=state.lists[k.list_id], cs=k.cands.map(id=>candOf(L.id,id)).filter(Boolean);
  return `<div style="background:#fff;border-radius:20px;padding:18px 18px 16px">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><div style="font:800 17px/1.3 Pretendard;letter-spacing:-.03em">${esc(L.title)}</div><div style="flex:none;width:46px;height:46px;background:${badgeBg(L.region,L.category,0.92)}"></div></div>
    <div style="margin-top:8px">${cs.map(c=>`<div style="display:flex;align-items:${shotOf(c.id)?"center":"baseline"};justify-content:space-between;gap:10px;padding:11px 0;border-top:1px solid rgba(10,10,10,.08)">${thumb(c.id,c.name+" 사진",54)}<div style="flex:1;min-width:0"><span style="font:700 15.5px/1.35 Pretendard">${esc(c.name)}</span> <span style="display:inline-block;white-space:nowrap;font:500 11px/1.3 Pretendard;color:rgba(10,10,10,.45)">${esc(c.district)}</span></div><a href="${esc(mapUrl(c))}" target="_blank" rel="noopener" style="flex:none;font:700 11.5px/1 Pretendard;color:rgba(10,10,10,.6);text-decoration:none;padding:4px 0">지도 보기</a></div>`).join("")}</div>${credits(cs)}
    ${k.reason?`<div style="background:rgba(245,61,12,.07);border-radius:12px;padding:12px 14px;font:600 13px/1.55 Pretendard;color:#0a0a0a;word-break:break-word">“${esc(k.reason)}”</div>`:""}
    ${mine?`<button onclick="sharePick('${esc(L.id)}')" class="vbtn" style="width:100%;margin-top:14px;padding:13px;font-size:13.5px">픽 이미지 공유하기</button>`
      :`<button onclick="openList('${esc(L.id)}')" class="vbtn" style="width:100%;margin-top:14px;padding:13px;font-size:13.5px">나라면? 직접 투표하기</button>`}
  </div>`;
}
async function sharePub(){
  const d=state.pub&&state.pub.data; if(!d) return; track("share_pick_link"); const url=pubUrl(d.handle);
  try{ if(navigator.share) await navigator.share({title:d.nickname+"님의 3대 맛집 | 삼대집",text:d.nickname+"님이 뽑은 3대 맛집이에요. 당신의 3곳은?",url}); else { await navigator.clipboard.writeText(url); toast("링크를 복사했어요"); } }
  catch(e){ if(e&&e.name!=="AbortError") prompt("아래 주소를 복사해 공유하세요",url); }
}

/* ---- 투표를 마친 목록에 보이는 안내 ---- */
function pickDone(listId){
  if(!session||picksOf(listId).length!==MAX_PICKS) return ""; const pub=isPublic(listId);
  return `<div id="pickDone" style="background:#0a0a0a;border-radius:20px;padding:17px;margin-bottom:12px;color:#fff">
    <div style="font:800 16px/1.35 Pretendard;letter-spacing:-.03em">내 3곳을 다 골랐어요</div>
    <div style="font:500 12px/1.55 Pretendard;color:rgba(255,255,255,.65);margin-top:5px;word-break:keep-all">${pub?"공개 중이에요. samdae.zip/@"+esc(state.myPub.handle):"친구는 어디를 뽑았을까요? 내 픽을 보내 비교해보세요."}</div>
    <div style="display:flex;gap:7px;margin-top:13px"><button onclick="sharePick('${esc(listId)}')" style="flex:1;border:none;cursor:pointer;background:#f53d0c;color:#fff;border-radius:99px;padding:13px 6px;font:700 12.5px/1 Pretendard">이미지로 공유</button>
      <button onclick="${pub?`openPub('${esc(state.myPub.handle)}')`:`openPickEdit('${esc(listId)}')`}" style="flex:1;border:none;cursor:pointer;background:rgba(255,255,255,.16);color:#fff;border-radius:99px;padding:13px 6px;font:700 12.5px/1 Pretendard">${pub?"내 페이지 보기":"픽 공개하기"}</button></div></div>`;
}

/* ---- 픽 공유 이미지 (1080×1350) ---- */
const loadImg=src=>new Promise(r=>{ const i=new Image(); if(/^https:/.test(src)) i.crossOrigin="anonymous"; i.onload=()=>r(i); i.onerror=()=>r(null); i.src=src; });
function wrapText(x,t,max,lines){
  const out=[]; let cur=""; for(const ch of [...t]){ if(cur&&x.measureText(cur+ch).width>max){ const sp=cur.lastIndexOf(" "); if(ch!==" "&&sp>cur.length*0.5){ out.push(cur.slice(0,sp)); cur=cur.slice(sp+1)+ch; } else { out.push(cur); cur=ch.trim(); } } else cur+=ch; }
  if(cur) out.push(cur); if(out.length>lines){ out.length=lines; out[lines-1]=out[lines-1].replace(/.$/u,"…"); } return out;
}
async function pickImage(listId,who,reason,link){
  const L=state.lists[listId], cs=picksOf(listId).map(id=>candOf(listId,id)).filter(Boolean);
  const all=L.title+who+reason+cs.map(c=>c.name+c.district).join("")+link+"당신의 3곳은? 직접 투표하기";
  await Promise.race([Promise.all(["500","700","800"].map(w=>document.fonts.load(w+" 60px Pretendard",all))),new Promise(r=>setTimeout(r,4000))]).catch(()=>{});
  const badge=await loadImg(badgeFor(L.region,L.category)), shots=await Promise.all(cs.map(c=>{ const p=shotOf(c.id); return p&&!p.k?loadImg(p.f):null; }));
  const cv=document.createElement("canvas"); cv.width=1080; cv.height=1350; const x=cv.getContext("2d");
  const font=(w,z)=>x.font=w+" "+z+"px Pretendard, 'Malgun Gothic', sans-serif"; const fit=(w,z,t,max)=>{ do font(w,z); while(x.measureText(t).width>max&&(z-=2)>24); };
  x.fillStyle="#f53d0c"; x.fillRect(0,0,1080,1350); x.textBaseline="alphabetic";
  if(badge){ const key=badgeFor(L.region,L.category).replace("assets/","").replace(/\.(png|webp)$/,""), s=250/(COIN_RATIO[key]||0.62); x.save(); x.shadowColor="rgba(0,0,0,.28)"; x.shadowBlur=30; x.shadowOffsetY=14; x.drawImage(badge,875-s/2,205-s/2,s,s); x.restore(); }
  x.fillStyle="rgba(255,255,255,.92)"; fit("700",42,who,620); x.fillText(who,80,158);
  x.fillStyle="#fff"; fit("800",92,L.title,640); x.fillText(L.title,76,262);
  const rl=reason?(font("600",38),wrapText(x,"“"+reason+"”",820,2)):[]; const top=370, bottom=1170, rh=rl.length?rl.length*54+66:0, row=(bottom-top-rh-50)/3;
  x.fillStyle="#fff"; x.beginPath(); x.roundRect(60,top,960,bottom-top,44); x.fill();
  cs.forEach((c,i)=>{ const y=top+25+row*i; if(i){ x.fillStyle="rgba(10,10,10,.1)"; x.fillRect(110,y,860,2); }
    const mid=y+row/2, im=shots[i], sz=Math.min(row-36,196);
    if(im){ const m=Math.min(im.width,im.height); x.save(); x.beginPath(); x.roundRect(970-sz,mid-sz/2,sz,sz,24); x.clip(); x.drawImage(im,(im.width-m)/2,(im.height-m)/2,m,m,970-sz,mid-sz/2,sz,sz); x.restore(); }
    x.fillStyle="#0a0a0a"; fit("800",74,c.name,im?830-sz:850); x.fillText(c.name,110,c.district?mid+8:mid+26); if(c.district){ x.fillStyle="rgba(10,10,10,.5)"; font("500",36); x.fillText(c.district,112,mid+62); } });
  if(rl.length){ const y=bottom-25-rh; x.fillStyle="#fff1ec"; x.beginPath(); x.roundRect(100,y,880,rh,26); x.fill(); x.fillStyle="#d63400"; font("600",38); rl.forEach((t,i)=>x.fillText(t,130,y+33+40+i*54)); }
  const cr=[...new Set(cs.map((c,i)=>shots[i]&&shotOf(c.id).c).filter(Boolean))].join(", "); if(cr){ x.fillStyle="rgba(255,255,255,.8)"; fit("500",24,"사진 "+cr,900); x.fillText("사진 "+cr,80,1318); }
  x.fillStyle="#fff"; font("800",44); x.fillText("당신의 3곳은?",80,1268); x.textAlign="right"; fit("700",40,link,520); x.fillText(link,1000,1267);
  return await new Promise(r=>cv.toBlob(r,"image/png"));
}
async function sharePick(listId){
  if(sharing) return; const L=state.lists[listId]; if(!L||picksOf(listId).length!==MAX_PICKS){ toast("3곳을 모두 고르면 공유할 수 있어요"); return; }
  const m=isPublic(listId)?state.myPub:null, who=m?m.nickname+"님이 뽑은":"내가 뽑은", path=m?"/@"+m.handle:pathOf(listId);
  track("share_pick_image"); sharing=true; toast("이미지 만드는 중…"); let blob=null;
  try{ blob=await pickImage(listId,who,m?(m.picks.find(p=>p.list_id===listId)||{}).reason||"":"","samdae.zip"+(m?path:"")); }catch(e){ console.error(e); }
  if(!blob){ toast("이미지 생성에 실패했어요"); sharing=false; return; }
  await shareBlob(blob,"삼대집_"+L.title+"_픽.png",L.title+" | 삼대집",who+" "+L.title+", 당신의 3곳은? "+location.origin+path); sharing=false;
}

/* ===== 이용자 가게 사진 (서버: schema-photos.sql) ===== */
const PHOTO_URL=id=>SUPABASE_URL+"/storage/v1/object/public/shop-photos/"+id+".jpg";
const spotOf=id=>{ for(const l of state.order){ const c=state.lists[l].cands.find(x=>x.id===id); if(c) return {...c,list:l}; } return null; };
const sentPhoto=id=>state.photoHome.photos.find(p=>p.spot_id===id&&p.status!=="rejected");
function addShot(id){   // 사진이 없는 가게의 '첫 사진' 버튼: 로그인 → (이미 도장이 있으면) 공개 신청 → 없으면 사진 고르기
  if(!session){ toast("카카오로 로그인하면 가게 사진을 올릴 수 있어요"); go("me"); return; }
  if(sentPhoto(id)||photos()[id]) openOffer(id); else openCert(id);
}
let offerBlob=null;   // 방금 고른 사진의 큰 버전(1080px). 인증 기록에는 작은 버전만 저장됨
async function loadUserShots(){ try{ const {data,error}=await db.rpc("shop_photos_public"); if(error) throw error; return data||{}; }catch(e){ console.warn("[삼대집] 이용자 사진 로드 실패:", e.message); return {}; } }
async function loadPhotoHome(){
  if(!session){ state.photoHome={admin:false,todo:0,photos:[]}; return; }
  try{ const {data,error}=await db.rpc("my_photo_home"); if(error) throw error; state.photoHome=data; }catch(e){ console.warn("[삼대집] 내 사진 로드 실패:", e.message); }
}
function openOffer(id){
  if(!session){ toast("카카오로 로그인하면 사진을 공개할 수 있어요"); go("me"); return; }
  if(!photos()[id]) return; const s=sentPhoto(id); if(s){ toast(s.status==="approved"?"이미 공개 중인 사진이 있어요":"이미 검토 중인 사진이 있어요"); return; }
  state.offer={id,name:(state.myPub&&state.myPub.nickname)||"",ok:false,err:""}; render();
}
function offerSheet(){
  const o=state.offer, c=spotOf(o.id), ph=photos()[o.id]; if(!c||!ph) return "";
  return `<div role="dialog" aria-modal="true" aria-label="가게 사진으로 공개" style="position:fixed;inset:0;z-index:130;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center">
    <div style="width:100%;max-width:440px;max-height:92%;overflow-y:auto;background:#fff;border-radius:24px 24px 0 0;padding:22px 20px calc(18px + env(safe-area-inset-bottom))">
      <div style="font:800 19px/1.35 Pretendard;letter-spacing:-.03em;word-break:keep-all">이 사진을 ${esc(c.name)} 사진으로 공개할까요?</div>
      <div style="aspect-ratio:4/3;border-radius:16px;overflow:hidden;background:#eceae5;margin-top:14px"><img src="${photoUrl(ph.photo)}" alt="" style="display:block;width:100%;height:100%;object-fit:cover"></div>
      <div style="font:500 12px/1.6 Pretendard;color:rgba(10,10,10,.6);margin-top:12px;word-break:keep-all">확인을 거쳐 가게 소개에 이름과 함께 나와요. 공유 이미지와 삼대집 SNS에도 쓰일 수 있어요. 마이페이지에서 언제든 지울 수 있어요.</div>
      <input id="of_name" value="${esc(o.name)}" oninput="state.offer.name=this.value" maxlength="20" placeholder="표시할 이름 (비우면 '삼대집 이용자')" aria-label="표시할 이름" style="${INPUT};margin-top:12px">
      <label style="display:flex;align-items:flex-start;gap:9px;margin-top:13px;font:600 12.5px/1.5 Pretendard;cursor:pointer;word-break:keep-all"><input id="of_ok" type="checkbox" ${o.ok?"checked":""} onchange="state.offer.ok=this.checked" style="flex:none;width:19px;height:19px;accent-color:#f53d0c">제가 직접 찍은 사진이고, 다른 사람의 얼굴이 나오지 않아요</label>
      ${o.err?`<div role="alert" style="font:600 12.5px/1.5 Pretendard;color:#d63400;margin-top:10px">${esc(o.err)}</div>`:""}
      <button onclick="submitPhoto()" class="vbtn" style="width:100%;margin-top:16px;padding:15px;font-size:14px">공개 신청하기</button>
      <button onclick="state.offer=null;offerBlob=null;render()" style="width:100%;margin-top:7px;border:none;background:none;cursor:pointer;padding:13px;font:700 13px/1 Pretendard;color:rgba(10,10,10,.6)">나만 보기</button>
    </div></div>`;
}
let sendingPhoto=false;
async function submitPhoto(){
  const o=state.offer; if(!o||sendingPhoto) return; if(!o.ok){ o.err="직접 찍은 사진인지 확인해주세요"; render(); return; }
  sendingPhoto=true; toast("사진 올리는 중…"); const pid=crypto.randomUUID(), path=session.user.id+"/"+pid+".jpg", box=db.storage.from("shop-pending");
  try{
    const blob=offerBlob&&offerBlob.id===o.id?offerBlob.blob:await (await fetch(photoUrl(photos()[o.id].photo))).blob();
    const up=await box.upload(path,blob,{contentType:"image/jpeg"}); if(up.error) throw up.error;
    const {data,error}=await db.rpc("submit_photo",{p_id:pid,p_spot:o.id,p_nick:o.name}); 
    if(error||data.status!=="ok"){ await box.remove([path]); if(error) throw error; toast(data.status==="exists"?"이미 이 가게에 올린 사진이 있어요":"사진을 저장하지 못했어요"); }
    else { track("photo_submit"); toast("고마워요! 확인 후 가게 사진으로 공개할게요"); }
    state.offer=null; offerBlob=null; await loadPhotoHome(); render();
  }catch(e){ console.error(e); toast("사진을 올리지 못했어요. 잠시 후 다시 시도해주세요"); }
  finally{ sendingPhoto=false; }
}
async function dropPhoto(id,status,path){   // 파일을 먼저 지우고 기록을 지움
  if(status!=="rejected"){ const pub=status==="approved"||status==="hidden"; const {error}=await db.storage.from(pub?"shop-photos":"shop-pending").remove([pub?id+".jpg":path]); if(error) throw error; }
  const {data,error}=await db.rpc("delete_photo",{p_id:id}); if(error) throw error; if(data.status!=="ok") throw new Error(data.status);
}
async function deleteMyPhoto(id){
  const p=state.photoHome.photos.find(x=>x.id===id); if(!p||!confirm("이 사진을 지울까요?\n공개 중이면 사이트에서도 바로 내려갑니다. 내 방문 인증은 그대로 남아요.")) return;
  try{ await dropPhoto(id,p.status,session.user.id+"/"+id+".jpg"); toast("사진을 지웠어요"); }catch(e){ console.error(e); toast("지우지 못했어요. 잠시 후 다시 시도해주세요"); }
  await loadPhotoHome(); state.userShots=await loadUserShots(); render();
}
async function reportPhoto(id){
  if(!session){ toast("로그인하면 신고할 수 있어요"); go("me"); return; }
  if(!confirm("이 사진을 신고할까요?\n다른 가게 사진, 퍼온 사진, 얼굴이 나온 사진 등을 알려주세요.")) return;
  try{ const {error}=await db.rpc("report_photo",{p_id:id}); if(error) throw error; toast("신고했어요. 확인 후 조치할게요"); }catch(e){ console.error(e); toast("신고하지 못했어요. 잠시 후 다시 시도해주세요"); }
}
const PST={pending:["검토 중","#8a6d00","#fff4cc"],approved:["공개 중","#0a6b3a","#dff5e8"],hidden:["확인 중","#8a6d00","#fff4cc"],rejected:["공개되지 않음","#6b6b6b","#ececec"]};
const chip=st=>`<span style="flex:none;font:700 10.5px/1 Pretendard;padding:6px 9px;border-radius:99px;color:${PST[st][1]};background:${PST[st][2]}">${PST[st][0]}</span>`;
function myPhotosHtml(){
  const h=state.photoHome; if(!session) return "";
  return `${h.admin?`<button onclick="openReview()" style="width:100%;margin-top:8px;cursor:pointer;border:none;background:#0a0a0a;color:#fff;font:700 13px/1 Pretendard;padding:16px;border-radius:99px">사진 검수${h.todo?` <span style="color:#ff8a66">${h.todo}</span>`:""}</button>`:""}
  ${h.photos.length?`<div style="font:700 11px/1 Pretendard;letter-spacing:.14em;color:rgba(10,10,10,.4);margin:24px 0 11px">내가 올린 가게 사진</div>
    <div style="display:flex;flex-direction:column;gap:7px">${h.photos.map(p=>`<div style="display:flex;align-items:center;gap:10px;background:#fff;border-radius:18px;padding:12px 10px 12px 16px"><div style="flex:1;min-width:0;font:600 13.5px/1.35 Pretendard">${esc((spotOf(p.spot_id)||{name:"삭제된 가게"}).name)}</div>${chip(p.status)}<button onclick="deleteMyPhoto('${p.id}')" style="flex:none;border:none;background:none;cursor:pointer;padding:9px 6px;font:700 12px/1 Pretendard;color:rgba(10,10,10,.5)">삭제</button></div>`).join("")}</div>`:""}`;
}

/* ---- 관리자: 사진 검수 ---- */
async function openReview(){ state.review=null; go("review"); await loadReview(); }
async function loadReview(){
  try{ const {data,error}=await db.rpc("admin_photos"); if(error) throw error;
    await Promise.all(data.map(async p=>{ if(p.status!=="pending"){ p.url=PHOTO_URL(p.id); return; } const r=await db.storage.from("shop-pending").download(p.path); if(r.data){ p.blob=r.data; p.url=URL.createObjectURL(r.data); } }));
    state.review=data; }
  catch(e){ console.error(e); state.review="error"; }
  await loadPhotoHome(); if(state.screen==="review") render();
}
let reviewing=false;
async function review(id,ok){
  const p=Array.isArray(state.review)&&state.review.find(x=>x.id===id); if(!p||reviewing) return; if(!ok&&!confirm(p.status==="pending"?"이 사진을 반려할까요?":"이 사진을 사이트에서 내릴까요?")) return;
  reviewing=true; toast("처리하는 중…"); const pub=db.storage.from("shop-photos"), pen=db.storage.from("shop-pending");
  try{
    if(ok&&p.status==="pending"){ if(!p.blob) throw new Error("no blob"); const r=await pub.upload(id+".jpg",p.blob,{contentType:"image/jpeg",upsert:true}); if(r.error) throw r.error; }
    const {data,error}=await db.rpc("review_photo",{p_id:id,p_ok:ok}); if(error) throw error; if(data.status!=="ok") throw new Error(data.status);
    if(p.status==="pending") await pen.remove([p.path]); else if(!ok) await pub.remove([id+".jpg"]);
    toast(ok?"공개했어요":p.status==="pending"?"반려했어요":"내렸어요");
  }catch(e){ console.error(e); toast("처리하지 못했어요. 다시 시도해주세요"); }
  reviewing=false; state.userShots=await loadUserShots(); await loadReview();
}
function viewReview(){
  const r=state.review, head=`${BACK("go('me')")}<div style="font:800 24px/1.3 Pretendard;letter-spacing:-.04em;margin:16px 0 4px">사진 검수</div>`;
  const msg=t=>`<div style="background:#fff;border-radius:18px;padding:26px 18px;text-align:center;font:500 13px/1.6 Pretendard;color:rgba(10,10,10,.5);margin-top:14px">${t}</div>`;
  if(!state.photoHome.admin) return `<div style="padding:14px 20px 110px">${head}${msg("관리자만 볼 수 있어요")}</div>`;
  if(!Array.isArray(r)) return `<div style="padding:14px 20px 110px">${head}${msg(r==="error"?`불러오지 못했어요 <button onclick="loadReview()" style="border:none;background:none;color:#f53d0c;font:700 13px/1 Pretendard;cursor:pointer">다시 시도</button>`:"불러오는 중…")}</div>`;
  const card=p=>{ const c=spotOf(p.spot_id), now=shotOf(p.spot_id), B="flex:1;border:none;cursor:pointer;border-radius:99px;padding:14px 6px;font:700 13px/1 Pretendard;"; return `<div style="background:#fff;border-radius:20px;padding:14px;margin-top:12px">
    <div style="display:flex;align-items:center;gap:8px"><div style="flex:1;min-width:0"><div style="font:800 16px/1.3 Pretendard">${esc(c?c.name:p.spot_id)}</div><div style="font:500 11.5px/1.4 Pretendard;color:rgba(10,10,10,.5)">${esc(c?c.list:"")} · ${esc(p.nick)}</div></div>${p.reports?`<span style="font:700 11px/1 Pretendard;color:#d63400">신고 ${p.reports}</span>`:""}${chip(p.status)}</div>
    ${p.url?`<img src="${p.url}" alt="올린 사진" style="display:block;width:100%;border-radius:14px;margin-top:11px;background:#eceae5">`:`<div style="padding:30px;text-align:center;font:500 12px/1.5 Pretendard;color:rgba(10,10,10,.5)">사진 파일을 불러오지 못했어요</div>`}
    ${p.status!=="approved"&&now?`<div style="display:flex;align-items:center;gap:10px;margin-top:10px;font:500 11.5px/1.5 Pretendard;color:rgba(10,10,10,.55)">${thumb(p.spot_id,"지금 사진",54)}지금 사진. 공개하면 새 사진으로 바뀌어요</div>`:""}
    <div style="display:flex;gap:7px;margin-top:12px">${p.status==="approved"?`<button onclick="review('${p.id}',false)" style="${B}background:rgba(10,10,10,.07);color:#0a0a0a">내리기</button>`:`<button onclick="review('${p.id}',false)" style="${B}background:rgba(10,10,10,.07);color:#0a0a0a">${p.status==="pending"?"반려":"내리기"}</button><button onclick="review('${p.id}',true)" style="${B}background:#f53d0c;color:#fff">${p.status==="pending"?"공개":"다시 공개"}</button>`}</div></div>`; };
  const todo=r.filter(p=>p.status!=="approved"), done=r.filter(p=>p.status==="approved");
  return `<div data-clarity-mask="true" style="${ea('b3in','.3s')};padding:14px 20px 110px">${head}
    <div style="font:500 12.5px/1.6 Pretendard;color:rgba(10,10,10,.55);word-break:keep-all">그 가게 음식이나 매장이 맞는지, 얼굴이나 퍼온 흔적(다른 이름의 로고)이 없는지 봐주세요.</div>
    ${todo.length?todo.map(card).join(""):msg("검토할 사진이 없어요")}
    ${done.length?`<div style="font:800 16px/1.3 Pretendard;margin:26px 0 0">공개 중 ${done.length}</div>${done.map(card).join("")}`:""}</div>`;
}

/* ---- 하단 메뉴 ---- */
function navBar(){
  const item=(id,label)=>{ const on=state.screen===id||(id==="home"&&state.screen==="list")||(id==="cert"&&state.screen==="detail");
    return `<button onclick="go('${id}')" style="flex:1;border:none;background:none;cursor:pointer;padding:12px 0 calc(12px + env(safe-area-inset-bottom));font:700 12px/1 Pretendard;color:${on?"#0a0a0a":"rgba(10,10,10,.4)"};position:relative">${label}${on?`<span style="position:absolute;top:0;left:38%;right:38%;height:3px;background:#f53d0c;border-radius:99px"></span>`:""}</button>`; };
  return `<nav style="position:fixed;bottom:0;left:0;right:0;max-width:440px;margin:0 auto;display:flex;background:rgba(255,255,255,.94);backdrop-filter:blur(10px);border-top:1px solid rgba(10,10,10,.08);z-index:60">${item("home","홈")}${item("cert","성지순례")}${item("me","마이페이지")}</nav>`;
}
let toastT; function toast(m){ const t=document.getElementById("toast"); t.textContent=m; t.classList.add("show"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("show"),2200); }

/* ===== AdMob 배너 (네이티브 앱에서만 동작 · 웹은 완전 no-op) =====
   테스트 중엔 구글 공식 테스트 ID 사용. 실제 출시 시 AD_BANNER_ID와
   AndroidManifest의 App ID를 실제 값으로 교체. */
const AD_BANNER_ID="ca-app-pub-3940256099942544/6300978111"; // 구글 테스트 배너(Android)
const AD_TESTING=true; // 실제 광고 전환 시 false
function isNativeApp(){ try{ return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); }catch(e){ return false; } }
async function initAds(){
  if(!isNativeApp()) return;                         // 웹(Vercel)·미리보기에선 아무 것도 안 함
  const AdMob = window.Capacitor.Plugins && window.Capacitor.Plugins.AdMob;
  if(!AdMob){ console.warn("AdMob 플러그인 없음"); return; }
  try{
    document.body.classList.add("native-ads");        // 하단 네비를 배너 높이만큼 올림
    await AdMob.initialize({ initializeForTesting:AD_TESTING });
    await AdMob.showBanner({ adId:AD_BANNER_ID, adSize:"BANNER", position:"BOTTOM_CENTER", margin:54, isTesting:AD_TESTING });
  }catch(e){ console.warn("AdMob 배너 실패", e); document.body.classList.remove("native-ads"); }
}

load();
initAds();
setupDeepLinks();

/* ===== PWA 설치(홈 화면에 추가) ===== */
if('serviceWorker' in navigator){ try{ navigator.serviceWorker.register('sw.js').catch(()=>{}); }catch(e){} }
let deferredPrompt=null;
const isStandalone=()=>{ try{ return matchMedia('(display-mode: standalone)').matches || window.navigator.standalone===true; }catch(e){ return false; } };
const isIOS=()=>/iphone|ipad|ipod/i.test(navigator.userAgent||"");
const pwaDismissed=()=>LS.get("sdj_pwa_x")==="1";
window.addEventListener('beforeinstallprompt', (e)=>{ e.preventDefault(); deferredPrompt=e; maybeShowInstall(); });
window.addEventListener('appinstalled', ()=>{ deferredPrompt=null; hideInstallBanner(); });
function maybeShowInstall(){
  if(isNativeApp()||isStandalone()||pwaDismissed()) return;   // 이미 설치됐거나 네이티브앱/닫음
  if(deferredPrompt || (isIOS() && /safari/i.test(navigator.userAgent||"") && !/crios|fxios/i.test(navigator.userAgent||""))) showInstallBanner();
}
function showInstallBanner(){
  if(document.getElementById('pwaBanner')) return;
  const b=document.createElement('div'); b.id='pwaBanner';
  b.style.cssText="position:fixed;left:50%;bottom:74px;transform:translateX(-50%);z-index:110;max-width:400px;width:calc(100% - 28px);display:flex;align-items:center;gap:10px;background:#0a0a0a;color:#fff;border-radius:16px;padding:11px 12px 11px 14px;box-shadow:0 8px 24px rgba(0,0,0,.28)";
  b.innerHTML="<img src='logo.png' width='30' height='30' style='width:30px;height:30px;border-radius:8px;flex:none'>"+
    "<div style='flex:1;min-width:0;line-height:1.3'><div style=\"font:700 12.5px Pretendard\">홈 화면에 삼대집 추가</div><div style='font:500 11px Pretendard;color:rgba(255,255,255,.55)'>앱처럼 전체화면으로 실행돼요</div></div>"+
    "<button onclick='pwaInstall()' style='flex:none;background:#f53d0c;color:#fff;border:none;border-radius:9px;padding:9px 13px;font:700 12px Pretendard;cursor:pointer'>추가</button>"+
    "<button onclick='pwaClose()' aria-label='닫기' style='flex:none;background:none;border:none;color:rgba(255,255,255,.5);font:400 20px/1 Pretendard;cursor:pointer;padding:0 2px'>×</button>";
  document.body.appendChild(b);
}
function hideInstallBanner(){ const b=document.getElementById('pwaBanner'); if(b) b.remove(); }
function pwaClose(){ LS.set("sdj_pwa_x","1"); hideInstallBanner(); }
async function pwaInstall(){
  if(deferredPrompt){ deferredPrompt.prompt(); try{ await deferredPrompt.userChoice; }catch(e){} deferredPrompt=null; hideInstallBanner(); }
  else if(isIOS()){ hideInstallBanner(); alert('설치 방법:\n① 하단 공유 버튼(↑) 누르기\n② "홈 화면에 추가" 선택'); }
  else { toast('브라우저 메뉴에서 "홈 화면에 추가"를 선택하세요'); }
}
setTimeout(maybeShowInstall, 2500);   // iOS 등 beforeinstallprompt 없는 환경 대비
