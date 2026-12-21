'use strict';
const $ = id => document.getElementById(id);
const reader = $('reader'), audio = $('audio'), pageImage = $('page'), stage = $('stage'), sheet = $('sheet');
const STORAGE = 'birlikte-kutuphane-v2';
const defaults = {speed:1,textSize:1.05,dark:false,contrast:false,reduced:false,turnSound:false,spread:false,keepAwake:true,auto:false};
function readStorage(){
  try {const d=JSON.parse(localStorage.getItem(STORAGE)||'{}');return d && typeof d==='object'?d:{};}
  catch{return {};}
}
const stored = readStorage();
const prefs = {...defaults,...(stored.prefs||{})};
if(![.75,.85,1,1.15,1.25,1.5].includes(Number(prefs.speed)))prefs.speed=1;
if(![.9,1.05,1.25,1.5,1.75].includes(Number(prefs.textSize)))prefs.textSize=1.05;
const favorites = new Set(Array.isArray(stored.favorites)?stored.favorites:[]);
const positions = stored.positions && typeof stored.positions==='object'?stored.positions:{};
const marks = stored.marks && typeof stored.marks==='object'?stored.marks:{};
const completed = new Set(Array.isArray(stored.completed)?stored.completed:[]);
let lastBook = typeof stored.lastBook==='string'?stored.lastBook:null;
let books=[],manifest={},book=null,index=0,token=0,activeKey=null,restoreTime=0;
let opening=false,closing=false,returnElement=null,favoritesOnly=false,zoomFactor=1,focusEnabled=false,focusTimer=0;
let immersive=false,nativeFullscreen=false,fallbackFocus=false,sheetKind='',lastSaved=0,preloadAudio=null,nextImage=null,wake=null,wakePending=false,currentTurnSound=null;
const reduceQuery=window.matchMedia('(prefers-reduced-motion: reduce)');
const mobileQuery=window.matchMedia('(max-width:900px)');
const landscapeQuery=window.matchMedia('(orientation: landscape)');
const speeds=[.75,.85,1,1.15,1.25,1.5];
function saveState(){
  try{localStorage.setItem(STORAGE,JSON.stringify({prefs,favorites:[...favorites],positions,marks,completed:[...completed],lastBook}));}catch{}
}
function reduced(){return !!prefs.reduced||reduceQuery.matches;}
function make(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
function button(cls,text,label,fn){const el=make('button',cls,text);el.type='button';if(label)el.setAttribute('aria-label',label);el.addEventListener('click',fn);return el;}
function safePage(b,i){return Number.isInteger(i)&&i>=0&&i<b.pages.length?i:0;}
function getKey(){return book?book.id+'/'+(index+1):null;}
function findNextAudio(b,i){return b.pages.findIndex((p,j)=>j>i&&!!manifest[b.id+'/'+(j+1)]);}
function estimate(b){const words=b.pages.reduce((n,p,i)=>n+(manifest[b.id+'/'+(i+1)]?(p.text||'').trim().split(/\s+/).filter(Boolean).length:0),0);return Math.max(1,Math.round(words/115));}
function timeLabel(seconds){const s=Math.max(0,Math.floor(Number(seconds)||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
function applySettings(){
  document.body.classList.toggle('contrast',!!prefs.contrast);
  document.body.classList.toggle('dark',!!prefs.dark&&!prefs.contrast);
  document.body.classList.toggle('reduce-motion',reduced());
  document.documentElement.style.setProperty('--transcript-size',Number(prefs.textSize)+'rem');
  audio.playbackRate=Number(prefs.speed);
  $('speedQuick').textContent=String(prefs.speed).replace('.',',')+'×';
  $('speedQuick').setAttribute('aria-label','Seslendirme hızı: '+prefs.speed+' kat');
  $('auto').checked=!!prefs.auto;
  if(reader.open)updateSpread();
}
function capturePosition(force=false){
  if(!book||!reader.open)return;
  if(!force&&Date.now()-lastSaved<2500)return;
  const prior=positions[book.id]||{};
  let savedTime=0;
  if(activeKey===getKey()&&Number.isFinite(audio.currentTime)&&!audio.ended)savedTime=audio.currentTime;
  else if(activeKey===null&&prior.index===index&&restoreTime>0)savedTime=restoreTime;
  positions[book.id]={index,time:savedTime,updated:Date.now()};
  lastBook=book.id;lastSaved=Date.now();saveState();
}
function updateContinue(){
  const b=books.find(x=>x.id===lastBook);
  const pos=b&&positions[b.id];
  $('continueCard').hidden=!b||!pos;
  if(!b||!pos)return;
  const i=safePage(b,pos.index);
  $('continueCover').src=b.pages[0].image;
  $('continueTitle').textContent=b.title;
  $('continuePage').textContent='Sayfa '+(i+1)+' / '+b.pages.length+(pos.time>0?' · '+timeLabel(pos.time):'');
  $('continueBtn').onclick=()=>openBook(b,i,null,Number(pos.time)||0);
}
function favoriteToggle(b,btn){
  if(favorites.has(b.id))favorites.delete(b.id);else favorites.add(b.id);
  saveState();const yes=favorites.has(b.id);
  btn.textContent=yes?'♥':'♡';btn.setAttribute('aria-pressed',String(yes));
  btn.setAttribute('aria-label',yes?b.title+' favorilerden çıkar':b.title+' favorilere ekle');
  if(favoritesOnly&&!yes)renderShelves();
}
function renderShelves(){
  const list=favoritesOnly?books.filter(b=>favorites.has(b.id)):books;
  const shelf=$('shelves');shelf.replaceChildren();$('bookCount').textContent=list.length+' kitap';
  $('favoriteFilter').setAttribute('aria-pressed',String(favoritesOnly));
  $('favoriteFilter').textContent=favoritesOnly?'♥ Tüm kitaplar':'♡ Favoriler';
  if(!list.length){shelf.append(make('p','book-empty','Henüz favori kitabın yok. Bir kitabın üzerindeki kalbe dokunabilirsin.'));return;}
  const columns=mobileQuery.matches?2:4;
  for(let at=0;at<list.length;at+=columns){
    const row=make('div','shelf-row');
    for(const b of list.slice(at,at+columns)){
      const slot=make('article','book-slot');slot.dataset.book=b.id;
      const coverArea=make('div','cover-area');
      const img=new Image();img.src=b.pages[0].image;img.alt='';img.loading=at<columns?'eager':'lazy';img.decoding='async';
      const cover=button('book-cover','',b.title+' kitabını aç',()=>openBook(b,0,cover));cover.append(img);
      const yes=favorites.has(b.id);
      const fav=button('fav-btn',yes?'♥':'♡',b.title+(yes?' favorilerden çıkar':' favorilere ekle'),()=>favoriteToggle(b,fav));fav.setAttribute('aria-pressed',String(yes));
      coverArea.append(cover,fav);
      const caption=make('div','book-caption');
      const name=button('book-name','',b.title+' kitabını aç',()=>openBook(b,0,cover));
      name.append(document.createTextNode(b.title),make('span','book-meta',(completed.has(b.id)?'✓ Tamamlandı · ':'')+'≈ '+estimate(b)+' dk'));
      caption.append(name);slot.append(coverArea,caption);row.append(slot);
    }
    shelf.append(row);
  }
}
function cancelSpeech(){if('speechSynthesis' in window)window.speechSynthesis.cancel();}
function animateFlight(b,from,to,closing=false){
  if(reduced()||!from||!to||!document.createElement('div').animate)return Promise.resolve();
  const el=new Image();el.className='flight-cover';el.src=b.pages[0].image;el.alt='';
  Object.assign(el.style,{left:from.left+'px',top:from.top+'px',width:from.width+'px',height:from.height+'px'});
  $('flightLayer').append(el);
  const dx=to.left-from.left,dy=to.top-from.top,sx=to.width/Math.max(from.width,1),sy=to.height/Math.max(from.height,1);
  const animation=el.animate([
    {transform:'translate3d(0,0,0) scale(1) rotateY(-8deg)',opacity:1},
    {transform:'translate3d('+dx/2+'px,'+dy/2+'px,0) scale('+((1+sx)/2)+','+((1+sy)/2)+') rotateY(1deg)',opacity:1},
    {transform:'translate3d('+dx+'px,'+dy+'px,0) scale('+sx+','+sy+') rotateY(0)',opacity:closing?.85:1}
  ],{duration:380,easing:'cubic-bezier(.22,.76,.24,1)',fill:'forwards'});
  el.style.transformOrigin='top left';
  return animation.finished.catch(()=>{}).finally(()=>el.remove());
}
function centerRect(){
  const h=Math.min(window.innerHeight*.64,480,window.innerWidth*.78*195/135),w=h*135/195;
  return {left:(window.innerWidth-w)/2,top:(window.innerHeight-h)/2,width:w,height:h};
}
async function openBook(b,i=0,source=null,time=0){
  if(opening||closing||reader.open)return;
  opening=true;cancelSpeech();returnElement=source||document.activeElement;
  try{
    const fr=source&&source.querySelector('img')?.getBoundingClientRect();
    if(fr&&fr.width&&fr.height)await animateFlight(b,fr,centerRect());
    book=b;index=safePage(b,i);restoreTime=Math.max(0,time||0);zoomFactor=1;focusEnabled=false;
    $('celebration').hidden=true;
    reader.showModal();reader.scrollTop=0;
    render({direction:0,rememberTime:restoreTime});
    if(!reduced()&&source){
      const cover=new Image();cover.src=b.pages[0].image;cover.className='opening-cover';cover.alt='';
      $('pageFrame').append(cover);setTimeout(()=>cover.remove(),600);
    }
    $('close').focus({preventScroll:true});
  }finally{opening=false;}
}
function stopAudio(){
  token++;activeKey=null;
  audio.pause();audio.removeAttribute('src');audio.load();
  $('seekRow').hidden=true;$('back10').disabled=true;$('forward10').disabled=true;
  $('seek').value=0;$('timeNow').textContent='0:00';$('timeTotal').textContent='0:00';
  updatePlayButton();releaseWake();
}
function updatePlayButton(){
  const playing=activeKey===getKey()&&!!activeKey&&!audio.paused&&!audio.ended;
  const ready=activeKey===getKey()&&!!activeKey&&!audio.ended&&audio.currentTime>0;
  $('playIcon').textContent=playing?'Ⅱ':'▶';
  const label=playing?'Duraklat':ready?'Devam et':'Dinle';
  $('playLabel').textContent=label;$('listen').setAttribute('aria-label',label);
}
function applyZoom(){
  const yes=zoomFactor>1;
  stage.classList.toggle('zoomed',yes);stage.style.setProperty('--zoom',String(zoomFactor));
  $('zoomTools').hidden=!yes;$('zoom').setAttribute('aria-pressed',String(yes));$('zoom').textContent=yes?'−':'＋';
  $('zoom').setAttribute('aria-label',yes?'Normal boyuta dön':'Sayfayı yakınlaştır');
  $('zoomLevel').textContent=Math.round(zoomFactor*100)+'%';
  $('zoomOut').disabled=zoomFactor<=1;$('zoomIn').disabled=zoomFactor>=3;
  updateSpread();
}
function updateSpread(){
  if(!book)return;
  const can=!!prefs.spread&&landscapeQuery.matches&&zoomFactor===1&&index+1<book.pages.length;
  stage.classList.toggle('double',can);$('spreadFrame').hidden=!can;
  if(can){$('spreadPage').src=book.pages[index+1].image;$('spreadPage').alt=book.title+' — sonraki sayfanın önizlemesi, sayfa '+(index+2);}
  else{$('spreadPage').removeAttribute('src');$('spreadPage').alt='';}
}
function updateBookmark(){
  const yes=!!book&&Array.isArray(marks[book.id])&&marks[book.id].includes(index);
  $('bookmark').setAttribute('aria-pressed',String(yes));$('bookmark').textContent=yes?'♦':'♧';
  $('bookmark').setAttribute('aria-label',yes?'Sayfa ayracını kaldır':'Sayfayı ayraçla işaretle');
}
function prefetch(){
  const conn=navigator.connection;if(conn&&(conn.saveData||/2g/.test(conn.effectiveType||'')))return;
  if(index+1<book.pages.length){nextImage=new Image();nextImage.src=book.pages[index+1].image;}
  const n=findNextAudio(book,index);
  if(n>=0&&$('auto').checked){
    try{if(preloadAudio){preloadAudio.removeAttribute('src');preloadAudio.load();}preloadAudio=new Audio();preloadAudio.preload='metadata';preloadAudio.src=manifest[book.id+'/'+(n+1)];}catch{}
  }
}
function render({direction=0,rememberTime=0,manual=false}={}){
  const p=book.pages[index],oldSource=pageImage.getAttribute('src');stopAudio();
  restoreTime=Number.isFinite(rememberTime)?Math.max(rememberTime,0):0;
  $('pageFrame').querySelectorAll('.turning-page,.opening-cover').forEach(el=>el.remove());
  $('pageFrame').classList.remove('turn-in');
  $('title').textContent=book.title;
  $('pageLoading').hidden=false;
  const thisToken=token;
  pageImage.onload=()=>{if(token===thisToken)$('pageLoading').hidden=true;};
  pageImage.onerror=()=>{if(token===thisToken){$('pageLoading').hidden=true;$('status').textContent='Sayfa görseli yüklenemedi. Bağlantını kontrol et.';}};
  pageImage.alt=book.title+', sayfa '+(index+1);
  pageImage.src=p.image;
  if(pageImage.complete&&pageImage.naturalWidth)$('pageLoading').hidden=true;
  if(direction&&oldSource&&!reduced()&&zoomFactor===1){
    const old=new Image();old.alt='';old.src=oldSource;old.className='turning-page'+(direction<0?' backward':'');
    $('pageFrame').append(old);$('pageFrame').classList.add('turn-in');
    setTimeout(()=>{old.remove();$('pageFrame').classList.remove('turn-in');},650);
  }
  zoomFactor=1;applyZoom();stage.scrollTop=0;stage.scrollLeft=0;
  $('number').textContent=(index+1)+' / '+book.pages.length;$('pageProgress').max=book.pages.length;$('pageProgress').value=index+1;
  $('prev').disabled=index===0;$('next').disabled=index===book.pages.length-1;
  const has=!!manifest[getKey()];$('listen').disabled=!has;
  $('status').textContent=has?'Seslendirme hazır':p.story?'Bu sayfa için seslendirme bulunamadı.':'';
  updateBookmark();
  if(sheet.open&&sheetKind==='text')renderTranscript();
  if(sheet.open&&sheetKind==='gallery')updateGallerySelection();
  capturePosition(true);
  prefetch();
  if(manual&&prefs.turnSound)playTurnSound();
}
function move(n){if(!reader.open||!book||opening||closing)return;const j=index+n;if(j>=0&&j<book.pages.length){capturePosition(true);index=j;render({direction:n,manual:true});}}
function goto(i){if(!reader.open||!book||i===index)return;const old=index;capturePosition(true);index=safePage(book,i);render({direction:index-old,manual:true});}
let playingRequestToken=null;
async function playPage(){
  if(!book||!reader.open||playingRequestToken===token)return;
  const k=getKey(),src=manifest[k];if(!src)return;
  cancelSpeech();
  if(activeKey===k&&!audio.paused&&!audio.ended){audio.pause();capturePosition(true);return;}
  if(activeKey!==k||audio.error){
    activeKey=k;audio.src=src;audio.playbackRate=Number(prefs.speed);
  }else if(audio.ended){audio.currentTime=0;restoreTime=0;}
  const myToken=token;
  playingRequestToken=myToken;$('status').textContent='Ses yükleniyor…';
  try{await audio.play();if(token===myToken&&activeKey===k){$('status').textContent='Seslendiriliyor';updatePlayButton();}}
  catch{if(token===myToken&&activeKey===k){$('status').textContent='Ses başlatılamadı. Dinle düğmesine tekrar dokun.';updatePlayButton();}}
  finally{if(playingRequestToken===myToken)playingRequestToken=null;}
}
audio.addEventListener('loadedmetadata',()=>{
  if(!reader.open||activeKey!==getKey())return;
  if(restoreTime>0&&Number.isFinite(audio.duration)&&restoreTime<audio.duration){try{audio.currentTime=restoreTime;}catch{}}
  restoreTime=0;
  if(Number.isFinite(audio.duration)){
    $('seek').max=audio.duration;$('timeTotal').textContent=timeLabel(audio.duration);
    $('seekRow').hidden=false;$('back10').disabled=false;$('forward10').disabled=false;
  }
  audio.playbackRate=Number(prefs.speed);updatePlayButton();
});
audio.addEventListener('timeupdate',()=>{
  if(!reader.open||activeKey!==getKey())return;
  $('seek').value=audio.currentTime;$('timeNow').textContent=timeLabel(audio.currentTime);
  capturePosition();updatePlayButton();
});
audio.addEventListener('play',()=>{if(activeKey===getKey()&&reader.open){updatePlayButton();requestWake();}});
audio.addEventListener('pause',()=>{updatePlayButton();releaseWake();if(reader.open&&activeKey===getKey()&&!audio.ended){$('status').textContent='Duraklatıldı';capturePosition(true);}});
audio.addEventListener('waiting',()=>{if(reader.open&&activeKey===getKey())$('status').textContent='Ses yükleniyor…';});
audio.addEventListener('playing',()=>{if(reader.open&&activeKey===getKey())$('status').textContent='Seslendiriliyor';});
audio.addEventListener('error',()=>{if(reader.open&&activeKey===getKey()){$('status').textContent='Ses dosyası yüklenemedi. Tekrar dene.';updatePlayButton();}});
audio.addEventListener('ended',()=>{
  // Same behavior as original: only when auto is checked, find the next page with saved narration.
  if(!reader.open||!book||!activeKey||activeKey!==getKey()||!audio.ended)return;
  const next=findNextAudio(book,index);
  restoreTime=0;capturePosition(true);
  if(next<0){$('status').textContent='Hikâye seslendirmesi tamamlandı';updatePlayButton();celebrate();return;}
  $('status').textContent='Sayfa seslendirmesi tamamlandı';updatePlayButton();
  if(!$('auto').checked)return;
  const old=index;index=next;render({direction:next-old});
  // Do not re-click or reload the old source; begin the newly selected page.
  playPage();
});
function seekBy(delta){if(activeKey!==getKey()||!Number.isFinite(audio.duration))return;audio.currentTime=Math.max(0,Math.min(audio.duration,audio.currentTime+delta));capturePosition(true);}
async function requestWake(){
  if(!prefs.keepAwake||!('wakeLock' in navigator)||wake||wakePending||document.visibilityState!=='visible'||audio.paused||!reader.open)return;
  wakePending=true;
  try{const lock=await navigator.wakeLock.request('screen');if(audio.paused||!reader.open||!prefs.keepAwake)await lock.release();else{wake=lock;lock.addEventListener('release',()=>{if(wake===lock)wake=null;});}}
  catch{}finally{wakePending=false;}
}
function releaseWake(){if(wake){const old=wake;wake=null;old.release().catch(()=>{});}}
function playTurnSound(){
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
  try{
    const c=currentTurnSound||(currentTurnSound=new AC());if(c.state==='suspended')c.resume().catch(()=>{});
    const len=Math.floor(c.sampleRate*.14),buf=c.createBuffer(1,len,c.sampleRate),d=buf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.sin(Math.PI*i/len)*.045;
    const s=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain();s.buffer=buf;filter.type='bandpass';filter.frequency.value=1900;filter.Q.value=.6;gain.gain.value=.45;s.connect(filter).connect(gain).connect(c.destination);s.start();
  }catch{}
}
function setImmersive(value){
  immersive=!!value;reader.classList.toggle('immersive',immersive);$('full').setAttribute('aria-pressed',String(immersive));$('full').textContent=immersive?'↙':'⛶';$('full').setAttribute('aria-label',immersive?'Tam ekrandan çık':'Tam ekran');
}
async function toggleFull(){
  if(!reader.open)return;
  if(immersive){
    setImmersive(false);
    if(fallbackFocus){fallbackFocus=false;focusEnabled=false;$('focusMode').setAttribute('aria-pressed','false');showControls(false);}
    if(document.fullscreenElement&&document.exitFullscreen)try{await document.exitFullscreen();}catch{}
    nativeFullscreen=false;return;
  }
  // Use root fullscreen, since the reader itself is a dialog. Unsupported
  // browsers instead get viewport-filling reading with hideable controls.
  setImmersive(true);
  if(document.fullscreenEnabled&&document.documentElement.requestFullscreen){
    try{await document.documentElement.requestFullscreen();nativeFullscreen=!!document.fullscreenElement;}catch{nativeFullscreen=false;}
  }
  if(!reader.open){if(document.fullscreenElement&&document.exitFullscreen)document.exitFullscreen().catch(()=>{});return;}
  if(!nativeFullscreen){
    if(!focusEnabled){fallbackFocus=true;focusEnabled=true;$('focusMode').setAttribute('aria-pressed','true');}
    $('status').textContent='Tam ekran okuma modu · Kontroller için ekrana dokun';
    showControls();
  }
}
document.addEventListener('fullscreenchange',()=>{
  if(!document.fullscreenElement&&nativeFullscreen){nativeFullscreen=false;setImmersive(false);}
});
function hideFocus(){
  if(!focusEnabled||!reader.open||sheet.open||document.activeElement?.matches('input,select,textarea'))return;
  // Do not hide focused controls for keyboard/assistive users.
  if(document.activeElement?.matches(':focus-visible'))return;
  reader.classList.add('focus-hidden');$('showControls').hidden=false;
}
function showControls(schedule=true){
  reader.classList.remove('focus-hidden');$('showControls').hidden=true;
  clearTimeout(focusTimer);
  if(focusEnabled&&schedule)focusTimer=setTimeout(hideFocus,4200);
}
function toggleFocus(){
  focusEnabled=!focusEnabled;$('focusMode').setAttribute('aria-pressed',String(focusEnabled));
  if(focusEnabled){$('status').textContent='Odak modu açık. Kontroller için ekrana dokun.';showControls();}
  else showControls(false);
}
function celebrate(){
  if(!book||completed.has(book.id))return;
  completed.add(book.id);saveState();showControls(false);$('celebration').hidden=false;
  if(!reduced()){
    const box=make('div','confetti');
    for(let i=0;i<28;i++){const piece=make('i');piece.style.setProperty('--left',Math.random()*100+'%');piece.style.setProperty('--color',['#dcb96d','#54876a','#db8f8c','#b6c8df','#c6afdc'][i%5]);piece.style.setProperty('--delay',Math.random()*.25+'s');box.append(piece);}
    $('celebration').before(box);setTimeout(()=>box.remove(),2100);
  }
}
function cleanupReader(){
  $('pageFrame').querySelectorAll('.turning-page,.opening-cover').forEach(el=>el.remove());
  stopAudio();cancelSpeech();clearTimeout(focusTimer);focusEnabled=false;$('focusMode').setAttribute('aria-pressed','false');showControls(false);
  if(sheet.open)sheet.close();
  if(document.fullscreenElement&&document.exitFullscreen)document.exitFullscreen().catch(()=>{});
  nativeFullscreen=false;fallbackFocus=false;setImmersive(false);$('celebration').hidden=true;
  if(preloadAudio){preloadAudio.removeAttribute('src');preloadAudio.load();preloadAudio=null;}
  updateContinue();renderShelves();
}
async function closeBook(){
  if(!reader.open||closing)return;
  closing=true;
  capturePosition(true);const b=book,from=pageImage.getBoundingClientRect();
  stopAudio();clearTimeout(focusTimer);
  try{
    if(!reduced()&&zoomFactor===1){
      $('pageFrame').querySelectorAll('.turning-page,.opening-cover').forEach(el=>el.remove());
      const cover=new Image();cover.src=b.pages[0].image;cover.className='closing-cover';cover.alt='';
      $('pageFrame').append(cover);
      await new Promise(resolve=>setTimeout(resolve,290));cover.remove();
    }
    reader.close();cleanupReader();
    const target=$('shelves').querySelector('[data-book="'+b.id+'"] .book-cover');
    if(target&&target.getBoundingClientRect().width){
      const rect=target.getBoundingClientRect();if(rect.bottom>=0&&rect.top<innerHeight)animateFlight(b,from,rect,true);
      target.focus({preventScroll:true});
    }else if(returnElement?.isConnected)returnElement.focus({preventScroll:true});
  }finally{closing=false;}
}
reader.addEventListener('cancel',e=>{e.preventDefault();closeBook();});
reader.addEventListener('close',()=>{if(activeKey||immersive||focusEnabled)cleanupReader();});
function openSheet(kind,title){
  sheetKind=kind;$('sheetTitle').textContent=title;$('sheetBody').replaceChildren();
  if(!sheet.open)sheet.showModal();sheet.scrollTop=0;showControls(false);
}
sheet.addEventListener('close',()=>{sheetKind='';showControls();});
function renderTranscript(){
  const p=book.pages[index];const body=$('sheetBody');body.replaceChildren();
  body.append(make('p','sheet-note',book.title+' · Sayfa '+(index+1)));
  body.append(make('p','transcript',p.text||'Bu sayfada erişilebilir metin bulunmuyor.'));
  body.append(button('pill outline report-page','Bu sayfada hata bildir','Bu sayfada hata bildir',()=>feedbackSheet(book,index)));
}
function textSheet(){openSheet('text','Sayfanın metni');renderTranscript();}
function updateGallerySelection(){
  $('sheetBody').querySelectorAll('[data-page]').forEach(el=>{const yes=Number(el.dataset.page)===index;if(yes)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
}
function gallerySheet(){
  openSheet('gallery','Sayfa galerisi');const body=$('sheetBody');const grid=make('div','gallery-grid');
  const onlyMarked=button('pill outline','Ayraçlarım','Yalnızca ayraçlarımı göster',()=>{markedOnly=!markedOnly;draw();});let markedOnly=false;
  body.append(onlyMarked,make('p','sheet-note','Okumak istediğin sayfaya dokun.'),grid);
  function draw(){
    onlyMarked.textContent=markedOnly?'Tüm sayfalar':'Ayraçlarım';onlyMarked.setAttribute('aria-pressed',String(markedOnly));grid.replaceChildren();
    const bookmarked=Array.isArray(marks[book.id])?marks[book.id]:[];
    book.pages.forEach((p,i)=>{
      if(markedOnly&&!bookmarked.includes(i))return;
      const t=button('thumb','',book.title+', sayfa '+(i+1)+(manifest[book.id+'/'+(i+1)]?', sesli':''),()=>{sheet.close();goto(i);});
      t.dataset.page=String(i);const img=new Image();img.src=p.image;img.alt='';img.loading='lazy';img.decoding='async';
      t.append(img,make('span','',String(i+1)+(bookmarked.includes(i)?' ♦':'')+(manifest[book.id+'/'+(i+1)]?' 🔊':'')));grid.append(t);
    });if(!grid.children.length)grid.append(make('p','sheet-note','Henüz ayracın yok.'));updateGallerySelection();
  }
  draw();
}
function settingRow(body,label,key,options=null){
  const row=make('label','setting');row.append(make('span','',label));
  if(options){
    const sel=document.createElement('select');sel.setAttribute('aria-label',label);
    options.forEach(([v,t])=>{const o=new Option(t,String(v));sel.add(o);});sel.value=String(prefs[key]);
    sel.addEventListener('change',()=>{prefs[key]=Number(sel.value);saveState();applySettings();});row.append(sel);
  }else{
    const inp=document.createElement('input');inp.type='checkbox';inp.checked=!!prefs[key];inp.setAttribute('aria-label',label);
    inp.addEventListener('change',()=>{prefs[key]=inp.checked;saveState();applySettings();if(key==='keepAwake'){if(inp.checked)requestWake();else releaseWake();}});row.append(inp);
  }
  body.append(row);
}
function settingsSheet(){
  openSheet('settings','Okuma ayarları');const body=$('sheetBody'),list=make('div','settings-list');body.append(list);
  settingRow(list,'Seslendirme hızı','speed',speeds.map(x=>[x,String(x).replace('.',',')+'×']));
  settingRow(list,'Metin boyutu','textSize',[[.9,'Küçük'],[1.05,'Normal'],[1.25,'Büyük'],[1.5,'Çok büyük'],[1.75,'Ekstra büyük']]);
  settingRow(list,'Karanlık tema','dark');settingRow(list,'Yüksek kontrast','contrast');
  settingRow(list,'Animasyonları azalt','reduced');settingRow(list,'Sayfa çevirme sesi','turnSound');
  settingRow(list,'Yatay ekranda çift sayfa önizleme','spread');settingRow(list,'Dinlerken ekranı açık tut','keepAwake');
  body.append(make('p','sheet-note','Ekranı açık tutma ve tam ekran, cihazın tarayıcı desteğine bağlıdır. Okuma ayarları ve ayraçlar yalnızca bu cihazda saklanır.'));
}
const FEEDBACK_KEY='546845bc-9315-4b71-8e30-9b5902c34e6a'; // Web3Forms public form identifier
let feedbackSending=false;
const AI_NOTE='Hikâye seslendirmeleri ve erişilebilir metinler yapay zekâ destekli teknolojiler kullanılarak hazırlanmıştır. Telaffuz, vurgu, metin tanıma veya seslendirme kaynaklı farklılıklar bulunabilir. Böyle durumlarda kitabın orijinal metni esas alınmalıdır.';
function siteLink(text,url){
  const a=make('a','institution-link',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
}
function infoSection(body,title){
  const section=make('section','info-section');section.append(make('h3','',title));body.append(section);return section;
}
function projectSheet(){
  openSheet('project','Birlikte Çiziyor, Birlikte Yazıyoruz');const body=$('sheetBody');
  const intro=make('div','about-hero'),logo=make('span','brand-logo about-logo'),image=new Image();
  image.src='bartin-universitesi-logo.webp';image.alt='Bartın Üniversitesi logosu';logo.append(image);
  intro.append(logo,make('strong','','Bartın Üniversitesi'),make('span','','Bilgi ve Belge Yönetimi Bölümü'),make('span','sheet-note','Gönüllülük Projesi · 2026'));body.append(intro);
  const stats=make('div','project-stats');
  for(const [number,label] of [['12','Çocuk'],['12','Özgün kitap'],['144','Sesli sayfa']]){
    const stat=make('div','project-stat');stat.append(make('strong','',number),make('span','',label));stats.append(stat);
  }
  body.append(stats);
  const project=infoSection(body,'Projemiz hakkında');
  project.append(make('p','','Birlikte Çiziyor, Birlikte Yazıyoruz; Bartın Üniversitesi Bilgi ve Belge Yönetimi Bölümü öğrencilerinin gönüllülük dersi kapsamında yürüttüğü, çocukların hayal gücünü ve kendilerini sanatsal yollarla ifade etmelerini destekleyen bir projedir.'),make('p','','Bartın Üniversitesi Özel Eğitim Uygulama ve Araştırma Merkezinde çocuklarla gerçekleştirilen çizim çalışmaları, onların hayallerinden ilham alan 12 özgün hikâye kitabına dönüştürüldü. Bu dijital kütüphane, kitaplara ücretsiz erişimi ve sesli okuma yoluyla okuma kültürüne katılımı desteklemek amacıyla hazırlandı.'));
  const advisor=infoSection(body,'Ders sorumlusu ve akademik danışman');
  const card=make('div','advisor-card');card.append(make('strong','','Dr. Öğr. Üyesi Tahir Mete Artar'),make('span','','Bartın Üniversitesi Özel Eğitim Uygulama ve Araştırma Merkezi Müdürü'));advisor.append(card);
  const team=infoSection(body,'Proje ekibi'),grid=make('div','team-grid');
  for(const [name,role] of [['Ahmet DİLEKCİ','Grup Sözcüsü'],['Emirhan ARSLAN','Proje Gönüllüsü'],['Mustafa DALKA','Proje Gönüllüsü'],['Nurdan AKDİ','Proje Gönüllüsü'],['Süleyman USLU','Proje Gönüllüsü'],['Zekiye TAŞKIN','Proje Gönüllüsü']]){
    const member=make('div','team-member');member.append(make('strong','',name),make('span','',role));grid.append(member);
  }
  team.append(grid);
  const thanks=infoSection(body,'Teşekkür');
  thanks.append(make('p','','Hayalleriyle hikâyelerimize renk katan sevgili çocuklarımıza, süreç boyunca bizlere rehberlik eden öğretmenlerimize, akademik danışmanımıza ve projemize katkı sunan herkese içtenlikle teşekkür ederiz.'));
  const institutions=infoSection(body,'Kurumlarımız');
  institutions.append(siteLink('Bartın Üniversitesi','https://www.bartin.edu.tr/'),siteLink('Özel Eğitim Uygulama ve Araştırma Merkezi','https://ozelegitimuam.bartin.edu.tr/'));
  const notes=infoSection(body,'Seslendirme ve erişilebilirlik');
  notes.append(make('p','sheet-note',AI_NOTE),button('pill outline','Geri bildirim gönder','Geri bildirim gönder',()=>feedbackSheet()));
}
function privacySheet(){
  openSheet('privacy','Gizlilik ve KVKK');const body=$('sheetBody');
  let section=infoSection(body,'Dijital kütüphanenin kullanımı');
  section.append(make('p','','Kitapları okumak ve dinlemek için üyelik veya oturum açmak gerekmez. Favoriler, ayraçlar, okuma konumu ve okuma tercihleri cihazınızın tarayıcısında yerel olarak saklanır. Tarayıcınızın site verilerini temizleyerek bu bilgileri silebilirsiniz.'));
  section=infoSection(body,'Geri bildirim ve teknik veriler');
  section.append(make('p','','Geri bildiriminiz, gönder düğmesine bastığınızda Web3Forms hizmetine iletilir ve proje iletişim e-posta adresine yönlendirilir. Form yalnızca bildirim konusu, isteğe bağlı kitap ve sayfa bilgisi ile mesajınızı ister. Ad, e-posta, telefon veya başka kişisel bilgi istenmez. Lütfen çocuklara ait kişisel veya hassas bilgiler paylaşmayın.'),make('p','','Web3Forms, bildiriminizi ve bağlantıya ilişkin teknik bilgileri işleyebilir ve kayıtları kendi saklama ayarlarına göre tutabilir. GitHub Pages üzerinden yayımlanan siteye yapılan ziyaretlerde GitHub, güvenlik amacıyla IP adreslerini kaydedebilir.'),siteLink('Web3Forms gizlilik politikası','https://web3forms.com/privacy'),siteLink('GitHub gizlilik bildirimi','https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement'));
  section=infoSection(body,'Kişisel verilerin korunması');
  section.append(make('p','','Çocukların mahremiyetine ve kişisel verilerinin korunmasına özen gösterilmesi projenin temel ilkelerindendir.'),make('p','sheet-note','Bu açıklama kütüphanenin kullanımına ilişkin genel bilgilendirmedir. Veri sorumlusu, işleme amaçları ve hukuki sebepler, aktarım ve başvuru yolları gibi ayrıntılar yayımlama koşulları netleştiğinde yetkili kurumca ayrıca açıklanmalıdır.'),siteLink('Kişisel Verileri Koruma Kurumu','https://www.kvkk.gov.tr/'));
}
function accessSheet(){
  openSheet('access','Erişilebilirlik');const body=$('sheetBody');
  let section=infoSection(body,'Herkes için hikâyeler');
  section.append(make('p','','Kitaplar mobil cihazlarda ve bilgisayarlarda okunabilir. Hazırlanmış hikâye kayıtları, otomatik okuma, ses hızını ayarlama, erişilebilir sayfa metni, yakınlaştırma, karanlık tema, yüksek kontrast ve azaltılmış hareket seçenekleri sunulur. Tam ekran ve ekranı açık tutma desteği kullanılan tarayıcıya bağlıdır.'));
  section=infoSection(body,'Seslendirmeler ve metinler hakkında');
  section.append(make('p','',AI_NOTE));
  section=infoSection(body,'Bir sorunla mı karşılaştınız?');
  section.append(make('p','','Eksik kelime, telaffuz, sayfa metni, ses veya erişilebilirlik sorunlarını bize bildirebilirsiniz.'),button('pill primary','Geri bildirim gönder','Geri bildirim gönder',()=>feedbackSheet()));
}
function feedbackSheet(selectedBook=null,selectedIndex=null){
  openSheet('feedback','Geri bildirim');const body=$('sheetBody');
  body.append(make('p','feedback-intro','Bir hata fark ettiyseniz veya bir öneriniz varsa bizimle paylaşabilirsiniz.'));
  const form=make('form','feedback-form');
  const category=make('select',''),bookSelect=make('select',''),page=make('input',''),message=make('textarea','');
  category.required=true;
  for(const t of ['Seslendirme / telaffuz','Metin / OCR','Sayfa veya görsel','Erişilebilirlik','Genel öneri / diğer'])category.add(new Option(t,t));
  category.value=selectedBook?'Seslendirme / telaffuz':'Genel öneri / diğer';
  bookSelect.add(new Option('Genel / kitap seçiniz',''));
  for(const b of books)bookSelect.add(new Option(b.title,b.id));
  bookSelect.value=selectedBook?.id||'';
  page.type='number';page.min='1';page.step='1';page.placeholder='İsteğe bağlı';
  function updatePage(){const b=books.find(x=>x.id===bookSelect.value);page.disabled=!b;if(b)page.max=String(b.pages.length);else page.value='';}
  bookSelect.addEventListener('change',()=>{page.value='';updatePage();});updatePage();
  if(selectedBook&&Number.isInteger(selectedIndex))page.value=String(selectedIndex+1);
  message.required=true;message.maxLength=1500;message.rows=5;message.placeholder='Sorunu veya önerinizi kısaca açıklayın.';
  function field(label,input){const row=make('label','feedback-field');row.append(make('span','',label),input);form.append(row);}
  field('Bildirim konusu',category);field('Kitap',bookSelect);field('Sayfa (PDF sıra numarası)',page);field('Mesajınız',message);
  form.append(make('p','sheet-note','Lütfen kişisel veya hassas bilgiler paylaşmayın. Mesajınız Web3Forms aracılığıyla proje ekibine iletilir.'),siteLink('Web3Forms gizlilik politikası','https://web3forms.com/privacy'));
  const send=make('button','pill primary','Gönder');send.type='submit';form.append(send);
  const status=make('p','sheet-note');status.setAttribute('role','status');status.setAttribute('aria-live','polite');form.append(status);
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(feedbackSending){status.textContent='Önceki gönderim sürüyor. Lütfen bekleyin.';return;}
    const b=books.find(x=>x.id===bookSelect.value),content=message.value.trim(),n=page.value?Number(page.value):null;
    if(!content||content.length>1500){status.textContent='Lütfen 1–1500 karakter arasında bir mesaj yazın.';message.focus();return;}
    if(b&&n!==null&&(!Number.isInteger(n)||n<1||n>b.pages.length)){status.textContent='Lütfen geçerli bir sayfa numarası yazın.';page.focus();return;}
    const payload={access_key:FEEDBACK_KEY,subject:'Dijital kütüphane — '+category.value,'Bildirim konusu':category.value,'Kitap':b?b.title:'Genel','PDF sayfası':b&&n!==null?String(n):'Belirtilmedi',message:content};
    feedbackSending=true;send.disabled=category.disabled=bookSelect.disabled=page.disabled=message.disabled=true;send.textContent='Gönderiliyor…';status.textContent='Mesajınız iletiliyor, lütfen bekleyin.';
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),25000);
    try{
      const response=await fetch('https://api.web3forms.com/submit',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(payload),signal:controller.signal});
      const data=await response.json().catch(()=>null);
      if(response.ok&&data?.success===true){
        status.textContent='Geri bildiriminiz alındı! Hikâyelerimizi daha iyi hâle getirmemize katkı sağladığınız için teşekkür ederiz.';
        message.value='';
      }else if(response.status===429){
        status.textContent='Gönderim sınırına ulaşıldı. Mesajınız gönderilmedi. Lütfen daha sonra tekrar deneyin.';
      }else if(response.ok){
        status.textContent='Gönderim sonucu doğrulanamadı. Mesajınız silinmedi; lütfen daha sonra kontrol edin.';
      }else{
        status.textContent='Geri bildiriminiz alınamadı. Mesajınız korundu; daha sonra tekrar deneyebilirsiniz.';
      }
    }catch(err){
      status.textContent=err.name==='AbortError'?'Gönderim zaman aşımına uğradı; sonucu doğrulayamadık. Mesajınız silinmedi.':'Bağlantı nedeniyle gönderim sonucu doğrulanamadı. Mesajınız silinmedi.';
    }finally{clearTimeout(timer);feedbackSending=false;send.disabled=category.disabled=bookSelect.disabled=message.disabled=false;updatePage();send.textContent='Gönder';}
  });
  body.append(form);
}
$('listen').onclick=playPage;$('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);
$('close').onclick=closeBook;$('full').onclick=toggleFull;$('gallery').onclick=gallerySheet;
$('bookmark').onclick=()=>{if(!book)return;const s=new Set(Array.isArray(marks[book.id])?marks[book.id]:[]);if(s.has(index))s.delete(index);else s.add(index);marks[book.id]=[...s];saveState();updateBookmark();};
$('seek').oninput=()=>{if(activeKey===getKey()&&Number.isFinite(audio.duration)){audio.currentTime=Number($('seek').value);capturePosition(true);}};
$('back10').onclick=()=>seekBy(-10);$('forward10').onclick=()=>seekBy(10);
$('auto').onchange=()=>{prefs.auto=$('auto').checked;saveState();prefetch();};
$('speedQuick').onclick=()=>{prefs.speed=speeds[(speeds.indexOf(Number(prefs.speed))+1)%speeds.length];saveState();applySettings();};
$('zoom').onclick=()=>{zoomFactor=zoomFactor>1?1:1.5;applyZoom();};
$('zoomIn').onclick=()=>{zoomFactor=Math.min(3,zoomFactor+.5);applyZoom();};
$('zoomOut').onclick=()=>{zoomFactor=Math.max(1,zoomFactor-.5);applyZoom();};
$('focusMode').onclick=toggleFocus;$('showControls').onclick=()=>showControls();
$('textOpen').onclick=textSheet;$('settingsHome').onclick=settingsSheet;$('settingsReader').onclick=settingsSheet;
$('project').onclick=projectSheet;$('projectFooter').onclick=projectSheet;$('privacyFooter').onclick=privacySheet;$('accessFooter').onclick=accessSheet;$('feedbackFooter').onclick=()=>feedbackSheet();$('sheetClose').onclick=()=>sheet.close();
$('dismissCelebration').onclick=()=>{$('celebration').hidden=true;showControls();};
$('favoriteFilter').onclick=()=>{favoritesOnly=!favoritesOnly;renderShelves();};
$('randomBook').onclick=()=>{if(books.length)openBook(books[Math.floor(Math.random()*books.length)]);};
reader.addEventListener('pointerdown',()=>{if(focusEnabled)showControls();},{passive:true});
reader.addEventListener('focusin',()=>{if(focusEnabled)showControls();});
let touchStart=null;
stage.addEventListener('touchstart',e=>{if(e.touches.length===1&&zoomFactor===1)touchStart={x:e.touches[0].clientX,y:e.touches[0].clientY};else touchStart=null;},{passive:true});
stage.addEventListener('touchend',e=>{if(!touchStart||!e.changedTouches.length)return;const t=e.changedTouches[0],dx=t.clientX-touchStart.x,dy=t.clientY-touchStart.y;touchStart=null;if(zoomFactor===1&&Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.4){move(dx<0?1:-1);showControls();}},{passive:true});
stage.addEventListener('touchcancel',()=>{touchStart=null;},{passive:true});
stage.addEventListener('click',()=>{if(focusEnabled)showControls();});
document.addEventListener('keydown',e=>{
  if(!reader.open||sheet.open||e.target.matches('input,select,textarea,audio')||e.altKey||e.ctrlKey||e.metaKey)return;
  if(focusEnabled)showControls();
  if(e.key==='ArrowRight'){e.preventDefault();move(1);}else if(e.key==='ArrowLeft'){e.preventDefault();move(-1);}
});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){if(!audio.paused)requestWake();}else capturePosition(true);});
window.addEventListener('pagehide',()=>capturePosition(true));
function onMedia(query,fn){if(query.addEventListener)query.addEventListener('change',fn);else query.addListener(fn);}
onMedia(mobileQuery,()=>{if(books.length)renderShelves();});
onMedia(landscapeQuery,()=>{if(reader.open)updateSpread();});
onMedia(reduceQuery,applySettings);
async function init(){
  applySettings();
  const [b,a]=await Promise.all([fetch('books.json').then(r=>{if(!r.ok)throw Error('Kitap listesi açılamadı');return r.json();}),fetch('audio.json').then(r=>{if(!r.ok)throw Error('Ses listesi açılamadı');return r.json();})]);
  if(!Array.isArray(b)||!b.length||!a||typeof a!=='object')throw Error('Kitap veya ses listesi geçersiz');
  books=b;manifest=a;renderShelves();updateContinue();$('randomBook').disabled=false;$('favoriteFilter').disabled=false;
}
init().catch(e=>{$('shelves').replaceChildren(make('p','book-empty','Kütüphane yüklenemedi. İnternet bağlantını veya yerel sunucuyu kontrol et.'));$('homeStatus').textContent=e.message;});
