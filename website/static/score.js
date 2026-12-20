/* One short, original phrase per local date. Hearing the notes is optional. */
const Score=(()=>{
 const pieces=[
  ['日落邮船','13565'],['薄荷色的浪','35632'],['月光渡口','53235'],['灯塔来信','15325'],
  ['鲸落星河','86535'],['列车进站','23568'],['杏色晚风','31231'],['潮汐回声','58532'],
  ['掠海的羽毛','32453'],['黎明前一刻','53678'],['山那边的灯','24654'],['风吹过书页','43251']
 ]
 function date(){
  const d=new Date(),pair=n=>String(n).padStart(2,'0')
  return [d.getFullYear(),pair(d.getMonth()+1),pair(d.getDate())].join('-')
 }
 const piece=()=>pieces[Math.floor(Date.parse(date()+'T00:00:00Z')/86400000)%pieces.length]
 const done=()=>record.song===date()
 const available=()=>story.open&&current==='orbit'&&earned.size===8
 let cursor=0,preview=-1,playing=false,cleared=false,activeDate='',clock,flashTime,glowTime,again=false
 function stop(){
  clearTimeout(clock);clearTimeout(flashTime);clearTimeout(glowTime)
  playing=false;preview=-1
  $$('#keys .sounding,.hot.sounding').forEach(n=>n.classList.remove('sounding'))
  $('#score')?.classList.remove('miss')
 }
 function init(){
  const keys=$('#keys')
  if(keys.childElementCount)return
  islands.forEach(([name],i)=>{
   let b=el('button','piano-key')
   b.textContent=String(i+1);b.dataset.tone=i+1
   b.title=(i+1)+' · '+names[name];b.ariaLabel='琴键 '+b.title
   b.style.setProperty('--tone',Pass.gold[i]);b.onclick=()=>note(i)
   keys.append(b)
  })
  $('#replay').onclick=demo
 }
 function enter(){
  stop()
  const on=available()
  story.classList.toggle('concert',on)
  $('#score').hidden=!on
  if(!on)return
  if(date()!==activeDate){
   activeDate=date();cursor=0;cleared=done();again=false
  }
  init()
  $('#songTitle').textContent=piece()[0]
  const row=$('#phrase');row.replaceChildren()
  for(const [j,k] of [...piece()[1]].entries()){
   const cell=el('span')
   cell.textContent=k;row.append(cell)
  }
  refresh()
 }
 function refresh(){
  if(!available())return
  const line=piece()[1]
  const expect=cleared||playing?-1:Number(line[cursor])-1
  $$('#phrase span').forEach((b,j)=>{
   b.classList.toggle('played',cleared||j<cursor)
   b.classList.toggle('on',j===(playing?preview:cleared?-1:cursor))
  })
  for(const sel of ['#keys button','#objects .hot'])$$(sel).forEach((b,i)=>{
   b.classList.toggle('guide-note',i===expect)
   if(sel==='#objects .hot')b.ariaLabel=b.title='第 '+(i+1)+' 颗星 · '+names[islands[i][0]]
  })
  $('#replay').textContent=playing?'停一下':userSound?'听一遍':'看示范'
  $('#mission').textContent=playing?'跟着亮起的星星看一遍。':
    cleared?'今日曲印已落在明信片上。':
    cursor?'已奏 '+cursor+' / '+line.length+'，下一颗是 '+line[cursor]+' 号星。':'按亮起的顺序点星星，也可以按数字键。'
  $('#action').textContent=cleared?'再奏一遍':'提示'
  $('#action').onclick=()=>{
   if(cleared){stop();cursor=0;cleared=false;again=true;refresh()}
   else {stop();refresh();flash(expect<0?Number(line[cursor])-1:expect,false)}
  }
 }
 function flash(i,play=true){
  clearTimeout(flashTime)
  $$('.sounding').forEach(n=>n.classList.remove('sounding'))
  for(const node of [$('#keys')?.children[i],$$('#objects .hot')[i]])if(node){
   void node.offsetWidth;node.classList.add('sounding')
  }
  if(play){SFX.play('piano',i);View.strike(i)}
  flashTime=setTimeout(()=>$$('.sounding').forEach(n=>n.classList.remove('sounding')),play?360:1050)
 }
 function demo(){
  if(playing){stop();refresh();return}
  if(!available())return
  stop();playing=true
  const line=piece()[1]
  function beat(k){
   if(!available()||sheet.open||document.hidden||k===line.length){
    stop();refresh();return
   }
   preview=k;refresh();flash(Number(line[k])-1)
   clock=setTimeout(()=>beat(k+1),650)
  }
  beat(0)
 }
 function note(i){
  if(!available()||i<0||i>7||sheet.open)return
  if(date()!==activeDate)enter()
  if(playing)stop()
  if(typeof i!=='number')return
  flash(i)
  if(cleared){refresh();return}
  const line=piece()[1]
  if(Number(line[cursor])!==i+1){
   refresh()
   $('#mission').textContent='试试 '+line[cursor]+' 号星，前面的音都还在。'
   $('#score').classList.add('miss');clearTimeout(glowTime)
   glowTime=setTimeout(()=>$('#score').classList.remove('miss'),420)
   return
  }
  if(++cursor===line.length){
   cleared=true
   if(!done()){
    record.song=date();store();Pass.award(8);syncAlbum()
   }else if(again)SFX.play('finale')
   View.chorus()
  }
  refresh()
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing){stop();refresh()}})
 function reprise(){stop();activeDate=date();cursor=0;cleared=false;again=true}
 return {enter,stop,refresh,note,piece,done,available,date,reprise}
})()
