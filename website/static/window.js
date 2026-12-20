/* Rendering is at the hand-drawn grid resolution, with independent depth,
   ambient time and input events. All surfaces share the same pixel scale. */
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)]
const el=(name,cls='')=>Object.assign(document.createElement(name),{className:cls})
const clamp=(a,min=0,max=1)=>Math.min(max,Math.max(min,a)),mix=(a,b,v)=>a+(b-a)*v,TAU=Math.PI*2
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
let calm=reduce.matches
const maxW=544,maxH=232
const paths='docs/images/rails/'
const background=(()=>{
 let c=$('#dusk'),g=c.getContext('2d'),dots=[],w,h,prev=0
 let r=43;function rnd(){r=r*16807%2147483647;return r/2147483647}
 function layout(){w=c.width=Math.ceil(innerWidth/3);h=c.height=Math.ceil(innerHeight/3);dots=[]
  for(let i=0;i<240;i++)dots.push([rnd()*w,rnd()*h*.88,rnd()*6,i%67===0])
  paint(0,true)}
 function paint(s,force){
  if(!force&&(calm||s-prev<.08))return;prev=s;g.clearRect(0,0,w,h)
  for(let [x,y,a,b] of dots){let pulse=.52+.39*Math.sin(s*.8+a);g.globalAlpha=pulse;g.fillStyle=b?'#ffc88b':'#b9beea';g.fillRect(x|0,y|0,1,1)
   if(b&&pulse>.72){g.fillRect((x|0)-1,y|0,3,1);g.fillRect(x|0,(y|0)-1,1,3)}}
  g.globalAlpha=1
  for(let j=0;j<3;j++){g.fillStyle=['#332957','#27224a','#1c1b37'][j]
   for(let x=0;x<w;x++){let y=h*(.77+j*.071)+Math.sin(x*.038+j*3)*8+Math.sin(x*.102+j)*4+Math.sin(x*.94)*2;g.fillRect(x,y|0,1,h)}}
  for(let x=1;x<w;x+=4){let t=Math.sin(x*13),y=h-15+(Math.sin(x*.1)*4|0)
   g.fillStyle='#17162e';g.fillRect(x,(y+6*t)|0,5,30)
   if(t>0){g.fillStyle=Math.sin(s*.4+x)>.56?'#de8e64':'#675271';g.fillRect(x+1,(y+3+t*6)|0,1,1)}}
 }
 layout();window.addEventListener('resize',layout);return paint
})()
const View=(()=>{
 const c=$('#view'),g=c.getContext('2d',{alpha:false}),w=maxW,h=maxH
 const horizon=el('canvas');horizon.width=w;horizon.height=h
 const hctx=horizon.getContext('2d',{alpha:false});hctx.imageSmoothingEnabled=false
 const scratch=el('canvas');scratch.width=w;scratch.height=h
 const last=scratch.getContext('2d',{alpha:false})
 g.imageSmoothingEnabled=false
 const db=RAIL_DB.worlds, sprites={},cache=new Map();db.trip={layers:[],hot:[]}
 const prefetch=(src)=>{const b=new Image();b.src=src;return b}
 for(const [k,src] of Object.entries(RAIL_DB.sprites))sprites[k]=prefetch(src)
 let now=performance.now()/1000,epoch=now,prior=now,key='harbor',age=0,pan=null,acc=0,accum=0,lastB=0
 let particles=[],motifs=[],reactions={},xy={x:0,y:0},dest={x:0,y:0},hover=null,drag=null,live=false,switchId=0
 function load(k){
  if(cache.has(k))return cache.get(k)
  const scene=db[k], record=scene.layers.map(item=>({...item,b:prefetch(item.img)}))
  record.ready=(k==='trip'?Seaway.ready:Promise.all(record.map(x=>x.b.decode()))).then(()=>record)
  cache.set(k,record);return record
 }
 function sample(f,t){
  if(!f.dur)return f.track[0]
  let at=(t+f.lead)/f.dur;at=f.once?clamp(at):at-Math.floor(at)
  const seq=f.track
  for(let j=1;j<seq.length;j++){
   const b=seq[j],a=seq[j-1]
   if(at<b[0]){if(f.step)return a
    const q=(at-a[0])/(b[0]-a[0]);return [at,mix(a[1],b[1],q),mix(a[2],b[2],q),mix(a[3],b[3],q),mix(a[4],b[4],q)]}
  }
  return seq[seq.length-1]
 }
 function layer(ctx,item,dx,dy,s,travel){
  let k=item.k,t=s
  if(k==='train'||k==='wheel'||k==='gear'||k==='bush')t+=accum
  if(k==='rain'||k==='shoal')t+=accum*.13
  let [,u,v,a,angle]=calm?item.track[0]:sample(item,t)
  if(calm){u=0;v=0;angle=0;if(!item.step&&a<.15)a=.48}
  if(a<.01||!item.b.naturalWidth)return
  const b=item.b,r=item.z,rx=reactions[k],progress=rx?clamp((now-rx)/.56):1
  if(k==='whale'&&!calm){u+=Math.sin(s*.37)*11;v+=Math.cos(s*.6)*4}
  if(k==='letter'&&reactions.letter&&now-reactions.letter<2.5){u=-((now-reactions.letter)*140);v=-Math.sin((now-reactions.letter)*1.2)*78;angle=-10}
  if(progress<1&&!calm&&k!=='ferry'){v-=Math.sin(progress*Math.PI)*5;angle+=Math.sin(progress*TAU)*8}
  if(k==='ferry'&&rx&&!calm){
   const passage=clamp((now-rx)/3)
   u+=Math.sin(passage*Math.PI)*17;v+=Math.sin(passage*TAU*2)*1.35;angle+=Math.sin(passage*TAU)*1.8
  }
  const x=Math.round(item.x+u+r*(dx+travel)),y=Math.round(item.y+v+r*dy)
  ctx.globalAlpha=clamp(a)
  if(angle!==0){ctx.save();ctx.translate(x+(b.width>>1),y+(b.height>>1));ctx.rotate(angle*Math.PI/180);ctx.drawImage(b,-(b.width>>1),-(b.height>>1));ctx.restore()}
  else ctx.drawImage(b,x,y)
  ctx.globalAlpha=1
 }
 function spark(x,y,kind='sun',count=16,carry=0){
  if(calm)return
  let palette={sun:['#fff3b4','#f9b677','#fff8ee'],sea:['#ccffff','#78e0ed','#5fb9df'],petal:['#ffd8dd','#f780a4','#f5a7c9'],forest:['#fff6a4','#86dca3','#b3f4ca']}[kind]
  for(let i=0;i<count;i++){
   let t=Math.random()*TAU,s=12+Math.random()*43
   particles.push({x,y,vx:Math.cos(t)*s+carry,vy:Math.sin(t)*s-28,color:palette[i%palette.length],born:now,d:.39+Math.random()*.84,g:kind==='sea'?-18:75,wide:i%5===0})
  }
  if(particles.length>310)particles.splice(0,particles.length-310)
 }
 function motif(k,x,y,d=1.65,idx=0){if(!calm){motifs.push({k,x,y,d,i:idx,start:now});if(motifs.length>54)motifs.shift()}}
 function paintPic(ctx,i,x,y,ang=0,scale=1,alpha=1){
  const b=sprites[i];if(!b?.naturalWidth)return
  ctx.save();ctx.globalAlpha=clamp(alpha);ctx.translate(Math.round(x),Math.round(y))
  if(ang)ctx.rotate(ang)
  ctx.scale(scale,scale);ctx.drawImage(b,-(b.width>>1),-(b.height>>1));ctx.restore()
 }
 function accents(){
  const cos=Math.cos,sin=Math.sin
  g.globalAlpha=1
  for(const q of particles){
   let t=now-q.born,k=t/q.d;if(k>=1)continue
   const x=~~(q.x+q.vx*t),y=~~(q.y+q.vy*t+.5*q.g*t*t)
   g.fillStyle=q.color;g.globalAlpha=clamp((1-k)*2)
   g.fillRect(x,y,2,2);if(q.wide&&k<.6){g.fillRect(x+1,y-2,1,6);g.fillRect(x-2,y+1,6,1)}
  }
  particles=particles.filter(q=>now-q.born<q.d);g.globalAlpha=1
  for(const f of motifs){
   const t=now-f.start, u=t/f.d,{x,y,k,i}=f,fade=clamp((1-u)*6)*clamp(t*13)
   if(u>1)continue
   if(k==='ring'){
    g.strokeStyle='#ffeeac';g.globalAlpha=1-u;g.lineWidth=1.5
    g.beginPath();g.ellipse(x,y,6+u*42,3+u*13,0,0,TAU);g.stroke();g.globalAlpha=1
   }else if(k==='cat'){
    const h=clamp(u*3.4),r=clamp((u-.35)*1.55),onShelf=y>160
    const px=x-35*h-r*(onShelf?265:105),py=y-6-22*Math.sin(h*Math.PI)+Math.sin(t*13)*2
    paintPic(g,'cat'+(Math.floor(t*8)%4),px,py,0,1,fade)
    if(r>0)for(let j=0;j<4;j++)paintPic(g,'footprint',px+25+j*13,y+1+2*(j%2),-.9,.5,fade*(.58-j*.1))
   }else if(k==='bird'){
    paintPic(g,'gull'+(Math.floor(t*11+i)%8),x-(x+28)*u+8*i,y-(y*.82-6*i)*Math.sin(u*2.2)+5*cos(8*t+i),.1,1+i%2*.35,fade)
   }else if(k==='hearts'){
    let f2=clamp((u-.55)*4);let r=13*(1-u)
    paintPic(g,'fun',x+Math.sin(6*u+i)*r,y-90*u-7*i,Math.sin(4*u)*.1,.6+u*.38,fade)
   }else if(k==='stars'){
    g.save();g.strokeStyle='#ffe091';g.globalAlpha=fade;let a=clamp(u*3)*3.4
    g.beginPath()
    for(let j=0;j<=16;j++){let z=(j/16)*TAU,q=sin(z)**3,dy=(13*cos(z)-5*cos(2*z)-2*cos(3*z)-cos(4*z))/16
     let px=x+q*a*13,py=y-dy*a*13-34*u
     if(j===0)g.moveTo(px,py);else g.lineTo(px,py)
     if(j%2===0)g.fillRect(px-1,py-1,3,3)}
    g.stroke();g.restore()
   }else if(k==='gift'){
    paintPic(g,'fx-'+['star','heart','ticket','coin','feather','gear2','cloud','fish'][i%8],x+(i-3.5)*28*u,y-Math.sin(u*3)*92+u*10,Math.sin(i+t)*.4,.7,fade)
   }else if(k==='letter'){
    paintPic(g,'paperplane',x-364*u,y-109*sin(u*3)-27*u,.22*cos(t*4),1,fade)
   }else if(k==='lights'){
    paintPic(g,'lantern',x+sin(t*1.4+i)*26+16*i,y-196*u-3*i,.09*cos(t*2+i),.81,fade)
   }else if(k==='jelly'){
    paintPic(g,'jelly',x+cos(i*2+t)*35,y-105*u+12*sin(t*3+i),.06*cos(t),.85,fade)
   }else if(k==='fish'){
    paintPic(g,'fish',x-114*u+9*i,y-48*sin(u*3)+i*7,.44*cos(u*3),.8,fade)
   }else if(k==='beacon'){
    g.save();g.globalAlpha=.47*fade
    const a=u*TAU-Math.PI*.85;g.translate(x,y);g.rotate(a)
    const grad=g.createLinearGradient(0,0,180,0);grad.addColorStop(0,'#fffce5');grad.addColorStop(1,'#f8dc8300');g.fillStyle=grad
    g.beginPath();g.moveTo(0,0);g.lineTo(215,-48);g.lineTo(215,48);g.fill();g.restore()
   }else if(k==='wake'){
    for(let j=0;j<66;j++){
     const r=(j*1.31+t*.55)%1
     const a=x-49-r*68+12*sin(3*u)+5*sin(j*1.3)
     g.globalAlpha=fade*(1-r)*.82
     g.fillStyle=j%4?'#fff1b5':'#abffef'
     g.fillRect(a|0,(y+r*(3+j%15)+1.4*sin(j+6*t))|0,2+j%6,1)
    }
    g.globalAlpha=1
   }else if(k==='puff'){
    for(let j=0;j<12;j++){
     let r=(u-j*.042)*1.9
     if(r<0||r>1)continue
     const px=x-r*r*51+sin(j*7+r*9)*4,py=y-r*65
     for(let h=0;h<3;h++){
      const size=~~((3+h)*(1+r*1.75))
      g.fillStyle=['#b192ac','#ffe2c7','#fff6d4'][h]
      g.globalAlpha=fade*(1-r)*.87
      g.fillRect((px-3*h)|0,(py+2*h)|0,size,size)
     }
    }
    g.globalAlpha=1
   }else if(k==='radio'){
    for(let j=0;j<4;j++){
     const wave=u*1.75-j*.24
     if(wave<=0||wave>=1)continue
     g.globalAlpha=(1-wave)*.93
     g.fillStyle=j%2?'#a8ffed':'#ffed97'
     for(let side of [-1,1])for(let m=-18;m<=18;m++){
      const angle=m*.046
      g.fillRect((x+side*(11+wave*78)*cos(angle))|0,(y+2+(11+wave*78)*sin(angle))|0,2,2)
     }
    }
    g.globalAlpha=1
   }else if(k==='constellation'){
    const pts=[[217,28],[196,15],[183,36],[160,41],[136,65],[101,53],[91,26]]
    g.save();g.globalAlpha=fade;g.strokeStyle='#ffe0a0';g.fillStyle='#ffffd2';g.lineWidth=1
    let span=clamp(u*2.6)*(pts.length-1)
    for(let j=0;j<pts.length&&j<=span;j++){
     const [a,b]=pts[j]
     g.fillRect(a-1,b-3,2,6);g.fillRect(a-3,b-1,6,2)
     if(j+1>=pts.length)break
     const [c,d]=pts[j+1],t=clamp(span-j)
     g.beginPath();g.moveTo(a,b);g.lineTo(a+(c-a)*t,b+(d-b)*t);g.stroke()
    }
    g.restore()
   }else if(k==='echo'){
    g.save();g.globalAlpha=fade*(1-u)
    g.lineWidth=1.5;g.strokeStyle=['#ffcf82','#a0ffe8','#fbb4dc'][i%3]
    g.beginPath();g.arc(x,y,6+u*26,0,TAU);g.stroke()
    g.fillStyle='#fffdcc';g.fillRect(x-1,y-8,2,16);g.fillRect(x-8,y-1,16,2);g.restore()
   }else if(k==='seal'){
    const a=Pass.mark(6)
    const size=~~(35+clamp(1-u*5)*36)
    g.globalAlpha=fade
    g.fillStyle='#ffe2b5';g.fillRect(x-24,y-42,48,43)
    g.drawImage(a,~~(x-size/2),~~(y-size/2-21),size,size);g.globalAlpha=1
   }else if(k==='stamp'){
    paintPic(g,'fx-'+i,x+sin(u*6)*4,y-35*u,Math.sin(t*4)*.15,1,fade)
   }
  }
  motifs=motifs.filter(f=>now-f.start<f.d)
 }
 function frame(ts){
  now=ts/1000;let dt=clamp(now-prior,0,.12);if(dt<.014&&!calm)return;prior=now
  if(!live||document.hidden)return
  if(!calm&&document.querySelector('#sheet[open],#qr[open]'))return
  if(!calm && !document.querySelector('#journey[open]') && document.querySelector('#cover') && window.scrollY+window.innerHeight<document.querySelector('#ride').offsetTop-64){ background(now);return }
  if(!calm){age+=dt;acc*=Math.exp(-dt*1.72);accum+=dt*acc}
  const travel=pan?clamp((now-pan.at)/pan.d):1
  const factor=1-Math.exp(-dt*6.2)
  xy.x+=((calm?0:dest.x)-xy.x)*factor;xy.y+=((calm?0:dest.y)-xy.y)*factor
  const ctx=hctx;ctx.fillStyle='#151b36';ctx.fillRect(0,0,w,h)
  let dr=drag&&story.open&&Pass.station(key)?clamp(drag.dx/6,-17,17):0
  if(key==='trip')Seaway.draw(ctx,dt,calm);else for(const item of load(key))layer(ctx,item,xy.x+dr,xy.y,age,pan?(1-travel)**2*26*pan.sign:0)
  if(pan&&travel<1&&!calm){
   let dir=pan.sign,e=travel*travel*(3-2*travel),slice=Math.floor(e*(w+16)),a=w-slice
   g.drawImage(horizon,0,0);g.save();g.beginPath()
   let x=dir>0?a:slice
   for(let y=0;y<h;y+=4){
    let lip=(Math.sin(y/25)*2+Math.cos(y/5)*2)|0
    if(dir>0)g.rect(0,y,x+lip,4);else g.rect(x+lip,y,w-x-lip,4)}
   g.clip();g.drawImage(scratch,Math.round(-dir*e*36),0);g.restore()
   g.fillStyle='#231c3a';g.fillRect(x-5,0,11,h)
   g.fillStyle='#895157';g.fillRect(x-3,0,7,h);g.fillStyle='#ffb36b';g.fillRect(x+2,0,1,h)
   for(let i=0;i<3;i++){g.fillStyle='#392543';g.fillRect(x-5,i*92+17,11,16);g.fillStyle='#ffc778';g.fillRect(x-1,i*92+20,3,3)}
   for(let j=0;j<11;j++){g.fillStyle=j%2?'#fff4cd':'#e29484';g.fillRect(x+Math.round(Math.cos(yPhase(ts,j))*11),Math.floor((j*29+ts*.13)%h),2,3)}
  }else{pan=null;g.drawImage(horizon,0,0)}
  if(!calm){
   if(hover){let t=2+Math.sin(now*7)*2
    g.strokeStyle='#ffefbb';g.globalAlpha=.86;g.beginPath()
    for(const i of [-1,1])for(const j of [-1,1]){
     const r=hover.r*.74+t,x=~~(hover.x+r*i)+.5,y=~~(hover.y+r*j)+.5
     g.moveTo(x-i*5,y);g.lineTo(x,y);g.lineTo(x,y-j*5)}
    g.stroke();g.globalAlpha=1}
   accents()
  }
  background(now)
 }
 function yPhase(ts,j){return ts*.009+j*13}
 function run(ts){if(!calm&&live)frame(ts);requestAnimationFrame(run)}
 function controls(){
  const box=$('#objects')
  box.replaceChildren()
  const labels={bag:'粉色猫耳包',hat:'黑帽紫羽',cup:'绿盖咖啡杯',clock:'拨动时钟',bell:'摇铃',beacon:'点亮灯塔',ferry:'渡轮鸣笛',crate:'打开货箱',radio:'发送信号',wheel:'转动齿轮',furnace:'启动机车',map:'前往岛屿',whale:'跟随鲸鱼潜水',treasure:'打开宝箱',jelly:'唤起水母',gate:'开启水闸',bottle:'打开漂流瓶',paper:'纸飞机',book:'翻开书页',letter:'寄出信件',wax:'盖印',lantern:'放飞灯笼',star:'连接星星'}
  for(let [i,t] of db[key].hot.entries()){
   const btn=el('button','hot');btn.title=labels[t.key]||t.key;btn.setAttribute('aria-label',btn.title);btn.dataset.hit=t.key
   btn.style.cssText='left:'+t.x/w*100+'%;top:'+t.y/h*100+'%;width:'+t.r*2/w*100+'%;height:'+t.r*2/h*100+'%;--delay:-'+i*.61+'s'
   if(t.key==='map')btn.title=btn.ariaLabel=MAPDEST[i][0]
   if(t.key==='ferry'){
    btn.style.width='24%';btn.style.left=(key==='haven'?286:193)/w*100+'%'
   }
   if(t.key==='whale'){btn.style.left='49%';btn.style.width='29%';btn.style.height='35%'}
   if(t.key==='star'&&key==='orbit'){
    btn.style.setProperty('--tone',Pass.gold[i]);btn.title=btn.ariaLabel='第 '+(i+1)+' 颗星'
   }
   btn.onpointerenter=()=>{hover=t;SFX.play('hover',i)};btn.onpointerleave=()=>{if(hover===t)hover=null}
   btn.onfocus=()=>hover=t;btn.onblur=()=>hover=null
   btn.onclick=e=>{if(performance.now()<deny)return;e.stopPropagation();interact(t,i);btn.classList.remove('touched');void btn.offsetWidth;btn.classList.add('touched')}
   box.append(btn)
  }
 }
 async function go(next,dir=1,quiet=false){
  const id=++switchId;if(!db[next])throw Error('scene '+next)
  const rec=load(next);await rec.ready
  if(id!==switchId)return
  if(live&&next===key){if(!quiet)spark(w/2,h/2);redraw();return}
  hover=null;let t=performance.now()/1000
  if(live&&!calm){
   // Never accumulate partial window wipes. Use the nearer clean endpoint,
   // or reverse the edge when the user immediately returns.
   const f=pan?clamp((t-pan.at)/pan.d):1,sign=Math.sign(dir)||1
   if(pan&&next===pan.from){
    last.drawImage(horizon,0,0)
    pan={d:pan.d,at:t-(1-f)*pan.d,sign:-pan.sign,from:key}
   }else{
    const keep=pan&&f<.47,from=keep?pan.from:key
    if(!keep)last.drawImage(horizon,0,0)
    pan={d:pan?.36:.48,at:t,sign,from}
   }
  }
  key=next;particles=[];motifs=[];hover=null;reactions={};age=0;accum=0;acc=0;xy={x:0,y:0};live=true
  controls();frame(t*1000+18)
  if(!quiet)SFX.play('wind')
  if(calm)redraw()

 }
 function interact(t,i){
  if(sceneFrame.dataset.scene!==current||key!==current||sheet.open||qr.open)return
  const {x,y,key:k}=t
  if(k==='star'&&key==='orbit'&&Score.available()){Score.note(i);return}
  reactions[k]=now;spark(x,y,'sun',16)
  let sound='bell'
  if(k==='bag'){motif('cat',x,y,3.7);sound='purr'}
  else if(k==='hat'){for(let j=0;j<6;j++)motif('bird',x,y,3.8+j*.14,j);spark(x,y,'petal',35);sound='wind'}
  else if(k==='cup'){for(let j=0;j<4;j++)motif('hearts',x,y-9,1.3+j*.25,j);spark(x,y,'sea',28);sound='splash'}
  else if(k==='clock'){sound='secret'}
  else if(k==='whale'){sound='splash'}
  else if(k==='jelly'){sound='splash';for(let j=0;j<4;j++)motif('jelly',x,y,3+j*.4,j)}
  else if(k==='gate'){sound='splash';for(let j=-1;j<3;j++)motif('fish',x,y,1.6+j*.23,j);spark(x,y,'sea',39)}
  else if(k==='letter'||k==='bottle'||k==='book'){motif('letter',x,y,2.4);sound='wind'}
  else if(k==='lantern'){for(let j=-2;j<4;j++)motif('lights',x,212,3.1+j*.31,j)}
  else if(k==='beacon'){motif('beacon',x,y,2.4)}
  else if(k==='star'){if(key==='north')motif('constellation',x,y,3);else motif('echo',x,y,.86,i);sound=key==='orbit'?'piano':'note'}
  else if(k==='wax'){motif('seal',x,y,1.8);sound='punch'}
  else if(k==='treasure'||k==='crate'){for(let j=0;j<8;j++)motif('gift',x,y,2,j);sound='secret'}
  else if(k==='radio'){motif('radio',x,y,2.9);sound='bell'}
  else if(k==='ferry'){
   const start=key==='haven'?286:193
   motif('wake',start,y+29,3);motif('puff',start-20,y-19,2.1);sound='horn'
  }else if(k==='furnace'||k==='wheel'){
   acc=8;sound='horn';spark(x,y,'sun',42)
   if(k==='furnace')motif('puff',x,y-11,3.5)
  }
  SFX.play(sound,i)
  window.onWorld?.(k,i)
 }
 function pos(e){const r=c.getBoundingClientRect();return {x:clamp((e.clientX-r.x)/r.width)*w,y:clamp((e.clientY-r.y)/r.height)*h}}
 const stage=$('#glass')
 let deny=0
 stage.addEventListener('pointermove',e=>{
  const {x,y}=pos(e)
  if(drag&&drag.id===e.pointerId)drag.dx=e.clientX-drag.x
  dest.x=clamp((.5-x/w)*9,-4,4);dest.y=(.5-y/h)*5
  if(!calm&&Math.hypot(x-(stage.ox||0),y-(stage.oy||0))>14){
   if(y>h*.63&&y<h*.9&&Math.random()>.43)spark(x,y,'sea',2)
   stage.ox=x;stage.oy=y}
 })
 stage.addEventListener('pointerleave',()=>{dest.x=dest.y=0})
 stage.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,dx:0,id:e.pointerId};let {x,y}=pos(e);spark(x,y,'sun',4)})
 window.addEventListener('pointerup',e=>{
  if(drag?.id!==e.pointerId)return
  let d=drag;drag=null
  if(Math.abs(d.dx)>42&&Math.abs(d.dx)>Math.abs(d.y-e.clientY)*1.2){deny=performance.now()+100;window.onSwipe?.(d.dx<0?1:-1)}
 })
 window.addEventListener('pointercancel',()=>drag=null)
 c.addEventListener('click',e=>{
  if(performance.now()<deny)return
  const {x,y}=pos(e)
  if(key==='trip'){surge();spark(x,y,'petal',32);return}
  if(y>145&&y<188&&['harbor','afterhours'].includes(key)){window.depart();return}
  if(y>144&&y<188&&['lanterns','locks'].includes(key)){acc=7;SFX.play('horn')}
  else SFX.play(y<130?'note':'splash',Math.floor(x/55))
  if(key==='reef'||key==='trenches'){for(let i=0;i<4;i++)motif('fish',x,y,1.5+i*.27,i)}
  else if(key==='lanterns')motif('lights',x,y,3)
  else if(key==='orbit'||key==='north')motif('stars',x,y+14,1.8)
  else if(y>140)motif('ring',x,y,.92)
  spark(x,y,y>138?'sea':'sun',24)
 })
 function lantern(index){
  if(key!=='lanterns'||calm)return
  const x=38+(index*97)%460
  spark(x,168,'sun',6);motif('lights',x,166,3.8)
  SFX.play('hover',index%6)
 }
 function strike(i){
  const pt=db.orbit.hot[i]
  if(pt&&key==='orbit'){motif('echo',pt.x,pt.y,.91,i);spark(pt.x,pt.y,'sun',10)}
 }
 function chorus(){
  if(key!=='orbit')return
  db.orbit.hot.forEach((pt,i)=>{strike(i);motif('lights',pt.x,209,3+i*.17)})
 }
 async function preview(k,b){
  const layers=await load(k).ready
  if(!b.isConnected)return
  const ctx=b.getContext('2d')
  ctx.scale(b.width/w,b.height/h)
  if(k==='trip'){Seaway.draw(ctx,0,true);return}
  ctx.fillStyle='#151b36';ctx.fillRect(0,0,w,h)
  for(const layer of layers){
   const [,u,v,a]=sample(layer,.36)
   if(a<.05)continue
   ctx.globalAlpha=clamp(a);ctx.drawImage(layer.b,Math.round(layer.x+u),Math.round(layer.y+v))
  }
 }
 function signal(i=0,type='star'){
  spark(270,118,'sun',28);motif('stamp',270,110,.96,type);if(i>0)acc=3.1
 }
 function redraw(){pan=null;xy.x=xy.y=dest.x=dest.y=0;particles=[];motifs=[];frame(performance.now()+55);background(0,true)}
 function step(ts){frame(ts)}
 requestAnimationFrame(run)
 return {go,load,signal,interact,redraw,lantern,step,strike,chorus,preview,get key(){return key},get hot(){return db[key].hot}}
})()
