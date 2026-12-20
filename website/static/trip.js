// A longer coastline behind a short timetable. Ambient movement in this
// window is independent of the reading position. Slow down on request.
const Seaway=(()=>{
 let distance=0,time=0,boost=0,offset=0,quick=0
 const imgs=[]
 function load(o){if(typeof o==='string'){let img=new Image();img.src=o;imgs.push(img.decode());return img}
 if(Array.isArray(o))return o.map(load)
 let m={};for(let key in o)m[key]=load(o[key]);return m}
 const p=load(RAIL_DB.track),ready=Promise.all(imgs)
 const rand=i=>{let v=Math.sin(i*714.7+91.321)*14906;return v-Math.floor(v)}
 function draw(g,dt,calm){
  if(!calm){boost*=Math.exp(-dt*.9);distance+=dt*(1+boost);time+=dt;let a=quick*(1-Math.exp(-dt*2.3));offset+=a;quick-=a}
  const t=distance,c=(t/14+offset),index=Math.floor(c)%p.a.length
  const climate=clamp(((c%1)-.69)*3.23),u=climate*climate*(3-2*climate)
  const sunX=335+53*Math.sin(t*.091),sunY=64+20*Math.cos(c*TAU)
  function pic(img,x,y,alpha=1){
   g.globalAlpha=alpha
   if(img.naturalWidth)g.drawImage(img,Math.floor(x),Math.floor(y))
   g.globalAlpha=1
  }
  function scroll(img,off,y,a=1){
   let x=-(Math.floor(off)%img.width)
   while(x<544){pic(img,x,y,a);x+=img.width}
  }
  for(let j=0;j<2;j++){
   let a=j?u:1;if(a<=0)continue
   const [field,cloud,mount,sun]=p.a[(index+j)%p.a.length]
   pic(field,0,0,a);pic(sun,sunX-65,sunY-65,a);scroll(cloud,t*3.1,0,a*.92);scroll(mount,t*12,0,a)
  }
  for(let i=0;i<107;i++){
   let x=~~((rand(i)*555+555-(t*19)%555)%555),y=~~(145+83*rand(i+230))
   g.fillStyle=i%4?'#ffefbc':'#68eed3';g.globalAlpha=.7*(.5+.5*Math.cos(i*.74+time*2));g.fillRect(x,y,i%10+1,1)
  }
  g.globalAlpha=1
  let far=t*32,base=Math.floor(far/322)
  for(let k=base;k<=base+2;k++){
   const i=Math.floor(rand(k+51)*p.d.length)
   pic(p.d[i],k*322-far-58+rand(k+13)*67,42+5*rand(377+k))
  }
  if(index===2||index===3||index===4){
   let whale=p.whales[~~(time*3)%10];pic(whale,550-(t*12)%758,11+13*Math.sin(t*.53))
  }
  let px=450-((t*13)%760)
  for(let i=0;i<5;i++)pic(p.gulls[(~~(time*10)+i)%8],(px+655+i*22)%655-72,72+8*Math.sin(t*.82+i)-i*4)
  pic(p.ferry,622-((t*46+93)%890),121)
  scroll(p.bridge,t*91,179)
  let x=127+Math.sin(t*.48)*53
  pic(p.train,x,(Math.floor(time*9)%9==0)?151:152)
  for(let i=0;i<4;i++){
   let u=213*i-(Math.floor(t*97)%213)
   g.fillStyle='#27203e';g.fillRect(u,121,3,65);g.fillRect(u-10,124,24,3)
   for(let v=0;v<=212;v++)g.fillRect(u+v,126+~~(10*Math.sin(v/213*Math.PI)),1,1)
  }
  scroll(p.green,t*164,194)
  g.fillStyle='#232039'
  for(let j=0;j<3;j++){
   const a=428*j-(~~(t*202)%428)
   g.fillRect(a,165,6,67);g.fillRect(a-2,159,10,21)
   g.fillStyle='#ffc268';g.fillRect(a,162,6,8);g.fillStyle='#232039'
  }
 }
 function surge(silent){if(!silent){boost=Math.min(3,boost+2);quick+=1-((distance/14+offset+quick)%1)}else offset+=1}
 return {draw,ready,surge}
})()
