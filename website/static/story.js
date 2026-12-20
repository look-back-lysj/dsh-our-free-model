/* A single stage moves from the reader to the larger travel view and back.
   Only places and souvenir IDs persist. No accounts or analytics. */
const guide=document.documentElement.dataset.book==='guide'
const sceneFrame=$('#stage'),seat=$('#berth'),story=$('#journey'),sheet=$('#sheet'),pane=$('#inside'),qr=$('#qr')
const stops=$$('.stop'),chapters=$$('article section'),first=guide?'windows':'north'
const MAPDEST=[['桌面安装包','freight'],['赞助商','north'],['独立本地服务','signal'],['装进 dsh','works'],['核心能力','reef'],['网络与隐私','locks'],['开发与贡献','studio'],['许可证','archive'],['贡献者','lanterns'],['Star 趋势','orbit']]
const names={trip:'海上漫游',harbor:'日落港',afterhours:'夜班列车',haven:'灯塔湾',map:'手册插画',north:'北辰观星台',freight:'货运码头',signal:'山间电台',works:'机车工坊',market:'集市',reef:'珊瑚海',windows:'沿海车厢',isles:'风帆群岛',library:'夜读室',locks:'双瀑水闸',warning:'雨中灯塔',beach:'潮汐沙滩',post:'海边邮局',studio:'零件工房',archive:'海风书库',lanterns:'灯火小镇',orbit:'星轨',trenches:'沉船遗迹'}
const scenic=['trip','harbor','haven','freight','works','signal','isles','reef','trenches','locks','lanterns','north','library','market','archive','studio','post','beach','warning','windows','orbit','afterhours','map']
const islands=[
 ['haven','ferry','flag','点渡轮鸣笛，收下本站印章。','潮汐邮轮',101,145],
 ['works','furnace','gear','点机车的烟囱，给锅炉添一把火。','蒸汽之心',315,88],
 ['signal','radio','bolt','碰一下信号塔，让山谷收到电波。','山谷回音',550,152],
 ['reef','whale','fish','点星鲸潜入海底，再打开宝箱。','星海宝藏',785,96],
 ['lanterns','lantern','lamp','在小镇上空点亮一盏天灯。','万家灯火',736,309],
 ['north','star','star','找到天文台上方最亮的星。','北辰星辉',494,337],
 ['archive','wax','ticket','给案头的信盖上火漆印。','藏书印记',265,279],
 ['post','letter','letter','把信投进红色邮筒，送出纸飞机。','远方来信',90,365]
]
const tasks={trip:'点列车加速，看看下一片海。',harbor:'点点行李，或者拨动右上角的车站时钟。',afterhours:'三件行李在窗台上。拨动时钟可以回到白天。',trenches:'点亮海底的宝箱，拿到星海宝藏。',freight:'打开吊车上的木箱，或者让渡轮鸣笛。',windows:'点窗台上的猫耳包、紫羽帽和咖啡杯。',market:'集市里藏着两位维护者的行李。',library:'翻开桌上的书。',beach:'看看漂流瓶里装了什么。',locks:'点水闸，让鱼群跃出水面。',warning:'为航船点亮雨中的灯塔。',orbit:'挨个点亮星星，用它们弹一段旋律。',studio:'转动齿轮，寻找工坊里的紫羽帽。',map:'点画面里的小岛，打开对应的手册章节。',isles:'试着点亮灯塔，或唤醒海湾里的渡轮。'}
const crew={bag:['猫耳包','Ebony-Vinyl'],hat:['紫羽帽','zixin947'],cup:['绿盖咖啡','look-back-lysj']}
const say={ferry:'渡轮出港',crate:'箱子里有一把金币',radio:'山那边发来了回音',wheel:'传动轮转起来了',furnace:'锅炉点火',gate:'鱼群跃过了水闸',wax:'火漆印已盖好',letter:'纸飞机飞出海港',lantern:'放飞一盏天灯',bottle:'漂流瓶里是一封海上的信',book:'书里夹着一片金叶',jelly:'水母亮起了小灯',star:'星星发出了和声',bell:'发车铃响了',beacon:'灯塔亮了',treasure:'你找到了海底宝藏'}
const key='ofm:searail:v1'
let saveOK=true
function loadRecord(){try{const value=JSON.parse(localStorage.getItem(key)||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}catch{saveOK=false;return {}}}
const record=loadRecord(),items=new Set(Object.keys(crew).filter(k=>record.items?.includes?.(k))),earned=new Set(islands.map(x=>x[0]).filter(k=>record.earned?.includes?.(k)))
if(!Pass.station(record.lastIsland)&&Pass.station(record.place))record.lastIsland=Pass.station(record.place)
if(record.place==='map')record.place=Pass.station(record.lastIsland)
let userSound=false,expected=first,current=first,selected=-1,manual=false,scrollTick=0,nightJob,highlightTime,unlockTime
let returnSpot=0,returnScene=first,lastFocus=null,sequence=0,routeReady=false
function store(){
 try{localStorage.setItem(key,JSON.stringify({items:[...items],earned:[...earned],song:record.song,night:guide?!!record.night:Harbour.dark,place:record.place||'trip',lastIsland:record.lastIsland,calm}))}
 catch{saveOK=false}
}
function hud(msg,delay=2300){
 const frame=story.open||(!sheet.open&&sceneFrame.getBoundingClientRect().top>=0&&sceneFrame.getBoundingClientRect().bottom<innerHeight)
 const n=frame&&!sheet.open?$('#indication'):sheet.open?$('#sheetMessage'):$('#toast')
 if(!n)return
 n.textContent=msg;n.classList.remove('pop','inked');void n.offsetWidth;n.classList.add('pop')
 clearTimeout(n.timer);n.timer=setTimeout(()=>n.classList.remove('pop'),delay)
}
function crumbs(n,x,y,color='#ffd58b'){
 if(calm)return
 for(let i=0;i<n;i++){
  let q=el('i','chips'),dir=Math.PI*2*i/n
  q.style.cssText='top:'+y+'px;left:'+x+'px;--cx:'+(Math.cos(dir)*(10+Math.random()*28))+'px;--cy:'+(Math.sin(dir)*(11+Math.random()*28)+6)+'px;background:'+(['#fff7c2',color,'#f39370','#9dddd7'][i%4])
  document.body.append(q);setTimeout(()=>q.remove(),540)
 }
}
function around(node,color){
 let r=node.getBoundingClientRect();crumbs(10,r.left+r.width*.5,r.top+r.height*.5,color)
}

if(!window.AudioContext&&!window.webkitAudioContext){
 for(const b of [$('#sound'),$('#cabSound')])b.hidden=true
}
function preferSound(){
 const wanted=!userSound
 userSound=SFX.set(wanted)
 if(wanted&&!userSound){hud('此浏览器暂时无法开启音效');return}
 for(const n of [$('#sound'),$('#cabSound')])n.setAttribute('aria-pressed',String(userSound))
 $('#sound').title=$('#sound').ariaLabel=userSound?'关闭音效':'开启音效'
 $('#cabSound').textContent=userSound?'音效开':'音效关'
 if(userSound)SFX.play('bell')
 Score.refresh()
 hud(userSound?'音效已开启':'音效已关闭')
}
function setCalm(value,persist=true){
 calm=value;document.documentElement.classList.toggle('calm',calm)
 const p=$('#motion')
 p.setAttribute('aria-pressed',String(calm));p.title=p.ariaLabel=calm?'恢复动画':'暂停动画'
 $('#cabMotion').textContent=calm?'播放':'暂停'
 if(routeReady)View.redraw()
 if(persist){Score.stop();Score.refresh()}
 Harbour.paint()
 if(persist)store()
}
function timeOfDay(){
 Harbour.set(!Harbour.dark);store();SFX.play('bell')
 hud(Harbour.dark?'星夜港 · 留意天空里的星鲸':'日落港 · 列车即将进站')
}
for(const id of ['sound','cabSound'])$('#'+id).onclick=preferSound
for(const id of ['motion','cabMotion'])$('#'+id).onclick=()=>{setCalm(!calm);hud(calm?'画面已暂停':'画面开始流动')}
reduce.addEventListener('change',()=>setCalm(reduce.matches,false))
if(!guide){
 $('#time').onclick=timeOfDay;$('#lighthouse').onclick=timeOfDay
 $('#catch').onclick=()=>travel('trip')
 Harbour.set(Boolean(record.night))
}
function syncAlbum(){
 $$('.pockets button,[data-relic]').forEach(btn=>{
  const k=btn.dataset.find||btn.dataset.relic
  if(btn.dataset.find)btn.style.backgroundImage='url('+RAIL_DB.sprites[k]+')'
  btn.toggleAttribute('data-found',items.has(k))
  btn.title=crew[k][0]+(items.has(k)?' · '+crew[k][1]:'')
 })
 $$('.hot').forEach(btn=>btn.toggleAttribute('data-found',items.has(btn.dataset.hit)))
 if($('#cabCount'))$('#cabCount').textContent=items.size+' / 3'
 Pass.sync()
 $$('.tally').forEach(el=>el.classList.toggle('new',items.size>0||earned.size>0))
}
function collect(k,nearCover=false){
 const newly=!items.has(k);items.add(k)
 syncAlbum();store()
 if(story.open&&current==='windows')mission(current)
 if(nearCover){Harbour.find(k);SFX.play(({bag:'purr',hat:'wind',cup:'splash'})[k])}
 const hint=crew[k]
 hud(hint[0]+' · '+hint[1])
 if(newly&&items.size===3){
  clearTimeout(nightJob)
  nightJob=setTimeout(()=>{
   if(sheet.open)return
   SFX.play('secret')
   if(nearCover&&!guide&&window.scrollY<innerHeight*.4&&!story.open){Harbour.set(true);store();hud('行李已集齐，夜班列车来了')}
   else if(story.open&&current==='windows')hud('行李已集齐 · 收到夜班车票')
   else {
    hud('行李已集齐 · 去我的收藏搭夜班车')
    const invite=story.open?$('#journey .path [data-open=album]'):$('.tally')
    invite.classList.add('invite')
    setTimeout(()=>invite.classList.remove('invite'),3700)
   }
  },calm?250:1680)
 }
}
for(const b of $$('[data-relic]'))b.onclick=()=>collect(b.dataset.relic,true)
const verbs={ferry:'鸣笛',furnace:'添一把火',radio:'发电波',whale:'跟随星鲸',treasure:'打开宝箱',lantern:'放天灯',star:'连星座',wax:'盖火漆印',letter:'寄出信件'}
function mission(k){
 const i=Pass.idx(k),island=islands[i],found=island&&earned.has(island[0])
 $('#place').textContent=names[k]
 $('#stationId').textContent=k==='trenches'?'第 4 站 · 珊瑚海':island?'第 '+(i+1)+' 站':k==='orbit'&&earned.size===islands.length?'八岛合奏':k==='map'?'手册目录':'自由看景'
 const text=$('#mission'),button=$('#action')
 const need=k==='trenches'?'treasure':island?.[1]
 text.textContent=found?'已盖章 · '+island[4]:tasks[k]||island?.[3]||'点一下发光的物件。'
 button.classList.toggle('onward',!!found)
 button.hidden=false
 $('#showHint').hidden=Score.available()||k==='trip'||k==='map'
 if(island&&!found){
  button.textContent=verbs[need]
  button.onclick=()=>{
   Pass.press(need,button)
   if(earned.has(island[0])){
    const station=sequence
    button.disabled=true
    setTimeout(()=>{if(sequence===station)button.disabled=false},320)
   }
  }
 }else if(island){
  const next=Pass.neighbour(k,1)
  button.textContent=(i===islands.length-1?'回到首站 · ':'下一站 · ')+names[next]
  button.onclick=()=>wander(1)
 }else if(k==='trip'){
  button.textContent='加速';button.onclick=surge
 }else if(k==='windows'){
  const missing=Object.keys(crew).filter(id=>!items.has(id)).map(id=>crew[id][0])
  text.textContent=missing.length?'行李 '+items.size+'/3 · '+(items.size?'还差'+missing.join('和'):'点窗台上的三件行李')+'。':'行李 3/3 · 夜班车票已收好。'
  button.hidden=missing.length>0
  $('#showHint').hidden=!missing.length
  button.textContent='搭夜班车'
  button.onclick=()=>mood('afterhours')
 }else if(k==='map'){
  button.textContent='文字目录';button.onclick=()=>openSheet('chapters')
 }else if(Score.available()){
  Score.refresh()
 }else{
  if(k==='orbit')text.textContent='自由演奏 · 集齐八枚印章可开启合奏。'
  button.hidden=true;button.onclick=null
 }
}
function mood(name,dir=1,quiet=false){
 if(!RAIL_DB.worlds[name])return
 const token=++sequence
 clearTimeout(nightJob);clearTimeout(unlockTime);current=name
 sceneFrame.classList.remove('hints')
 $('#indication').classList.remove('pop','inked')
 if(story.open){
  Deck.station(name)
  const stop=Pass.station(name)
  if(stop)record.lastIsland=stop
  story.classList.toggle('chapter-picture',name==='map')
  if(name!=='map'){record.place=name;store()}
  mission(name)
  $('#action').disabled=true
 }else{
  $('#windowName').textContent=names[name]
  $('#trip').title='进入'+names[name]
 }
 Score.enter();Pass.sync()
 sceneFrame.setAttribute('aria-busy','true')
 return View.go(name,dir,quiet).then(()=>{
  if(token!==sequence)return
  routeReady=true;sceneFrame.dataset.scene=name;$('#action').disabled=false
  sceneFrame.setAttribute('aria-busy','false')
  $('#glass').ariaLabel=names[name];syncAlbum();if(calm)View.redraw()
  if(!calm&&story.open&&name!=='trip'&&name!=='orbit')reveal(1920)
  Score.refresh()
 }).catch(()=>{
  if(token!==sequence)return
  sceneFrame.setAttribute('aria-busy','false')
  hud('风景未载入，请重新选择车站')
 })
}
function reveal(delay=4000){
 sceneFrame.classList.add('hints');clearTimeout(highlightTime)
 highlightTime=setTimeout(()=>sceneFrame.classList.remove('hints'),delay)
}
function wander(dir){
 if(!story.open||sheet.open||qr.open||Deck.blocked)return
 const dest=Pass.neighbour(current,dir)
 if(!dest)return
 manual=true
 mood(dest,dir)
}
function goToChapter(i){
 const title=MAPDEST[i]?.[0]
 const row=INDEX.find(([label,path])=>label===title&&path.startsWith('index.html#'))
 if(!row)return
 if(guide)location.href=row[1]
 else jump(row[1].split('#')[1])
}
function shownPlace(){
 const cover=$('#cover')
 if(!story.open&&cover&&cover.getBoundingClientRect().bottom>$('#bar').offsetHeight)return null
 return current
}
function surge(){Seaway.surge(calm);if(calm)View.redraw();SFX.play('horn');hud(calm?'已到下一片海':'列车加速，前往下一片海',1350)}
function nightSwitch(){manual=true;mood(current==='afterhours'?'harbor':'afterhours');SFX.play('bell')}
window.depart=()=>story.open?mood('trip'):travel('trip')
window.onSwipe=wander
window.onWorld=(k,i)=>{
 if(crew[k]){collect(k);return}
 if(k==='clock'){nightSwitch();return}
 if(k==='map'){goToChapter(i);return}
 if(k==='whale'){
  manual=true;hud('跟着星鲸向海底出发');clearTimeout(nightJob)
  nightJob=setTimeout(()=>mood('trenches'),calm?20:610);return
 }
 const island=islands.find(([w,req])=>k==='treasure'&&w==='reef'||w===current&&req===k)
 if(island&&!earned.has(island[0])){
  earned.add(island[0]);store();syncAlbum()
  if(story.open)mission(current)
  Pass.award(islands.indexOf(island))
  if(earned.size===islands.length&&story.open){
   clearTimeout(unlockTime);unlockTime=setTimeout(()=>{if(!sheet.open&&!qr.open&&!document.hidden)openSheet('festival')},1700)
  }
 }else if(say[k])hud(say[k])
}
function travel(k='trip'){Deck.ride(scenic.includes(k)?k:'trip')}
function showRide(k){
 if(!story.open){
  lastFocus=document.activeElement;returnScene=current;returnSpot=scrollY
  seat.style.minHeight=seat.offsetHeight+'px'
  story.prepend($('#dusk'))
  $('#coach').append(sceneFrame)
  story.showModal();story.scrollTop=0
  $('#leave').focus({preventScroll:true})
 }
 manual=true;mood(k,1,true);SFX.play(k==='trip'?'horn':'open')
}
function closeRide(){
 if(!story.open)return
 Score.stop()
 clearTimeout(nightJob);clearTimeout(unlockTime);story.close()
 document.body.prepend($('#dusk'))
 seat.append(sceneFrame);seat.style.removeProperty('min-height')
 manual=false;mood(returnScene,-1,true);SFX.play('close')
 window.scrollTo({top:returnSpot,behavior:'instant'})
 if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true})
 schedule()
}
for(const d of [story,sheet,qr])d.addEventListener('cancel',ev=>{ev.preventDefault();Deck.back()})
$('#leave').onclick=Deck.back
$('#west').onclick=()=>wander(-1);$('#east').onclick=()=>wander(1)
$('#browse').onclick=()=>openSheet('map')
$('#trip').onclick=()=>travel(current)
$('#showHint').onclick=$('#hint').onclick=()=>{
 reveal()
 if(current==='trip'){hud('点车窗加速');return}
 if(Score.available()){sceneFrame.classList.remove('hints');hud('照着亮起的数字，点对应的星星或琴键');return}
 const t=islands.find(j=>j[0]===current)
 hud(tasks[current]||t?.[3]||'试试画面里发光的位置')
}
for(const slot of $$('.pockets button')){
 slot.onclick=()=>{
  let k=slot.dataset.find,pt=View.hot.find(t=>t.key===k)
  if(!pt)pt={key:k,x:k==='bag'?407:k==='hat'?312:209,y:178}
  View.interact(pt,2)
 }
}
function select(i,quiet=false){
 const dir=i>=selected?1:-1;selected=i
 stops.forEach((z,j)=>{
  z.classList.toggle('current',i===j);z.classList.toggle('past',i>j)
  if(i===j)z.setAttribute('aria-current','location');else z.removeAttribute('aria-current')
 })
 const node=chapters[i]
 $('#number').textContent=String(i+1).padStart(2,'0')+' / '+chapters.length
 $('#placename').textContent=node.dataset.label
 expected=node.dataset.scene;manual=false;mood(expected,dir,quiet)
}
let readingPin=null,landing=null,lastWidth=innerWidth
function schedule(){if(!scrollTick)scrollTick=requestAnimationFrame(updateReading)}
function updateReading(){
 scrollTick=0
 if(story.open)return
 document.body.classList.toggle('scrolled',scrollY>22)
 const mobile=innerWidth<=940&&!matchMedia("(max-height:550px) and (orientation:landscape)").matches,nav=$('#bar').offsetHeight
 const dock=nav+(mobile?$('aside').offsetHeight+27:24)
 document.documentElement.style.setProperty('--dock',dock+'px')
 // A portrait viewport has the illustration above the text, a wide one beside it.
 // On rotation keep the same section (or the explicit link that is still landing).
 if(lastWidth!==innerWidth){
  lastWidth=innerWidth
  const pin=landing&&landing.until>performance.now()?landing:readingPin
  if(pin&&pin.node.isConnected){
   const rect=pin.node.getBoundingClientRect()
   window.scrollTo({top:Math.max(0,scrollY+rect.top-dock+rect.height*pin.portion),behavior:'instant'})
  }
 }
 const eye=dock+Math.min(145,(innerHeight-dock)*.27)
 let next=Math.max(0,chapters.findLastIndex(s=>s.getBoundingClientRect().top<eye))
 if(innerHeight+scrollY>=document.documentElement.scrollHeight-8)next=chapters.length-1
 const rect=chapters[next].getBoundingClientRect()
 readingPin=rect.top<eye&&rect.bottom>dock?{node:chapters[next],portion:clamp((dock-rect.top)/Math.max(1,rect.height))}:null
 if(next!==selected)select(next,!routeReady)
 if(!manual){
  const small=[...chapters[next].querySelectorAll('[data-sub]')].filter(n=>n.getBoundingClientRect().top<eye).at(-1)
  const scene=small?.dataset.sub||expected
  if(current!==scene)mood(scene,1,false)
 }
}
function jump(hash,animate=true,push=true){
 const dest=document.getElementById(hash)
 if(!dest)return false
 if(Deck.reading(()=>jump(hash,animate,push)))return true
 const section=dest.closest('section')
 landing=section?{node:dest,portion:0,until:performance.now()+1000}:null
 if(section)select(chapters.indexOf(section),true)
 if(push&&location.hash!=='#'+encodeURIComponent(hash))history.pushState(null,'',hash==='home'?location.pathname+location.search:'#'+encodeURIComponent(hash))
 const margin=hash==='home'?0:hash==='read'?$('#bar').offsetHeight:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dock'))||90
 const top=hash==='home'?0:Math.max(0,dest.getBoundingClientRect().top+scrollY-margin)
 window.scrollTo({top,behavior:animate&&!calm?'smooth':'instant'})
 if(section){section.classList.remove('arrive');void section.offsetWidth;section.classList.add('arrive');section.focus({preventScroll:true})}
 return true
}
function navigate(){
 let hash
 try{hash=decodeURIComponent(location.hash.slice(1))||'home'}catch{return}
 if(hash.startsWith('ride-')&&scenic.includes(hash.slice(5))){
  history.replaceState(null,'',location.pathname+location.search);travel(hash.slice(5))
 }else if(['start','album','demo','map','search','line'].includes(hash)){
  history.replaceState(null,'',location.pathname+location.search);openSheet(hash)
 }
 else jump(hash,false,false)
}
document.addEventListener('click',e=>{
 if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return
 const n=e.target.closest('[data-open],[data-travel],[data-board],a')
 if(!n)return
 if(n.hasAttribute('data-board')){travel(Pass.start());return}
 if(n.dataset.open){openSheet(n.dataset.open);return}
 if(n.dataset.travel){if(n.hasAttribute('data-reprise'))Score.reprise();travel(n.dataset.travel);return}
 if(n.matches('a.qr')){e.preventDefault();Deck.qr();return}
 const h=n.getAttribute('href')||''
 if(h.startsWith('#')&&document.getElementById(decodeURIComponent(h.slice(1)))){
  e.preventDefault();SFX.play('open')
  jump(decodeURIComponent(h.slice(1)))
 }
})
$('#qr button').onclick=Deck.back
for(const dlg of [qr,sheet])dlg.onclick=e=>{if(e.target===dlg&&(!dlg.matches(':hover')||e.clientX<dlg.getBoundingClientRect().left||e.clientX>dlg.getBoundingClientRect().right||e.clientY<dlg.getBoundingClientRect().top||e.clientY>dlg.getBoundingClientRect().bottom))Deck.back()}
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey||sheet.open||qr.open||Deck.blocked||e.target.matches('input,textarea,select'))return
 if(story.open&&current==='orbit'&&/^[1-8]$/.test(e.key)){
  e.preventDefault();if(!e.repeat)$$('.hot')[Number(e.key)-1]?.click();return
 }
 if(e.key==='/'){e.preventDefault();openSheet('search')}
 if(story.open&&Pass.station(current)&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){
  e.preventDefault();wander(e.key==='ArrowRight'?1:-1)
  if(e.target.closest('#itinerary'))$('#itinerary [aria-current]')?.focus({preventScroll:true})
 }
})
for(const b of $$('nav button, .ticket, .stop'))b.addEventListener('pointerenter',()=>SFX.play('hover',stops.indexOf(b)))
addEventListener('scroll',schedule,{passive:true});addEventListener('resize',schedule)
new ResizeObserver(schedule).observe($('#ride'))
function copyButton(block,text,button,wrapper){
 let time
 button.onclick=async()=>{
  let ok=false
  try{await navigator.clipboard.writeText(text);ok=true}catch{
   let sel=getSelection();let r=new Range();r.selectNodeContents(block);sel.removeAllRanges();sel.addRange(r)
   try{ok=document.execCommand('copy')}catch{}if(ok)sel.removeAllRanges()
  }
  clearTimeout(time);button.textContent=ok?'已复制':'手动复制';wrapper.classList.toggle('done',ok)
  if(ok){around(button,'#98dbba');SFX.play('copy');View.signal(1,'ticket')}
  time=setTimeout(()=>{button.textContent='复制';wrapper.classList.remove('done')},1700)
 }
}
for(const pre of $$('pre')){
 const wrap=el('div','receipt'),b=el('button','copy')
 pre.before(wrap);wrap.append(pre,b);b.textContent='复制';b.ariaLabel='复制命令';copyButton(pre,pre.textContent,b,wrap)
}
for(const code of $$('li>code')){
 if(!code.textContent.includes('://'))continue
 let b=el('button','snippet');code.after(b);b.textContent='复制';b.ariaLabel='复制索引地址';copyButton(code,code.textContent,b,code.parentElement)
}
for(const [i,img] of $$('.wall img').entries()){
 const person=img.closest('a')
 if(person){
  const light=()=>{if(current==='lanterns'){View.lantern(i);hud(img.alt+' · 点亮一盏灯',1150)}}
  person.addEventListener('pointerenter',light);person.addEventListener('focus',light)
 }
 const fallback=()=>{let n=img.alt||'?';let t=el('span','avatar');t.textContent=n.slice(0,2).toUpperCase();t.title=n;t.style.setProperty('--t',n.codePointAt(0)%4);img.replaceWith(t)}
 img.addEventListener('error',fallback,{once:true});if(img.complete&&!img.naturalWidth)fallback()
}
for(const img of $$('img[src^="https://img.shields.io/"]')){
 img.addEventListener('error',()=>img.remove(),{once:true})
 if(img.complete&&!img.naturalWidth)img.remove()
}
for(const img of $$('img[src*="api.star-history"]')){
 const recover=()=>{const link=img.closest('a');if(link)link.textContent=img.alt+' ↗'}
 img.addEventListener('error',recover);if(img.complete&&!img.naturalWidth)recover()
}

setCalm(reduce.matches||!!record.calm,false);syncAlbum();updateReading()
addEventListener('load',()=>{updateReading();if(location.hash&&!story.open&&!sheet.open)navigate()},{once:true})
