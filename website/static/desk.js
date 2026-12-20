/* Local tools. Reading and travel are always available without an account. */
const pict=(name,alt='')=>'<img alt="'+alt+'" src="art/'+name+'.png">'
const pages={hall:['海上候车厅','train'],line:['沿途风景','train'],chapters:['本页目录','note'],map:['群岛地图','map'],album:['我的旅行册','ticket'],search:['搜索手册','glass'],start:['选择安装方式','desktop'],demo:['路由体验','screens'],festival:['灯火纪念日','heart'],share:['分享这一站','flag']}
let trial=0
function openSheet(kind){if(Object.hasOwn(pages,kind))Deck.panel(kind)}
function drawSheet(kind){
 if(!Object.hasOwn(pages,kind))return
 $('#navToggle').setAttribute('aria-expanded',String(kind==='hall'));clearTimeout(unlockTime);clearTimeout(nightJob)
 trial++;pane.replaceChildren()
 const [label,icon]=pages[kind]
 sheet.dataset.type=kind;$('#sheetTitle').textContent=label;$('#sheetIcon').src='art/'+icon+'.png'
 $('#sheetMessage').classList.remove('pop')
 if(!sheet.open)sheet.showModal()
 sheet.scrollTop=0;SFX.play('open')
 const render={hall:Station.open,line:linePage,chapters:contentsPage,map:Station.map,album:albumPage,search:searchPage,start:installPage,demo:demoPage,festival:festivalPage,share:sharePage}
 render[kind]()
 if(kind!=='search')$('#closeSheet').focus({preventScroll:true})
 if(kind==='line')requestAnimationFrame(()=>{
  const tile=$('.stop-card[aria-current]')
  if(tile&&sheet.open)sheet.scrollTop=Math.max(0,tile.offsetTop-sheet.clientHeight*.38)
 })
}
sheet.addEventListener('close',()=>{if(sheet.open)return;trial++;$('#navToggle').setAttribute('aria-expanded','false');SFX.play('close')})
$('#closeSheet').onclick=Deck.closeSheets
$('#backSheet').onclick=Deck.back
function contentsPage(){
 const list=el('div','chapter-list')
 for(const [i,item] of stops.entries()){
  const a=item.cloneNode(true)
  a.className='chapter-link'+(i===selected?' active':'')
  list.append(a)
 }
 pane.append(list)
}
function linePage(){
 const field=el('div','all-stops')
 const intro=el('p','note')
 const place=shownPlace()
 intro.textContent=(place?(story.open?'当前在':'手册车窗 · ')+names[place]+'。':'')+'点一扇车窗直接到站，金色标记代表可盖章。'
 pane.append(intro,field)
 const watcher=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){
   watcher.unobserve(e.target)
   View.preview(e.target.dataset.travel,e.target.querySelector('canvas')).catch(()=>{})
  }
 },{root:sheet,rootMargin:'100px'})
 for(let i=0;i<scenic.length;i++){
  const k=scenic[i],b=el('button','stop-card'),n=islands.findIndex(t=>t[0]===k)
  b.dataset.travel=k
  if(k===place)b.setAttribute('aria-current','location')
  const tag=n<0?'':earned.has(k)?'<em class="got">已盖章</em>':'<em>可盖章</em>'
  b.innerHTML='<canvas width="272" height="116" aria-hidden="true"></canvas><span><small>'+String(i+1).padStart(2,'0')+'</small> '+names[k]+'</span>'+tag
  field.append(b);watcher.observe(b)
 }
 sheet.addEventListener('close',()=>watcher.disconnect(),{once:true})
}

function albumPage(){
 const next=Pass.next(),all=earned.size===8
 const proceed=all?(Score.done()?'再奏一遍':'去星轨合奏'):'去'+names[next]
 const lead=all?(Score.done()?'今日曲印 · '+Score.piece()[0]:'今日合奏 · '+Score.piece()[0]):'还差 '+(8-earned.size)+' 枚，点亮整条航线'
 pane.innerHTML='<div class="album-cover"><div><small>SEA RAILWAY　/　OFM</small><strong>'+lead+'</strong></div><button class="chip" data-travel="'+next+'">'+proceed+' →</button></div>'+
 '<div class="counts"><span>'+pict('star')+' 沿途印章</span><b>'+earned.size+' / 8</b></div><div class="stamps"></div>'+
 '<div class="counts"><span>'+pict('bag')+' 窗台行李</span><b>'+items.size+' / 3</b></div><div class="reliclist"></div>'+
 '<div class="footrow"><span class="small">'+(saveOK?'保存在当前浏览器':'当前浏览器仅临时保存')+'</span><button class="subtle" data-open="map">打开群岛地图 →</button></div>'
 if(Score.done()&&all){$('.album-cover').prepend(Pass.seal(8,true));$('.album-cover button').setAttribute('data-reprise','')}
 islands.forEach(([name,goal,art,desc,award],i)=>{
  const got=earned.has(name),btn=el('button','stamp'+(got?' received':''))
  btn.title=got?'重游'+names[name]:desc;btn.dataset.travel=name
  btn.style.setProperty('--ink',Pass.inks[i]);btn.style.setProperty('--tilt',(i%2===1?3:-5)+'deg')
  btn.innerHTML='<span></span><strong>'+names[name]+'</strong><small>'+(got?award:'未盖章')+'</small>'
  btn.querySelector('span').append(Pass.seal(i))
  $('.stamps').append(btn)
 })
 for(const [key,[thing,person]] of Object.entries(crew)){
  const got=items.has(key)
  let b=el('button','souvenir'+(got?' received':''))
  b.innerHTML=pict(key)+'<b>'+thing+'</b><small>'+(got?person:'去沿海车厢找')+'</small>'
  b.dataset.travel=got&&items.size===3?'afterhours':'windows'
  $('.reliclist').append(b)
 }
 const extras=el('div','bonuses')
 if(items.size===3)extras.innerHTML+='<button class="chip" data-travel="afterhours">夜班列车</button>'
 if(all)extras.innerHTML+='<button class="chip" data-open="festival">海湾烟火</button>'
 if(!story.open&&record.place&&scenic.includes(record.place)&&!['trip',next,'afterhours'].includes(record.place))extras.innerHTML+='<button class="chip" data-travel="'+record.place+'">续乘 · '+names[record.place]+'</button>'
 if(extras.children.length)$('.footrow').before(extras)
}
function festivalPage(){
 if(earned.size!==8){albumPage();return}
 pane.innerHTML='<img class="festival" src="art/festival.svg'+(calm?'#still':'')+'" alt="海湾上空绽放的心形烟花"><p>八座岛的灯都亮了。沿着星光弹完今天的《'+Score.piece()[0]+'》，明信片上会多一枚曲印。</p><div class="footrow"><button data-open="album" class="subtle">翻开旅行册</button><button class="chip" data-travel="orbit">去星轨合奏 →</button></div>'
 SFX.play('secret')
}
function route(path){
 const [page,point]=path.split('#')
 if(page!== (guide?'companion.html':'index.html')){location.href=path;return}
 jump(point||'home')
}
function installPage(){
 pane.innerHTML='<p class="note">选好使用方式，直接前往相应的安装步骤。</p><div class="options"></div>'
 const choices=[
  ['desktop','桌面应用','Windows x64 或 Apple Silicon Mac，独立安装。','桌面安装包'],
  ['terminal','独立本地服务','已有完整项目，直接在本机的终端里启动。','独立本地服务'],
  ['plug','DSH 插件','在已有的 DSH 环境中安装，保留现有工作流。','装进-dsh']
 ]
 for(const [art,note,extra,target] of choices){
  const n=el('button','option')
  n.innerHTML=pict(art)+'<span><strong>'+note+'</strong><small>'+extra+'</small></span><b>↗</b>'
  n.onclick=()=>{SFX.play('punch');route('index.html#'+target)}
  $('.options').append(n)
 }
 const links=el('div','footrow'),a=el('a','subtle')
 if(RELEASE){
  const download=el('a','subtle')
  download.href=RELEASE;download.target='_blank';download.rel='noopener noreferrer'
  download.textContent='下载最新发行版 ↗';links.append(download)
 }
 a.href='companion.html#安装遇到问题';a.textContent='安装排错 →';links.append(a);pane.append(links)
}
function searchPage(){
 pane.innerHTML='<label class="sr" for="q">输入关键词</label><input id="q" type="search" autocomplete="off" placeholder="试试「端口」「隐私」或「插件」"><div class="keywords"></div><div id="hits"></div>'
 const field=$('#q'),box=$('#hits')
 function find(){
  const term=field.value.trim().toLowerCase();box.replaceChildren()
  const rows=INDEX.map(([label,dest,all])=>[label,dest,all,all.toLowerCase().indexOf(term)])
   .filter(x=>x[3]>=0).sort((a,b)=>Number(b[0].toLowerCase().includes(term))-Number(a[0].toLowerCase().includes(term)))
  for(const [label,dest,all,index] of rows){
   const b=el('button','result'),title=el('strong'),text=el('small')
   title.textContent=(dest.startsWith('companion')?'速查  /  ':'手册  /  ')+label
   const start=Math.max(0,index-18)
   text.textContent=(start?'…':'')+all.slice(start,start+84)
   b.append(title,text);b.onclick=()=>route(dest);box.appendChild(b)
  }
  if(!rows.length){const p=el('p','nothing');p.textContent='没有找到相关内容，试试短一点的关键词。';box.append(p)}
 }
 for(const kw of ['Windows','端口','免费车道','模型','API Key','隐私']){
  const b=el('button');b.textContent=kw;b.onclick=()=>{field.value=kw;find();field.focus()};$('.keywords').append(b)
 }
 field.oninput=find;field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)box.querySelector('button')?.click()}
 find();field.focus()
}
function demoPage(){
 pane.innerHTML='<p class="note">用两条示例线路看看模型路由的选择过程。仅在浏览器演示，不会发送真实请求。</p>'+
 '<div class="choices" role="group" aria-label="路由策略"><button data-mode="fallback" aria-pressed="true">优先顺序</button><button data-mode="round-robin" aria-pressed="false">轮换起点</button></div>'+
 '<div class="switchboard"><div>'+pict('desktop')+'<span>工具</span></div><i></i><div>'+pict('train')+'<b>OFM</b></div><i></i><div class="outputs"><span class="lineA">模型 A</span><span class="lineB">模型 B</span></div></div>'+
 '<label class="limiter"><input type="checkbox" id="limit"> 模拟模型 A 遇到限流</label><p id="explain" role="status"></p><div class="footrow"><a class="subtle" href="index.html#核心能力">查看核心能力</a><button id="send" class="chip">模拟一次请求</button></div>'
 let n=0,policy='fallback'
 const board=$('.switchboard'),hint=$('#explain'),go=$('#send'),limit=$('#limit')
 function reset(){
  trial++;go.disabled=false;board.className='switchboard';n=0
  $('.lineA').classList.toggle('limited',limit.checked)
  $$('.choices button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===policy)))
  hint.textContent=policy==='fallback'?'每次先试 A。遇到可降级的错误时，再试 B。':'本例每次轮换起点。试着连续发送两次。'
 }
 $$('.choices button').forEach(b=>b.onclick=()=>{policy=b.dataset.mode;reset();SFX.play('punch')})
 limit.onchange=reset;reset()
 go.onclick=async()=>{
  const token=++trial
  const first=policy==='round-robin'&&n%2?'B':'A'
  const fallback=first==='A'&&limit.checked
  n++;go.disabled=true;board.className='switchboard'
  void board.offsetWidth;board.classList.add('rolling')
  SFX.play('open');hint.textContent='第 '+n+' 次 · 经本地网关前往模型 '+first
  const delay=t=>new Promise(r=>setTimeout(r,calm?35:t))
  await delay(570)
  if(trial!==token)return
  board.classList.add('at'+first)
  if(fallback){
   hint.textContent='A 遇到限流，继续尝试 B。';SFX.play('close');await delay(720)
   if(trial!==token)return
   board.classList.remove('atA');board.classList.add('atB')
  }
  SFX.play('copy');hint.textContent='第 '+n+' 次 · '+(fallback?'A 限流，已改走 B。':'由模型 '+first+' 响应。')
  go.disabled=false;go.textContent='再模拟一次'
 }
}
function sharePage(){
 pane.innerHTML='<p>复制链接，对方可以直接到这一站。</p><input id="placeURL" readonly aria-label="这一站的链接">'
 const field=$('#placeURL');field.value=shareLink();field.select()
}
function shareLink(){
 const u=new URL('index.html',location.href);u.hash='ride-'+current;return u.href
}
$('#share').onclick=async()=>{
 try{await navigator.clipboard.writeText(shareLink());hud('这一站的链接已复制');SFX.play('punch')}
 catch{openSheet('share')}
}
$('#postcard').onclick=async()=>{
 const place=current
 if(sceneFrame.dataset.scene!==place){hud('车窗正在切换，请稍候');return}
 try{
  const a=el('canvas'),w=1152,h=680;a.width=w;a.height=h
  const g=a.getContext('2d');g.imageSmoothingEnabled=false
  g.fillStyle='#fff0ce';g.fillRect(0,0,w,h);g.fillStyle='#352c41';g.fillRect(26,26,w-52,476)
  g.drawImage($('#view'),32,32,1088,464)
  g.font='bold 38px system-ui,sans-serif';g.fillText(names[place],33,562)
  g.font='bold 22px system-ui';g.fillStyle='#285960'
  g.fillText(Score.done()?'今日合奏 · '+Score.piece()[0]:'OFM · 海上列车',34,606)
  g.font='bold 18px monospace';g.fillStyle='#76444b'
  g.fillText(Score.date()+'   /   '+earned.size+' OF 8',34,645)
  g.fillStyle='#bc815a'
  for(let j=518;j<h-22;j+=10)g.fillRect(384,j,2,6)
  g.fillStyle='#76444b';g.font='bold 17px monospace';g.fillText('SEA RAILWAY    /    OUR FREE MODEL',416,545)
  for(let i=0;i<9;i++){
   const x=447+i*79
   g.save();g.translate(x,607);g.rotate(i%2===0?-.1:.08)
   if(i===8?!Score.done():!earned.has(islands[i][0]))g.globalAlpha=.17
   g.drawImage(Pass.mark(i),-36,-36,72,72);g.restore()
  }
  const blob=await new Promise(r=>a.toBlob(r,'image/png'))
  if(!blob)throw Error()
  const link=el('a');link.href=URL.createObjectURL(blob)
  link.download='OFM-'+place+'.png';document.body.append(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),25000)
  SFX.play('punch');hud(Score.done()?'明信片已盖上今日曲印':'已生成带沿途印章的明信片')
 }catch{hud('当前浏览器无法保存，请用截屏留念')}
}
