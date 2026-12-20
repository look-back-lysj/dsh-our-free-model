/* Browser Back, the dialog arrows and Escape traverse the same stack.
   History only carries a transient ID. Search text and focus stay in this page. */
const Deck=(()=>{
 let head=null,pending=null,serial=0
 const tag='searail-'+Math.random().toString(36).slice(2)
 const frames=new Map()
 const active=(kind)=>head?.kind===kind
 const parent=(node,kind)=>{for(let n=node;n;n=n.parent)if(n.kind===kind)return n;return null}
 function remember(n){
  if(!n)return
  n.focus=document.activeElement
  if(n.kind==='base'){n.y=scrollY;n.x=scrollX}
  if(n.kind==='sheet'){
   n.top=sheet.scrollTop
   n.index=$$('#sheet button,#sheet a,#sheet input').indexOf(n.focus)
   n.focus=null
   if(n.key==='search'){n.query=$('#q')?.value;n.list=$('#hits')?.scrollTop}
  }
 }
 function url(n){return n.kind==='ride'?location.pathname+location.search+'#ride-'+n.key:n.url}
 function write(n,replace=false){
  frames.set(n.id,n)
  try{
   history[replace?'replaceState':'pushState']({tag,id:n.id},'',url(n))
   history.scrollRestoration='manual'
  }catch{n.local=true}
 }
 function push(kind,key){
  if(pending)return
  if(!head||head.kind==='base'){
   head={kind:'base',id:++serial,url:location.href}
   write(head,true)
  }
  remember(head)
  for(const id of frames.keys())if(id>head.id)frames.delete(id)
  const frame={kind,key,id:++serial,parent:head,url:location.href}
  write(frame)
  render(frame)
 }
 function restore(n){
  if(n.kind==='base'){
   window.scrollTo({left:n.x||0,top:n.y||0,behavior:'instant'})
   schedule()
  }
  if(n.kind==='sheet'){
   if(n.key==='search'&&n.query!=null){$('#q').value=n.query;$('#q').oninput();$('#hits').scrollTop=n.list||0}
   sheet.scrollTop=n.top||0
   const focus=$$('#sheet button,#sheet a,#sheet input')[n.index]
   if(focus)focus.focus({preventScroll:true})
  }else if(n.focus?.isConnected&&n.focus.getClientRects().length)n.focus.focus({preventScroll:true})
  else if(n.focus&&n.focus.closest('#links'))$('#navToggle').focus({preventScroll:true})
 }
 function render(n,back=false){
  const before=head,ride=parent(n,'ride')
  head=n
  if(qr.open&&n?.kind!=='qr')qr.close()
  if(sheet.open&&n?.kind!=='sheet')sheet.close()
  if(story.open&&!ride)closeRide()
  if(!n)return
  if(ride&&!story.open)showRide(ride.key)
  if(n.kind==='sheet'){
   Score.stop()
   drawSheet(n.key)
   const up=n.parent
   $('#backSheet').hidden=up.kind!=='sheet'
   if(up.kind==='sheet')$('#backSheet').title=$('#backSheet').ariaLabel='返回'+pages[up.key][0]
  }
  if(n.kind==='qr'&&!qr.open)qr.showModal()
  if(n.kind==='ride'){
   const label=returnSpot<(document.querySelector('#cover')?.offsetHeight||0)*.6?'首页':'手册'
   $('#leave').textContent='← 返回'+label
   if(before?.kind==='sheet')Score.refresh()
  }
  if(back)restore(n)
 }
 function backTo(target,after){
  if(pending)return
  if(head===target||!head||!target){after?.();return}
  let count=0
  for(let n=head;n&&n!==target;n=n.parent)count++
  remember(head)
  if(head.local||history.state?.tag!==tag||history.state.id!==head.id){render(target,true);after?.();return}
  pending={target,after}
  history.go(-count)
 }
 function back(){if(head?.parent)backTo(head.parent)}
 function closeSheets(){
  let n=head
  while(n?.kind==='sheet')n=n.parent
  backTo(n)
 }
 function panel(key){
  if(pending)return
  if(active('sheet')){
   // The two views are tabs in one destination picker, not a chain of dialogs.
   const views=['map','line']
   if(views.includes(key)&&views.includes(head.key)){
    if(head.key===key)return
    head.key=key;head.top=0;head.index=-1
    render(head)
    $('#inside .dest-tab[aria-current]')?.focus({preventScroll:true})
    return
   }
   for(let n=head;n&&n.kind==='sheet';n=n.parent)if(n.key===key){backTo(n);return}
  }
  push('sheet',key)
 }
 function ride(key){
  const cab=parent(head,'ride')
  if(cab){
   const from=Pass.idx(cab.key),to=Pass.idx(key)
   backTo(cab,()=>{
    if(from>=0&&to>=0&&to<from)mood(key,-1)
    else mood(key)
   })
  }else if(active('sheet')){
   // The picker has served its purpose. Exit a trip to the reader or the platform.
   backTo(parent(head,'base'),()=>push('ride',key))
  }else push('ride',key)
 }
 function station(key){
  if(!active('ride')||head.key===key)return
  head.key=key
  write(head,true)
 }
 function reading(fn){
  if(head?.parent){backTo(parent(head,'base'),fn);return true}
  return false
 }
 function pop(e){
  const n=e.state?.tag===tag?frames.get(e.state.id):null
  const task=pending;pending=null
  if(n){
   if(!task)remember(head)
   render(n,true)
   if(task?.target===n&&task.after)requestAnimationFrame(task.after)
  }else{
   render(null)
   if(task?.after)task.after()
   else navigate()
  }
 }
 addEventListener('popstate',pop)
 return {panel,ride,station,reading,back,closeSheets,qr:()=>push('qr','qr'),get blocked(){return !!pending}}
})()
