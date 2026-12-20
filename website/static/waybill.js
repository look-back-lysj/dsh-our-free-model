/* Hand-drawn railway postmarks. The same marks appear on the route, pass and exported card. */
const Pass=(()=>{
 const inks=['#167082','#994c2e','#4a57a3','#126661','#ad3f48','#61449a','#7a5232','#245994','#8f4759']
 const gold=['#92f3e5','#ffba7e','#b5c7ff','#78dcca','#ff9599','#c4a2ff','#ffd18d','#88d9ff','#ffafe3']
 const cache=new Map()
 let lastPress=-1,lastKey=null
 function mark(i,light=false){
  const key=i+(light?20:0)
  if(cache.has(key))return cache.get(key)
  const c=el('canvas','postmark');c.width=c.height=56
  const g=c.getContext('2d')
  g.fillStyle=light?gold[i]:inks[i]
  const box=(x,y,w=1,h=1)=>g.fillRect(Math.round(x),Math.round(y),w,h)
  function line(a,b,c,d,w=1){
   const steps=Math.max(Math.abs(c-a),Math.abs(d-b),1)
   for(let j=0;j<=steps;j++)box(a+(c-a)*j/steps,b+(d-b)*j/steps,w,w)
  }
  function ring(x,y,r,t=1){
   for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
    const mag=i*i+j*j
    if(mag<=r*r&&mag>(r-t)**2)box(i+x,j+y)
   }
  }
  function star(x,y,r=3){box(x-r,y,2*r+1,1);box(x,y-r,1,2*r+1);box(x-1,y-1,3,3)}
  ring(27,27,26,2);ring(27,27,22)
  for(let k=0;k<32;k++)box(27+23*Math.cos(Math.PI*k/16),27+23*Math.sin(Math.PI*k/16),2,2)
  for(let k=0;k<3;k++)box(22+4*k,45,3,1)
  star(12,20,2);star(41,16,2)
  function sea(y){for(let j=0;j<4;j++){line(13+7*j,y,16+7*j,y-2,2);line(16+7*j,y-2,19+7*j,y,2)}}
  switch(i){
   case 0: // lantern on a headland
    box(26,11,3,6);line(21,18,27,14,2);line(27,14,33,18,2);box(20,19,16,2)
    box(22,20,2,6);box(31,20,2,6);box(26,22,3,3);box(20,26,15,2)
    line(23,27,21,37,3);line(30,27,32,37,3);box(23,31,9,3);sea(40)
    line(11,26,19,23,2);line(36,23,43,25,2);break
   case 1:
    for(let k=0;k<8;k++){const a=k*Math.PI/4;box(25+13*Math.cos(a),25+13*Math.sin(a),5,5)}
    ring(27,27,13,5);ring(27,27,5,2);break
   case 2:
    ring(27,20,4,3);box(26,22,3,19);box(17,39,21,2)
    line(26,23,20,38,2);line(27,23,33,38,2);box(23,32,10,2)
    for(let d of [-1,1])for(let r of [8,13])for(let j=-7;j<=7;j++){
     const a=j*.1;box(26+d*r*Math.cos(a),19+r*Math.sin(a),2,2)
    }
    break
   case 3:
    line(12,28,19,23,2);box(19,23,10,2);line(28,23,37,29,2);line(37,29,42,23,2)
    line(37,29,37,22,2);line(13,29,18,34,2);box(18,34,14,2);line(31,34,37,29,2)
    box(18,27,3,3);box(23,14,2,6);line(21,19,17,16,2);line(26,18,30,15,2);sea(40);break
   case 4:
    box(22,13,11,2);box(22,35,11,3)
    for(const d of [-1,1])for(let v=-10;v<=10;v++){
     const h=Math.sqrt(126-v*v);box(26+d*h,25+v,2,2);box(26+d*h*.52,25+v,2,2)
    }
    box(26,38,3,5);line(27,38,23,42,1);line(27,38,31,42,1);break
   case 5:
    for(let r=0;r<14;r++){
     const w=1+Math.round((1-r/14)**3*6)
     box(27-w,27+r,2*w+1);box(27-w,27-r,2*w+1)
     box(27+r,27-w,1,2*w+1);box(27-r,27-w,1,2*w+1)
    }
    star(17,36);star(37,35,2);star(19,16,2);break
   case 6:
    for(let d of [-1,1]){
     line(26,22,26+d*7,18,2);box(d<0?13:33,18,8,2)
     box(26+d*13,18,2,18);box(d<0?13:33,35,8,2);line(26,39,26+d*7,35,2)
     line(26+d*4,26,26+d*9,24,2);line(26+d*4,31,26+d*9,29,2)
    }
    box(26,22,2,18);break
   case 7:
    box(13,18,29,2);box(13,35,29,2);box(13,20,2,16);box(40,20,2,16)
    line(14,19,26,29,2);line(26,29,40,19,2);line(14,34,22,27,2);line(39,34,31,27,2)
    ring(27,29,4,3);break
   default:
    line(23,19,36,15,3);line(23,22,36,18,2);box(23,20,3,15);box(36,17,3,15)
    ring(21,35,5,4);ring(34,31,5,4);star(17,25);star(28,12,2)
  }
  cache.set(key,c);return c
 }
 function seal(i,light=false){
  const img=mark(i,light),copy=img.cloneNode()
  copy.getContext('2d').drawImage(img,0,0);copy.setAttribute('aria-hidden','true')
  return copy
 }
 const idx=k=>islands.findIndex(t=>t[0]===(k==='trenches'?'reef':k))
 // Only the eight islands have a position. Scenery and collected stamps never reorder them.
 const station=k=>islands[idx(k)]?.[0]
 const neighbour=(k,d)=>{
  const i=idx(k)
  return i<0?null:islands[(i+d+islands.length)%islands.length][0]
 }
 const anchor=()=>station(current)&&story.open?station(current):station(record.lastIsland)||station(record.place)
 const start=()=>scenic.includes(record.place)&&(record.place!=='trip'||record.lastIsland)?record.place:islands[0][0]
 const hasTrip=()=>!!(record.lastIsland||scenic.includes(record.place)&&record.place!=='trip')
 function sync(){
  const rail=$('#itinerary')
  const at=idx(current)
  islands.forEach(([k,,art,,award],i)=>{
   let b=rail.children[i]
   if(!b){
    b=el('button','station-tab')
    b.dataset.travel=k
    b.style.setProperty('--tint',gold[i])
    b.innerHTML='<span class="token"><span class="ord">0'+(i+1)+'</span></span><span class="stop-label">'+names[k]+'</span>'
    b.firstElementChild.append(seal(i,true))
    rail.append(b)
   }
   b.toggleAttribute('data-sealed',earned.has(k));b.toggleAttribute('data-now',i===at)
   if(i===at)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current')
   b.ariaLabel=b.title='第 '+(i+1)+' 站 · '+names[k]+(earned.has(k)?' · '+award+'，已盖章':' · 未盖章')
  })
  $('#routeBar').hidden=at<0
  $('#detour').hidden=at>=0
  story.classList.toggle('scenery',at<0)
  if(at>=0){
   for(const [id,d] of [['west',-1],['east',1]]){
    const b=$('#'+id),target=neighbour(current,d)
    b.title=b.ariaLabel=(d<0?'上一站':'下一站')+' · '+names[target]
    b.dataset.destination=target
   }
  }else{
   const resume=anchor()
   const back=$('#resumeRoute')
   back.textContent=resume?'← 回到'+names[resume]:'去第 1 站 · '+names[islands[0][0]]
   back.dataset.travel=resume||islands[0][0]
  }
  const go=$('#board')
  if(go){
   go.dataset.travel=start()
   go.querySelector('span').textContent=hasTrip()?'继续旅行':'开始旅行'
   go.title=hasTrip()?'回到'+names[start()]:'从灯塔湾开始集章'
  }
  $('#earned').textContent=earned.size+'/'+islands.length
  $('#earned').ariaLabel='已收集 '+earned.size+' 枚印章，共 '+islands.length+' 枚'
 }
 function award(i){
  const n=$('#indication')
  const name=i===8?'星海合奏':islands[i][4]
  const copy=(i===8?'今日曲印':'第 '+earned.size+' 枚印章')+' · '+name
  const target=$('#itinerary').children[i]
  const inSight=story.open||($('#glass').getBoundingClientRect().top>=0&&$('#glass').getBoundingClientRect().bottom<innerHeight)
  const dest=inSight?n:$('#toast')
  hud(copy,2400)
  if(dest.classList.contains('pop')){
   dest.prepend(seal(i,true))
   dest.classList.add('inked')
  }
  if(target){
   target.classList.remove('press');void target.offsetWidth;target.classList.add('press')
  }
  SFX.play(i===8?'finale':'stamped',i)
 }
 function press(k,b){
  if(b&&k===lastKey&&performance.now()<lastPress+260)return
  const hot=$$('.hot').find(t=>t.dataset.hit===k)
  if(hot&&sceneFrame.dataset.scene===current){
   if(b){lastPress=performance.now();lastKey=k}
   hot.click()
  }
 }
 return {idx,seal,mark,station,neighbour,anchor,start,hasTrip,sync,press,award,inks,gold}
})()
