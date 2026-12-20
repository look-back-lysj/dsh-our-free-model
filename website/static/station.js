/* Interactive scenery. Only the open panel loads its painting or runs its lights. */
const Station=(()=>{
 const rand=i=>{const f=Math.sin(i*78.233)*43758.545;return f-Math.floor(f)}
 function glow(g,x,y,r,c){
  const v=g.createRadialGradient(x,y,0,x,y,r)
  v.addColorStop(0,c);v.addColorStop(1,'#ffcb7500')
  g.fillStyle=v;g.fillRect(x-r,y-r,2*r,2*r)
 }
 function light(g,x,y,amp){
  x=Math.round(x);y=Math.round(y)
  g.globalAlpha=clamp(amp);g.fillStyle='#ffdc8c'
  g.fillRect(x-3,y,7,1);g.fillRect(x,y-3,1,7)
  g.fillStyle='#fffed7';g.fillRect(x-1,y-1,3,3);g.globalAlpha=1
 }
 function dial(g){
  const d=new Date()
  g.save();g.translate(320.7,92.8)
  g.fillStyle='#ffe0a6'
  g.beginPath();g.arc(0,0,26,0,TAU);g.fill()
  for(let i=0;i<12;i++){
   g.fillStyle='#482330';g.fillRect(-.8,-26,1.6,i%3?3:5);g.rotate(Math.PI/6)
  }
  function hand(t,end,w,color){
   g.save();g.rotate(t*TAU);g.fillStyle=color;g.fillRect(-w/2,-end,w,end+3);g.restore()
  }
  hand((d.getHours()+d.getMinutes()/60)/12,14,2.7,'#3b2535')
  hand(d.getMinutes()/60,21,1.8,'#3b2535')
  hand(d.getSeconds()/60,22,1,'#b54132')
  g.fillStyle='#513442';g.fillRect(-2,-2,4,4)
  g.fillStyle='#d78c51';g.fillRect(-1,-1,2,2);g.restore()
 }
 function animate(root,w,h,draw){
  const c=el('canvas','living')
  c.width=w;c.height=h;c.setAttribute('aria-hidden','true')
  const g=c.getContext('2d');g.imageSmoothingEnabled=false;root.append(c)
  let last=-100,over=-1,loaded=false,frame,t=0
  const img=root.querySelector('img')
  const paint=()=>{g.clearRect(0,0,w,h);if(loaded)draw(g,t,over)}
  function run(now){
   if(!root.isConnected||!sheet.open)return
   if(!document.hidden&&now-last>43){
    if(!calm)t+=Math.max(0,Math.min((now-last)/1000,.077))
    if(!calm||now-last>980){last=now;paint()}
   }
   frame=requestAnimationFrame(run)
  }
  function start(){
   if(!root.isConnected||loaded)return
   loaded=true;root.classList.add('ready');paint();frame=requestAnimationFrame(run)
  }
  img.addEventListener('load',start,{once:true})
  img.addEventListener('error',()=>root.classList.add('unpainted'),{once:true})
  if(img.complete&&img.naturalWidth)start()
  const finish=()=>cancelAnimationFrame(frame)
  sheet.addEventListener('close',finish,{once:true})
  root.querySelectorAll('button').forEach((btn,i)=>{
   function focus(){
    if(over===i)return
    over=i;paint();SFX.play('hover',i)
   }
   function off(){if(over===i){over=-1;paint()}}
   btn.addEventListener('focus',focus);btn.addEventListener('pointerenter',focus)
   btn.addEventListener('blur',off);btn.addEventListener('pointerleave',off)
   btn.addEventListener('keydown',e=>{
    const forward=e.key==='ArrowRight',back=e.key==='ArrowLeft'
    if(!forward&&!back)return
    e.preventDefault()
    const buttons=root.querySelectorAll('button')
    buttons[(i+(forward?1:-1)+buttons.length)%buttons.length].focus()
   })
  })
 }
 function drawHall(g,t,over){
  dial(g)
  for(const [x,y,r] of [[44,111,31],[732,111,32],[279,205,24],[771,214,21],[677,148,19]]){
   glow(g,x,y,r+3*Math.sin(t*3.4+x),'#ffe2937d')
  }
  for(let i=0;i<35;i++){
   const a=rand(75+i),x=455+rand(i+9)*193,y=73+a*38
   light(g,x,y,Math.sin(t*1.3+i*11)*.71-.27)
  }
  for(let i=0;i<62;i++){
   const x=500+rand(408+i)*133,y=214+rand(i+61)*38
   g.globalAlpha=clamp(.6*Math.sin(t*3+i*11)+.12)
   g.fillStyle=i%2?'#fffbc2':'#a8e9f5'
   g.fillRect((x+Math.sin(t+i)*4)|0,y|0,2+i%6,1)
  }
  g.globalAlpha=1
  g.save();g.beginPath();g.rect(495,181,85,15);g.clip()
  let dx=490+Math.floor((t*18+40)%170)
  for(let j=0;j<4;j++){
   const x=dx-j*16
   g.fillStyle='#4f2838';g.fillRect(x,187,16,5)
   g.fillStyle='#e47753';g.fillRect(x,187,15,4)
   g.fillStyle='#fff3ae';g.fillRect(x+1,188,4,2);g.fillRect(x+7,188,4,2)
  }
  light(g,dx+15,189,.97);g.restore()
  // The wooden timetable records the actual eight island marks, two per line.
  for(let j=0;j<8;j++){
   const x=82+(j%2)*39,y=148+20*Math.floor(j/2)
   const visited=earned.has(islands[j][0])
   g.globalAlpha=visited?1:.57
   g.fillStyle=visited?'#ffeab5':'#bc9972'
   for(let m=0;m<4;m++)g.fillRect(x+m*7,y+(m%2),5,3)
   if(visited)glow(g,x+10,y,10,'#ffd7898c')
  }
  g.globalAlpha=1
  if(over>=0){
   const [x,y]=[[135,169],[336,235],[676,148],[771,219]][over]
   glow(g,x,y,66,'#ffd38580')
   for(let i=0;i<8;i++){
    const p=(t*.5+i*.26)%1
    light(g,x+Math.sin(9*i+p*2)*42,y-59*p,Math.sin(p*Math.PI))
   }
  }
 }
 function open(){
  const last=scenic.includes(record.place)&&record.place!=='trip'?record.place:'trip'
  const onboard=story.open
  const label=onboard?'回到车窗':last==='trip'?'自由旅行':'继续旅行'
  const loc=onboard?current:last
  const ticket=onboard?'data-cabin':'data-travel="'+loc+'"'
  const status=onboard?'当前在'+names[current]:last==='trip'?'海上列车 · 随时出发':'上次停在'+names[last]
  pane.innerHTML='<div class="foyer"><img class="paint" width="1792" height="800" alt="" src="art/hall.webp">'+
    '<button data-open="line"><span>沿途风景</span></button>'+
    '<button '+ticket+'><span>'+label+'</span></button>'+
    '<button data-open="map"><span>群岛地图</span></button>'+
    '<button data-open="album"><span>旅行册</span></button></div>'+
    '<div class="at-station"><span>'+status+'</span><span>印章 '+earned.size+' / 8　行李 '+items.size+' / 3</span></div>'+
    '<div class="shortcuts">'+
    '<button data-open="start">'+pict('desktop')+'下载与安装</button>'+
    '<a href="#read">'+pict('ticket')+'使用手册</a>'+
    '<button data-open="search">'+pict('glass')+'搜索手册</button>'+
    '<button data-open="demo">'+pict('screens')+'功能体验</button>'+
    '<button data-open="chapters">'+pict('note')+'本页目录</button>'+
    '<a target="_blank" rel="noopener" href="'+$('.out').href+'">'+pict('flag')+'GitHub ↗</a></div>'
  if(onboard)$('[data-cabin]').onclick=Deck.closeSheets
  animate($('.foyer'),896,400,drawHall)
 }
 const piers=[[134,160],[293,145],[498,175],[693,151],[652,350],[486,363],[290,331],[119,352]]
 function drawMap(g,t,over){
  for(let i=0;i<piers.length;i++){
   const a=piers[i],b=piers[(i+1)%8]
   const has=earned.has(islands[i][0]),lit=has&&earned.has(islands[(i+1)%8][0])
   let center=i<3?202:i===3?815:i===7?-68:406
   const side=i===3||i===7
   for(let k=1;k<17;k++){
    const p=k/17,q=Math.sin(Math.PI*p)
    const x=side?mix(a[0],b[0],p)*(1-q)+center*q:mix(a[0],b[0],p)
    const y=side?mix(a[1],b[1],p):mix(a[1],b[1],p)*(1-q)+center*q
    if(!lit||x<3||x>765)continue
    g.globalAlpha=.8;g.fillStyle='#35223c';g.fillRect(~~x-2,~~y-2,5,5)
    g.fillStyle='#fff1aa';g.fillRect(~~x-1,~~y-1,3,3)
   }
   g.globalAlpha=1
   if(has||over===i){
    glow(g,...a,19,'#ffca638a');light(g,...a,1)
    if(over===i)for(let j=0;j<5;j++){
     const p=(t*.7+j*.187)%1
     light(g,a[0]+Math.sin(i*3+j*6+p*3)*35,a[1]-30-p*84,Math.sin(p*Math.PI))
    }
   }
  }
  for(const [x,y] of [[97,52],[298,30],[476,10],[635,216],[61,317],[679,210],[459,303]]){
   glow(g,x,y,12+Math.sin(3*t+x)*4,'#ffe696aa')
  }
  for(let j=0;j<110;j++){
   const x=rand(j*4+2)*768,y=j%2?382+rand(j+685)*54:176+rand(j*3)*30
   g.fillStyle='#ffebca';g.globalAlpha=clamp(Math.sin(t*2.4+j)*.86)
   g.fillRect(~~(x+Math.sin(t+2*j)*5),~~y,j%4+1,1)
  }
  g.globalAlpha=1
 }
 function map(){
  const visible=shownPlace(),loc=Pass.idx(visible),next=Pass.next()
  const mapHint=!visible?'从站台出发，点岛屿选站':story.open?'当前在'+names[visible]:'手册车窗 · '+names[visible]
  pane.innerHTML='<div class="map-legend"><strong>印章 '+earned.size+' / 8</strong><span>'+mapHint+'</span></div>'+
   '<div class="chart"><img class="paint" width="1536" height="864" src="art/islands.webp" alt=""></div>'+
   '<div class="footrow"><button class="chip" data-travel="'+next+'">去'+names[next]+' →</button><button class="subtle" data-open="album">翻开旅行册 →</button></div>'
  const chart=$('.chart')
  islands.forEach(([name,goal,art,desc,award],i)=>{
   const got=earned.has(name)
   const b=el('button','destination')
   b.dataset.travel=name;b.ariaLabel='前往'+names[name]+(i===loc?'，当前车站':'')+(got?'，已盖章':'')
   b.title=got?award:desc
   if(i===loc){b.classList.add('now');b.setAttribute('aria-current','location')}
   if(name===next)b.classList.add('upcoming')
   b.style.setProperty('--col',i<4?i+1:8-i);b.style.setProperty('--row',i<4?'1':'2')
   b.innerHTML='<span><b>'+(got?'✓':'0'+(i+1))+'</b>'+names[name]+'</span>'
   if(got)b.toggleAttribute('data-got',true)
   chart.append(b)
  })
  animate(chart,768,432,drawMap)
 }
 return {open,map}
})()
