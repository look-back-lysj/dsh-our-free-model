/* The painted bay stays still. Independent pixel planes move in front of its horizon.
   Coordinates are computed from the actual cover crop, including portrait screens. */
const Harbour=(()=>{
 const host=$('#cover')
 if(!host)return {paint(){},find(){},night(){},set(){},get dark(){return false}}
 const c=$('#scene'),ctx=c.getContext('2d'),coast=$('#coast'),beacon=$('#lighthouse'),cart=$('#catch')
 const {sin,cos,PI,floor,round,min,max}=Math
 const rand=i=>{const y=sin(i*119.6+9.71)*3279.8;return y-floor(y)}
 let dark=false,live=true,W=0,H=0,clock=0,old=0,d=0,arm=0,p=0,aim=0
 let light=[0,0],sun=[0,0],spot=[],parts=[],glitter=[]
 const pictures={}
 function image(key,src){
  const b=new Image();pictures[key]=b
  b.onload=()=>{if(!clock||calm)paint()}
  b.src=src
 }
 for(const i of ['bridge','express','express-blue','cat0','cat1','cat2','cat3','heart','feather'])image(i,'art/'+i+'.png')
 for(const [i,pic] of RAIL_DB.track.gulls.entries())image('bird'+i,pic)
 for(const [i,pic] of RAIL_DB.track.whales.entries())image('whale'+i,pic)
 function draw(key,x,y,w,alpha=1,flip=false){
  const im=pictures[key]
  if(!im?.naturalWidth)return
  const h=im.naturalHeight*w/im.naturalWidth
  ctx.globalAlpha=clamp(alpha)
  if(flip){ctx.save();ctx.translate(round(x+w),round(y));ctx.scale(-1,1);ctx.drawImage(im,0,0,round(w),round(h));ctx.restore()}
  else ctx.drawImage(im,round(x),round(y),round(w),round(h))
  ctx.globalAlpha=1
 }
 function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(round(x),round(y),round(w),round(h))}
 function glint(x,y,s,col,a=1){
  ctx.globalAlpha=clamp(a)
  rect(x-s,y,2*s+1,1,col);rect(x,y-s,1,2*s+1,col)
  if(s>2){rect(x-1,y-1,3,3,col);rect(x,y,1,1,'#fffee9')}
  ctx.globalAlpha=1
 }
 function glow(x,y,r,c){
  const g=ctx.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,c);g.addColorStop(1,'rgba(250,175,72,0)')
  ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2)
 }
 function layout(){
  const b=c.getBoundingClientRect(),f=coast.getBoundingClientRect()
  if(b.width<1||b.height<1)return
  W=c.width=round(min(1180,max(385,b.width*.71)))
  H=c.height=round(b.height*W/b.width)
  ctx.imageSmoothingEnabled=false
  const k=W/b.width
  const scale=max(f.width/2048,f.height/1152),wide=scale*2048,tall=scale*1152
  const x=f.x-b.x+(f.width-wide)*(parseFloat(getComputedStyle(coast).objectPosition)/100),y=f.y-b.y+(f.height-tall)*.61
  light=[(x+wide*.8203)*k,(y+tall*.415)*k]
  sun=[(x+wide*.6595)*k,(y+tall*.607)*k]
  arm=round(H*(b.width<=720?.812:.84))
  beacon.style.left=light[0]/W*100+'%';beacon.style.top=light[1]/H*100+'%'
  cart.style.bottom=(H-arm-5)/H*100+'%'
  cart.style.height=max(40,round(min(W*.57,530)*.12/k))+'px'
  spot=[...host.querySelectorAll('[data-relic]')].map(a=>{const r=a.getBoundingClientRect();return [(r.x-b.x+r.width/2)*k,(r.y-b.y)*k]})
  paint()
 }
 function splinters(x,y,clr,count=9){
  if(calm)return
  for(let i=0;i<count;i++)glitter.push({x,y,born:clock,dx:Math.random()*74-37,dy:-Math.random()*65,clr})
  glitter=glitter.slice(-96)
 }
 function find(kind){
  const i=['bag','hat','cup'].indexOf(kind)
  if(i<0||!spot[i])return
  const [x,y]=spot[i]
  splinters(x,y,'#ffdf98',18)
  if(calm)return
  const n=[1,5,7][i]
  for(let j=0;j<n;j++)parts.push({kind,x,y,born:clock+.12*j,j})
  parts=parts.slice(-46)
 }
 function effects(t){
  for(const drop of glitter){
   const z=t-drop.born
   if(z<0||z>.74)continue
   glint(drop.x+drop.dx*z,drop.y+drop.dy*z+79*z*z,1,drop.clr,1-z/.75)
  }
  glitter=glitter.filter(a=>t-a.born<.75)
  for(const {kind,x,y,born,j} of parts){
   const a=t-born,u=a/3.3
   if(a<0||u>=1)continue
   let k=min(1,u*10,(1-u)*7)
   if(kind==='bag'){
    const jump=min(1,u*4)
    draw('cat'+(floor(a*7)%4),x-19+u*u*W*.58,y-20-42*sin(jump*PI)+sin(12*a)*1.6,44,k,true)
   }else if(kind==='hat'){
    draw('bird'+((floor(a*10)+j)%8),x+u*(W*.39+24*j)-21,y-(125+j*32)*sin(u*1.8)+sin(a*4)*7,21+j*2,k)
    if(j===0)draw('feather',x+sin(6*u)*26,y-u*98,18,k)
   }else draw('heart',x-9+sin(u*9+j)*17,y-u*(135+11*j),9+j%3*4,k)
  }
  parts=parts.filter(a=>t-a.born<3.3)
 }
 function crossing(t){
  const base=arm
  const span=round(min(163,max(85,W/6.7)))
  // The reflection ripples under the stone bridge. No upscaled game screenshots.
  const size=round(min(585,max(300,W*.53)))
  const x=round(-size+((d+.939*(W+size)*.49)%(W+size+20)))
  const high=round(size*59/544)
  cart.style.left=max(0,x)/W*100+'%';cart.style.width=max(0,min(x+size,W)-max(0,x))/W*100+'%'
  const front=x+size-7
  for(let i=0;i<45;i++){
   const rx=x+rand(582+i)*size, ry=base+10+rand(i+767)*.16*H
   ctx.globalAlpha=.27+.21*sin(t*2.5+i)
   rect(rx+sin(t*4+i)*4,ry,3+rand(i)*20,1.4,'#ffe396')
  }
  ctx.globalAlpha=1
  for(let i=-1;i*span<W;i++)draw('bridge',i*span,base,span)
  const gap=round(2.22*span)
  const wireY=base-high+1
  for(let j=-1;j*gap<W+gap;j++){
   const k=j*gap+round(span*.35)
   rect(k-1,wireY-10,3,high+11,'#15203a');rect(k-10,wireY-6,22,2,'#171e38')
   rect(k+1,wireY-4,1,high-1,'#864b4d')
   for(let q=0;q<gap;q++){
    const drop=round(sin(PI*q/gap)*7)
    rect(k+q,wireY-6+drop,1,1,'#292343')
    if(!(q%29))rect(k+q,wireY-6+drop,1,10-drop,'#3d304b')
   }
   rect(k,wireY+4,gap,1,'#443654')
   rect(k-4,base-9,9,12,'#262541')
  }
  draw(dark?'express-blue':'express',x,base-high-(t%1.9<.095?1:0),size)
  glow(front,base-high*.28,45,'rgba(255,220,144,.81)')
  glint(front,base-high*.29,3,'#fff1b1',.8+.2*sin(7*t))
  for(let j=0;j<4;j++){
   ctx.globalAlpha=.24+.29*(.5+.5*sin(t*.84+j))
   rect(x+size*(.08+.226*j),base-high*.43,round(size*.13),1,'#fff8d9')
  }
  ctx.globalAlpha=1
  rect(0,base-5,W,1,'#17223d')
  for(let i=0;i<W;i+=8)rect(i,base-6,1,6,'#1c2542')
  for(let j=0;j<W;j++){
   const ky=round(9+2*cos(j*.038)+3*sin(j*.069)+rand(j)*3)
   rect(j,H-ky,1,ky,'#091329')
   if(j%17===0)rect(j,H-ky-1,3,2,dark?'#519f92':'#ed9359')
  }
 }
 function paint(){
  if(!W)return
  ctx.clearRect(0,0,W,H)
  const t=clock
  for(let i=0;i<(dark?146:39);i++){
   const x=rand(i+1297)*W,y=rand(i+701)*H*.51
   glint(x+p*1.6,y,(i%17===0)?2:0,'#fffada',.49+.42*sin(t*(1+rand(i+509))+i))
  }
  let meteor=(t+1.29)%13
  if(meteor<1.74){
   for(let j=0;j<42;j++){
    ctx.globalAlpha=sin(meteor/1.75*PI)*(1-j/42)
    rect(W*.68-meteor*107+j,H*.14+meteor*52-j*.49,1,1,'#fff3cd')
   }
   ctx.globalAlpha=1
  }
  if(dark){
   const wx=W+30-((t*22+W*.43)%(W+308))
   draw('whale'+floor(t*3.4%10),wx,H*.19+14*sin(t*.64),min(188,W*.31),.88)
   glow(sun[0],sun[1],74,'rgba(192,240,255,.49)')
  }
  for(let i=0;i<6;i++){
   const x=((W*.46+t*19+i*22)%(W+200))-80
   draw('bird'+((floor(t*9.6)+i)%8),x+p*4,H*(.31-.013*i)+7*sin(t*1.27+i*.8),13+i%3*4,.91)
  }
  const [x,y]=light
  const sweep=cos(t*.62),power=dark?.49:.19
  ctx.save();ctx.translate(x,y);ctx.scale(sweep||.01,1)
  let beam=ctx.createLinearGradient(0,0,-W*.56,0)
  beam.addColorStop(0,'rgba(255,234,160,'+power+')');beam.addColorStop(1,'rgba(255,253,197,0)')
  ctx.fillStyle=beam;ctx.beginPath();ctx.moveTo(1,0);ctx.lineTo(-W*.56,-H*.076);ctx.lineTo(-W*.56,H*.028);ctx.closePath();ctx.fill();ctx.restore()
  glow(x,y,30+4*cos(t*2),'rgba(255,222,98,.93)');glint(x,y,3,'#fff4ba')
  for(let j=0;j<142;j++){
   const y=H*(.715+.23*rand(356+j)),u=rand(622+j),v=j<65?sun[0]+(u-.5)*W*.21:u*W
   ctx.globalAlpha=.13+.52*max(0,sin(t*2+j*11))
   rect(v+sin(t*1.3+j)*5,y,3+u*9,1,j<65?'#ffeeb1':'#8be8f9')
  }
  ctx.globalAlpha=1
  crossing(t)
  effects(t)
 }
 function loop(ts){
  const dt=min(.09,max(0,(ts-old)/1000))
  if(!calm&&live&&!document.hidden&&!document.querySelector('dialog[open]')&&dt>=.031){
   old=ts;clock+=dt;d+=dt*(W*.102+10)
   p+=(aim-p)*.2
   paint()
  }else if(!live||calm)old=ts
  requestAnimationFrame(loop)
 }
 function set(v){
  dark=!!v
  host.classList.toggle('night',dark)
  $('#time span').textContent=dark?'星夜港':'日落港'
  beacon.ariaLabel=dark?'切换日落':'切换星夜'
  splinters(...light,'#ffe898',22)
  paint()
 }
 if('IntersectionObserver'in window)new IntersectionObserver(e=>{live=e[0].isIntersecting}).observe(host)
 host.addEventListener('pointermove',e=>{aim=e.clientX/innerWidth-.5})
 host.addEventListener('click',e=>{
  if(calm||e.target.closest('button,a'))return
  const r=host.getBoundingClientRect()
  splinters((e.clientX-r.x)*W/r.width,(e.clientY-r.y)*H/r.height,'#ffeaab')
  SFX.play('note',floor(e.clientX/innerWidth*6))
 })
 addEventListener('resize',layout);new ResizeObserver(layout).observe(host)
 layout();requestAnimationFrame(loop)
 return {find,paint,set,get dark(){return dark}}
})()
