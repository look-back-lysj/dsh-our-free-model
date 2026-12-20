/* Local tools. Reading and travel are always available without an account. */
const pict=(name,alt='')=>'<img alt="'+alt+'" src="art/'+name+'.png">'
const pages={chapters:['本页目录','note'],map:['群岛地图','map'],album:['我的旅行册','ticket'],search:['搜索手册','glass'],start:['选择安装方式','desktop'],demo:['路由体验','screens'],festival:['灯火纪念日','heart'],share:['分享这一站','flag']}
let trial=0
function openSheet(kind){
 if(!Object.hasOwn(pages,kind))return
 menu(false);clearTimeout(unlockTime);clearTimeout(nightJob)
 trial++;pane.replaceChildren()
 const [label,icon]=pages[kind]
 sheet.dataset.type=kind;$('#sheetTitle').textContent=label;$('#sheetIcon').src='art/'+icon+'.png'
 $('#sheetMessage').classList.remove('pop')
 if(!sheet.open)sheet.showModal()
 sheet.scrollTop=0;SFX.play('open')
 const render={chapters:contentsPage,map:atlas,album:albumPage,search:searchPage,start:installPage,demo:demoPage,festival:festivalPage,share:sharePage}
 render[kind]()
 if(kind!=='search')$('#closeSheet').focus({preventScroll:true})
}
sheet.addEventListener('close',()=>{trial++;SFX.play('close')})
$('#closeSheet').onclick=()=>sheet.close()
function contentsPage(){
 const list=el('div','chapter-list')
 for(const [i,item] of stops.entries()){
  const a=item.cloneNode(true)
  a.className='chapter-link'+(i===selected?' active':'')
  list.append(a)
 }
 pane.append(list)
}
function atlas(){
 const loc=islands.findIndex(t=>t[0]===(current==='trenches'?'reef':current))
 pane.innerHTML='<p class="note">选一座岛，点亮沿途的 '+islands.length+' 枚印章。</p><div class="chart"><img width="900" height="464" src="art/chart.png" alt="连接八座海岛的环形航线"></div><div class="atlas-list"></div><div class="footrow"><button class="chip" data-travel="trip">不靠站，随车漫游</button><button class="subtle" data-open="album">旅行册 · '+earned.size+' / 8 →</button></div>'
 const chart=$('.chart'),list=$('.atlas-list')
 islands.forEach(([name,goal,art,desc,award,x,y],i)=>{
  const stamp=earned.has(name)
  for(const site of [chart,list]){
   let n=el('button','destination')
   n.dataset.travel=name;n.title=desc;n.ariaLabel='前往'+names[name]+(stamp?'，已盖章':'')
   n.toggleAttribute('data-got',stamp)
   if(i===loc)n.classList.add('now')
   n.style.setProperty('--x',(x/9)+'%');n.style.setProperty('--y',(y/4.64)+'%')
   n.innerHTML='<b>'+(stamp?'✓':('0'+(i+1)))+'</b><span>'+names[name]+'</span>'
   if(site===list)n.tabIndex=innerWidth>650?-1:0
   site.append(n)
  }
 })
}
function albumPage(){
 pane.innerHTML='<div class="counts"><span>'+pict('star')+' 沿途印章</span><b>'+earned.size+' / 8</b></div><div class="stamps"></div>'+
 '<div class="counts"><span>'+pict('bag')+' 窗台行李</span><b>'+items.size+' / 3</b></div><div class="reliclist"></div>'+
 '<div class="footrow"><span class="small">'+(saveOK?'保存在当前浏览器':'当前浏览器仅临时保存')+'</span><button class="subtle" data-open="map">去地图找印章 →</button></div>'
 for(const [name,goal,art,desc,award] of islands){
  const got=earned.has(name),btn=el('button','stamp'+(got?' received':''))
  btn.title=desc;btn.dataset.travel=name
  btn.innerHTML='<span>'+pict(art)+'</span><strong>'+(got?award:names[name])+'</strong><small>'+(got?'已盖章':'去看看')+'</small>'
  $('.stamps').append(btn)
 }
 for(const [key,[thing,person]] of Object.entries(crew)){
  const got=items.has(key)
  let b=el('button','souvenir'+(got?' received':''))
  b.innerHTML=pict(key)+'<b>'+thing+'</b><small>'+(got?person:'去沿海车厢找')+'</small>'
  b.dataset.travel=got?'afterhours':'windows'
  $('.reliclist').append(b)
 }
 const extras=el('div','bonuses')
 if(items.size===3)extras.innerHTML+='<button class="chip" data-travel="afterhours">夜班列车</button>'
 if(earned.size===8)extras.innerHTML+='<button class="chip" data-open="festival">海湾烟火</button>'
 if(record.place&&scenic.includes(record.place)&&record.place!=='trip')extras.innerHTML+='<button class="chip" data-travel="'+record.place+'">续乘 · '+names[record.place]+'</button>'
 if(extras.children.length)pane.append(extras)
}
function festivalPage(){
 if(earned.size!==8){albumPage();return}
 pane.innerHTML='<img class="festival" src="art/festival.svg'+(calm?'#still':'')+'" alt="海湾上空绽放的心形烟花"><p>八枚印章已经集齐。今晚，海上列车为你多停一站。</p><div class="footrow"><button data-open="album" class="subtle">翻开旅行册</button><button class="chip" data-travel="afterhours">搭上夜班车</button></div>'
 SFX.play('secret')
}
function route(path){
 sheet.close();if(story.open)leave()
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
 try{
  const a=el('canvas'),w=1152,h=628;a.width=w;a.height=h
  const g=a.getContext('2d');g.imageSmoothingEnabled=false
  g.fillStyle='#f9dfac';g.fillRect(0,0,w,h);g.fillStyle='#342944';g.fillRect(26,26,w-52,476)
  g.drawImage($('#view'),32,32,1088,464)
  g.font='bold 38px system-ui,sans-serif';g.fillText(names[current],33,556);g.font='bold 21px monospace';g.fillText('OUR FREE MODEL    /    SEA RAILWAY',34,595)
  g.textAlign='right';g.fillStyle='#854b41';g.font='bold 22px monospace';g.fillText(new Intl.DateTimeFormat('sv-SE').format(new Date())+'    '+earned.size+' / 8',1112,589)
  g.fillStyle='#257065';g.font='bold 24px system-ui';g.fillText('海上列车 · 旅行纪念',1112,553)
  const blob=await new Promise(r=>a.toBlob(r,'image/png'))
  if(!blob)throw Error()
  const link=el('a');link.href=URL.createObjectURL(blob)
  link.download='OFM-'+current+'.png';document.body.append(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),25000)
  SFX.play('punch');hud('明信片已生成')
 }catch{hud('当前浏览器无法保存，请用截屏留念')}
}
