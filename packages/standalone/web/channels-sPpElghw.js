import{r as s,v as ae,j as r,Q as J,N as ge,p as oe,d as ze,I as ve,a3 as Re,U as Le,l as le,a4 as _e,k as $,B as U,T as Ie,a5 as ye,a6 as we,a7 as Te,a1 as se,a8 as ne,a9 as Pe,aa as Oe,P as ke,ab as Fe,f as De,n as fe,ac as pe,V as xe,W as ce,e as Ce,D as Me}from"./app.js";import{shared as de}from"./_ofm-shared-client-EKoAHAOw.js";const x=ye(e=>de.DICT[ae()][e]);function C(e,n){return ae()==="en"?n:e}function K(e){if(e&&typeof e=="object"&&"status"in e){const{status:n}=e;if(n===401||n===403)return n}}function Ne(){const[e,n]=s.useState(()=>navigator.onLine);return s.useEffect(()=>{const t=()=>n(navigator.onLine);return window.addEventListener("online",t),window.addEventListener("offline",t),t(),()=>{window.removeEventListener("online",t),window.removeEventListener("offline",t)}},[]),e}function Q(e,n,t=0,o=!0){const[l,i]=s.useState({loading:n&&o}),d=s.useRef(!1),c=s.useRef(null),k=s.useCallback(()=>{if(!d.current||!n)return Promise.resolve(!1);if(c.current)return c.current.result;const h=new AbortController,{signal:y}=h;i(m=>({...m,loading:!0}));const w=Promise.resolve().then(()=>e(y)).then(m=>y.aborted?!1:(i({value:m,lastSuccessAt:Date.now(),loading:!1}),!0),m=>(y.aborted||i(I=>K(m)===401?{error:m,loading:!1}:{...I,error:m,loading:!1}),!1)).finally(()=>{c.current?.controller===h&&(c.current=null)});return c.current={controller:h,result:w},w},[n,e]),p=s.useCallback(()=>{c.current&&(c.current.controller.abort(),c.current=null,d.current&&i(h=>h.loading?{...h,loading:!1}:h))},[]),f=s.useCallback(h=>{d.current&&(p(),i({value:h,lastSuccessAt:Date.now(),loading:!1}))},[p]),v=s.useCallback(h=>{d.current&&i(y=>({...y,value:h(y.value)}))},[]);return s.useEffect(()=>{d.current=!0,n&&o&&k(),n||i(y=>({...y,loading:!1}));const h=n&&t>0?setInterval(()=>{document.hidden||k()},t):void 0;return()=>{d.current=!1,p(),clearInterval(h)}},[k,n,o,t,p]),{...l,refresh:k,accept:f,patch:v,cancel:p}}function X({title:e,error:n,online:t,lastSuccessAt:o,actions:l,scope:i="row",detail:d}){const c=K(n);return c===401||c===403?r.jsx(J,{kind:"permission",scope:i,status:c,title:c===401?x("err.sessionExpired"):C("当前管理会话没有这项权限","This management session lacks permission"),detail:c===401?C("请重新登录控制台。","Sign in to the console again."):C("请切换到有权限的管理会话。","Switch to a management session with permission."),actions:c===403?l:void 0}):t?r.jsx(J,{kind:"error",scope:i,title:e,detail:d??ge(n),actions:l}):r.jsx(J,{kind:"offline",scope:i,lastSuccessAt:o,title:C("当前离线","Offline"),detail:o!==void 0?C("显示本次会话最后读到的数据，联网后会重新核验。","Showing the last data read in this session. It will be checked when you reconnect."):C("尚无可用缓存，联网后会重新读取。","No cached data is available. It will be read when you reconnect.")})}function ee(e){return typeof e=="number"&&Number.isFinite(e)&&e>=0?e:void 0}function Se(e){const n=ee(e?.accounts?.total),t=ee(e?.accounts?.enabled),o=ee(e?.models?.total),l=ee(e?.models?.disabled),i=o===void 0||l===void 0?void 0:Math.max(0,o-l);return{accounts:n,enabled:t,totalModels:o,models:i}}function ie(e){if(e?.closed===!0)return"closed";const n=ee(e?.accounts?.enabled);return n===void 0?"unknown":n>0?"connected":"pending"}function Be(e,n,t,o,l){const i=o.toLowerCase().trim(),d={all:e.length,connected:0,pending:0,unknown:0};let c=0,k=0;const p=e.map(v=>{const h=n?.[v.id],y=ie(h),{accounts:w,models:m}=Se(h);return w!==void 0&&(k++,c+=w),d[y==="closed"?"pending":y]++,{provider:v,state:y,accounts:w,models:m}}).filter(({provider:v,state:h})=>(t==="all"||h===t||t==="pending"&&h==="closed")&&[v.name,v.org,l(v,"name"),l(v,"org")].join(" ").toLowerCase().includes(i)).sort((v,h)=>+(h.state==="connected")-+(v.state==="connected")),f=n!==void 0;return{rows:p,counts:{...d,connected:f?d.connected:"—",pending:f?d.pending:"—"},accountTotal:k?c:void 0,partialAccounts:k<e.length}}function ue(e){return e==="unknown"?C("状态未知","Status unknown"):x(e==="closed"?"cb.closed":e==="connected"?"cb.connected":"cb.pending")}function he(e){if(typeof e?.autoCheckin?.enabled!="boolean")throw new Error("INVALID_CHECKIN_RESPONSE");return e.autoCheckin}function Ue({rpc:e,online:n}){const t=s.useCallback(async P=>he(await e("usage.autoCheckin",{},void 0,P)),[e]),o=Q(t,n),l=s.useId(),[i,d]=s.useState(!1),[c,k]=s.useState(),p=s.useRef(null);s.useEffect(()=>()=>{p.current?.abort()},[]);const f=async P=>{if(!n||!o.value||o.loading||o.error||c||p.current||P===o.value.enabled)return;const z=new AbortController;p.current=z,d(!0);try{const O=he(await e("usage.autoCheckin",{enabled:P},void 0,z.signal));z.signal.aborted||o.accept(O)}catch(O){z.signal.aborted||k(O)}finally{z.signal.aborted||(p.current=null,d(!1))}},v=async()=>{await o.refresh()&&k(void 0)},h=o.refresh;s.useEffect(()=>{if(!o.value?.running||i||c||!n)return;const P=setInterval(()=>{document.hidden||h()},5e3);return()=>clearInterval(P)},[h,o.value?.running,i,c,n]);const y=c??o.error,w=K(y),m=y!=null&&n,I=i?C("正在保存","Saving"):o.loading?x("cb.reading"):o.value?.running?x("cb.checkinRunning"):o.value?.ranToday?x("cb.checkinDone"):o.value?o.value.enabled?x("chan.enabled"):x("chan.disabled"):ue("unknown"),T=w===401?x("err.sessionExpired"):w===403?C("当前会话无签到权限","This session lacks check-in permission"):c?C("签到设置保存未确认","Check-in change unconfirmed"):C("签到设置读取失败","Check-in setting read failed");return r.jsx("div",{className:"s2-checkin",children:r.jsxs("div",{className:"s2-checkin-control",children:[r.jsxs("div",{children:[r.jsx("strong",{children:x("cb.autoCheckin")}),r.jsx("div",{id:l,className:"s2-connection-muted",role:m?"alert":"status",children:m?T:I})]}),r.jsxs("div",{className:"s2-checkin-actions",children:[m&&w!==401&&r.jsx(U,{variant:"outline",busy:o.loading,"aria-label":C("重新读取签到设置","Read the check-in setting again"),onClick:v,children:x("action.retry")}),o.value&&w!==401&&r.jsx(we,{checked:o.value.enabled,onCheckedChange:f,"aria-label":x("cb.autoCheckin"),"aria-describedby":l,"aria-disabled":!n||o.loading||!!y||void 0,busy:i})]})]})})}function je(e){if(!e?.statuses||typeof e.statuses!="object"||Array.isArray(e.statuses))throw new Error("INVALID_CHANNEL_RESPONSE");return e.statuses}const Ae=["account.list","model.list"],re=new Set([...Ae,"credits.status","credits.balances"]);function qe({provider:e,status:n,online:t,rpc:o,onChanged:l,onRead:i}){const[d,c]=s.useState(),[k]=s.useState(()=>new AbortController),p=k.signal,[f,v]=s.useState({}),[h,y]=s.useState(),w=s.useRef(void 0),m=s.useRef(new WeakSet),I=s.useRef(new Map),T=s.useRef(new Map),P=s.useRef(null);s.useLayoutEffect(()=>()=>k.abort(),[k]);const z=s.useCallback((u,S,D)=>{const W=P.current;if(W&&re.has(u)){if(u===W.method)return Promise.resolve(W.value);if(T.current.has(u))return Promise.resolve(T.current.get(u));const B=I.current.get(u);if(B)return B;const Z=new DOMException("No previous read to replay","AbortError");return m.current.add(Z),Promise.reject(Z)}const N=o(u,S,D,p);re.has(u)&&N.then(B=>{p.aborted||T.current.set(u,B)},()=>{});const A=u!=="account.list"&&u!=="model.list"?N:N.then(B=>(p.aborted||v(Z=>({...Z,[u]:{}})),B),B=>{throw p.aborted||(v(Z=>({...Z,[u]:{error:B}})),B&&typeof B=="object"&&m.current.add(B)),B});return re.has(u)&&I.current.set(u,A),A},[o,p]),O=s.useCallback((u,S)=>{!p.aborted&&!(S&&typeof S=="object"&&m.current.has(S))&&c(S)},[p]),R=s.useMemo(()=>Object.assign(u=>u==="chan.noAccount"&&f["account.list"]?.error!=null?C("可在上方重试账号读取。","Retry the account read above."):x(u),{get locale(){return ae()},format:x.format}),[f]);async function j(u){if(!(!t||w.current)){w.current=u,y(u);try{const S=await z(u,{provider:e.id});if(p.aborted)return;P.current={method:u,value:S};try{window.dispatchEvent(new CustomEvent("ofm:channels"))}finally{P.current=null}}catch{}finally{w.current=void 0,p.aborted||y(void 0)}}}const L=s.useCallback(async u=>{const S=je(await o("provider.status",{providers:[e.id]},void 0,u));if(u.throwIfAborted(),i(S[e.id]),ie(S[e.id])==="unknown")throw new Error("CHANNEL_STATUS_UNKNOWN");return!0},[i,e.id,o]),E=Q(L,t,0,!1),_=s.useCallback(()=>{p.aborted||(c(void 0),l())},[p,l]),F=ie(n),{accounts:q,enabled:H,totalModels:G,models:M}=Se(n),V=E.error==null?"":K(E.error)===403?C("没有读取权限","Read permission denied"):C("无法读取状态","Could not read status");return r.jsxs("div",{className:"s2-provider-detail","data-testid":"provider-detail",children:[r.jsx("p",{className:"s2-connection-muted",children:$(e,"org")}),r.jsxs("div",{className:"s2-provider-status","data-channel-read":"provider.status",children:[r.jsxs("div",{children:[r.jsx(le,{tone:F==="connected"?"success":F==="unknown"?"warning":"neutral",children:ue(F)}),r.jsx("p",{className:"s2-detail-read-message s2-connection-muted",role:"status",children:E.loading?x("cb.reading"):V})]}),r.jsx(U,{variant:"outline",className:"s2-channel-read-button",busy:E.loading,disabled:!t,onClick:E.refresh,children:V||F==="unknown"?x("action.retry"):C("核验状态","Check status")})]}),r.jsxs("dl",{className:"s2-provider-counts","aria-label":C("可用数量 / 总数","Available / total"),children:[r.jsxs("div",{children:[r.jsx("dt",{children:x("cb.accounts")}),r.jsxs("dd",{children:[H??"—"," / ",q??"—"]})]}),r.jsxs("div",{children:[r.jsx("dt",{children:x("cb.models")}),r.jsxs("dd",{children:[M??"—"," / ",G??"—"]})]})]}),r.jsx("div",{className:"s2-detail-read-slots",children:Ae.map(u=>{const S=f[u],D=u==="account.list",W=h===u,N=K(S?.error),A=D?C("账号列表","Accounts"):C("模型列表","Models"),B=W?x("cb.reading"):N?C("无读取权限","Read denied"):S?.error!=null?C("读取失败","Read failed"):S?C("已读取","Read complete"):C("待展开","Not read");return r.jsxs("div",{className:"s2-detail-read-slot","data-channel-read":u,children:[r.jsxs("div",{children:[r.jsx("strong",{children:A}),r.jsx("p",{className:"s2-detail-read-message s2-connection-muted",role:"status",title:B,children:B})]}),r.jsx(U,{variant:"outline",className:"s2-channel-read-button","aria-label":D?C("重新读取账号列表","Read accounts again"):C("重新读取模型列表","Read models again"),busy:W,disabled:!t||!S,"aria-disabled":!!h||void 0,onClick:()=>j(u),children:S?.error!=null?x("action.retry"):C("重读","Read again")})]},u)})}),d!=null&&r.jsx(X,{online:t,error:d,title:C("此渠道的请求未完成","The request for this channel did not complete")}),r.jsx("fieldset",{disabled:!t||K(d)===401,className:"s2-provider-actions",children:r.jsx(de.ChannelCard,{channel:e,status:n,rpc:z,t:R,onChanged:_,onError:O})}),r.jsx("p",{className:"s2-connection-muted",children:x("cb.credentialNote")})]})}function Ve({rpc:e,summary:n,online:t}){const[o,l]=s.useState(""),[i,d]=s.useState("all"),[c,k]=s.useState(null),[p,f]=s.useState(!1),v=s.useRef(null),h=s.useCallback(()=>v.current,[]),y=s.useCallback(async u=>je(await e("provider.status",{providers:oe.map(S=>S.id)},void 0,u)),[e]),w=Q(y,t,45e3),{refresh:m,patch:I}=w,T=n.reload,P=s.useCallback(()=>{m(),window.dispatchEvent(new CustomEvent("ofm:channels")),T?.()},[m,T]),z=oe.find(u=>u.id===c),O=s.useCallback(u=>{c&&I(S=>{const D={...S};return u?D[c]=u:delete D[c],D})},[c,I]),{rows:R,counts:j,accountTotal:L,partialAccounts:E}=Be(oe,w.value,i,o,$),_=w.loading&&!w.value,F=K(w.error),q=F===void 0,H=p||_&&w.error==null,G=async()=>{f(!0);try{await m()}finally{f(!1)}},M=H?x("cb.reading"):F===403?C("当前管理会话没有读取权限。","This management session lacks read permission."):w.error!=null?ge(w.error):C("渠道状态已读取。","Channel status read."),V=r.jsxs(r.Fragment,{children:[r.jsxs("div",{className:"s2-channel-toolbar",children:[r.jsxs("div",{className:"s2-channel-search",children:[r.jsx(ze,{size:16,"aria-hidden":"true"}),r.jsx(ve,{ref:v,type:"search","aria-label":x("cb.searchChannels"),placeholder:x("cb.searchPlaceholder"),value:o,onChange:u=>l(u.target.value)})]}),r.jsx(Re,{label:x("cb.statusFilter"),value:i,onChange:d,options:[{id:"all",label:x("mdl.allChannels")+" "+j.all},{id:"connected",label:x("cb.connected")+" "+j.connected,disabled:_},{id:"pending",label:x("cb.pending")+" "+j.pending,disabled:_}]}),r.jsx("span",{className:o.trim()||i!=="all"?"s2-channel-result s2-connection-muted":"ui-sr-only","aria-live":"polite",children:x.format("cb.resultCount",{n:R.length})})]}),R.length?r.jsx("div",{className:"s2-channel-rows","aria-label":C("账号渠道","Account channels"),children:R.map(({provider:u,state:S,accounts:D,models:W})=>r.jsx(Le,{itemId:u.id,className:"s2-channel-row",title:$(u,"name"),summary:$(u,"org"),selected:c===u.id,onSelect:k,meta:r.jsxs(r.Fragment,{children:[r.jsxs("span",{children:[x("cb.accounts")," ",r.jsx("strong",{children:D??"—"})]}),r.jsxs("span",{children:[x("cb.models")," ",r.jsx("strong",{children:W??"—"})]})]}),status:r.jsxs(r.Fragment,{children:[r.jsx(le,{tone:S==="connected"?"success":S==="unknown"?"warning":"neutral",children:_&&S==="unknown"?"—":ue(S)}),r.jsxs("span",{className:"s2-channel-row-action",children:[x(S==="connected"||S==="closed"?"cb.manage":"cb.connect"),r.jsx(_e,{size:14,"aria-hidden":"true"})]})]})},u.id))}):r.jsx(J,{kind:"empty",scope:"row",className:"s2-channel-empty",title:x("cb.noMatch"),detail:x("cb.noMatchHint"),actions:r.jsx(U,{variant:"outline",onClick:()=>{l(""),d("all"),v.current?.focus()},children:x("cb.resetFilters")})})]});return r.jsxs(r.Fragment,{children:[F!==401&&r.jsxs("div",{className:"s2-channel-overview",children:[!t&&r.jsx(X,{scope:"row",title:C("无法读取渠道状态","Could not read channel status"),error:w.error,online:t,lastSuccessAt:w.lastSuccessAt}),t&&r.jsxs("div",{className:"s2-directory-read-slot","data-channel-read":"directory","data-problem":w.error!=null||void 0,children:[r.jsxs("div",{children:[r.jsx("strong",{children:w.error!=null?C("无法读取渠道状态","Could not read channel status"):C("渠道状态","Channel status")}),r.jsx("p",{className:"s2-directory-read-message s2-connection-muted",role:"status",title:M,children:M})]}),r.jsx(U,{variant:"outline",className:"s2-channel-read-button",busy:H,onClick:G,children:w.error!=null?x("action.retry"):C("刷新","Refresh")})]}),r.jsxs("div",{className:"s2-channel-band",children:[r.jsxs("dl",{className:"s2-channel-totals",children:[r.jsxs("div",{children:[r.jsx("dt",{children:x("cb.connectedChannels")}),r.jsxs("dd",{children:[q?j.connected:"—",r.jsxs("small",{children:[" / ",j.all]})]}),q&&w.value&&j.unknown>0&&r.jsxs("span",{className:"s2-connection-muted",children:[j.unknown," ",C("条状态未知","with unknown status")]})]}),r.jsxs("div",{children:[r.jsx("dt",{children:E?C("已知本机账号","Known local accounts"):x("cb.localAccounts")}),r.jsx("dd",{children:q?L??"—":"—"})]})]}),r.jsx(Ue,{rpc:e,online:t})]})]}),q&&r.jsx(Ie,{list:V,onClose:()=>k(null),fallbackFocus:h,className:"s2-channel-layout",detail:z?{id:z.id,title:$(z,"name"),content:r.jsx(qe,{provider:z,status:w.value?.[z.id],rpc:e,online:t,onChanged:P,onRead:O},z.id)}:null})]})}const{EacAuth:He,useEacLogin:We,DICT:Ke,poolReading:Je,capacityText:Ge,CHANNEL_PROVIDERS:Qe,LedgerPage:Xe,LogsPage:Ze}=de,a=s.createElement,b=ye(e=>Ke[ae()][e]),g=C,$e=new Set(["loomy"]);function Ye(e){async function n(t,o,l,i,d=18e4){const c=i?AbortSignal.any([i,e]):e;c.throwIfAborted();const k=await se("/channels/rpc",l,c,{timeoutMs:d});if(k?.ok!==!1)return k;const p=pe(200,k,l.payload).message;return{...k,error:typeof k.error=="string"?p:{...k.error,message:p}}}return{ctx:{connection:{rpc:{call:n}}},async rpc(t,o={},l,i){const d=await n("/api","channel-pack",{method:t,payload:o},i,l);if(!d?.ok)throw pe(200,d,o);return d.value}}}function Ee(e){window.dispatchEvent(new CustomEvent("ofm:channels")),e.reload?.()}function en({provider:e,rpc:n,online:t,summary:o,revision:l,signal:i,onSaving:d}){const[c,k]=s.useState(""),[p,f]=s.useState(""),[v,h]=s.useState(!1),[y,w]=s.useState(""),[m,I]=s.useState(),T=s.useRef(!1),P=s.useCallback(async N=>{const A=(await n("provider.status",{providers:[e]},void 0,N))?.statuses?.[e];if(typeof A?.closed!="boolean")throw new Error("CHANNEL_STATUS_UNKNOWN");return A},[e,n]),z=s.useCallback(async N=>{const A=(await n("account.list",{provider:e},void 0,N))?.accounts;if(!Array.isArray(A))throw new Error("INVALID_ACCOUNT_RESPONSE");return A},[e,n]),O=s.useCallback(async N=>{const A=await n("credits.permanentLock",{provider:e},void 0,N);if(typeof A?.locked!="boolean")throw new Error("INVALID_CREDIT_LOCK_RESPONSE");return A},[e,n]),R=Q(P,t),j=Q(z,t),L=$e.has(e),E=Q(O,t&&L),{refresh:_}=R,{refresh:F}=j,{refresh:q}=E;s.useEffect(()=>{l&&Promise.all([_(),F(),q()])},[l,_,F,q]);async function H(N,A){if(!(!t||T.current)){T.current=!0,h(!0),d(!0),I(void 0),w("");try{if(await N(),i.aborted)return;Ee(o),w(b("ct.saved")),await A()}catch(B){i.aborted||I(B)}finally{T.current=!1,i.aborted||(h(!1),d(!1))}}}const G=K(R.error)===void 0?R.value:void 0,M=K(E.error)===void 0?E.value:void 0,V=K(j.error)===void 0?j.value??[]:[],u=Math.max(R.lastSuccessAt??0,j.lastSuccessAt??0,E.lastSuccessAt??0)||void 0,S=V.find(N=>N.id===c),D=!t||v||!!j.error||!S,W=(N,A)=>N.error?a(X,{online:t,error:N.error,title:A,actions:a(U,{variant:"outline",busy:N.loading,disabled:!t,onClick:N.refresh},b("action.retry"))}):N.loading&&N.value===void 0?a(J,{kind:"loading",scope:"row",title:b("cb.reading")}):null;return a(s.Fragment,null,!t&&a(X,{online:t,lastSuccessAt:u}),a("div",{className:"s2-channel-tool-row"},a("div",null,a("strong",null,g("供应商状态","Provider status")),a("div",{className:"s2-connection-muted"},G?G.closed?b("cb.closed"):b("chan.enabled"):g("状态未知","Status unknown"))),a(U,{variant:"outline",disabled:!t||!!R.error||!R.value,busy:v,onClick:()=>H(()=>n("provider.setEnabled",{provider:e,enabled:R.value.closed}),_)},G?.closed?b("ct.enableProvider"):b("ct.disableProvider"))),W(R,g("无法读取供应商状态","Could not read provider status")),L&&a(s.Fragment,null,a("div",{className:"s2-channel-tool-row"},a("div",null,a("strong",null,b("ct.lockCredits")),M&&a("div",{className:"s2-connection-muted"},M.windowDays?b.format("ct.lockWindowed",{days:M.windowDays}):b("ct.lockPlain"))),M&&a(we,{checked:M.locked,"aria-label":b("ct.lockCredits"),disabled:!t||!!E.error,busy:v,onCheckedChange:N=>H(()=>n("credits.permanentLock",{provider:e,locked:N}),q)})),W(E,g("无法读取积分锁定设置","Could not read the credit lock"))),a("div",{className:"s2-channel-tool-fields"},a(ce,{label:b("ct.account")},N=>a(Ce,{...N,value:S?c:"",disabled:v||!V.length,onChange:A=>{k(A.target.value),f(V.find(B=>B.id===A.target.value)?.nickname??"")}},a("option",{value:""},b("ct.pickAccount")),V.map(A=>a("option",{value:A.id,key:A.id},A.nickname??A.id)))),a(ce,{label:b("ct.nickname")},N=>a(ve,{...N,value:p,disabled:D,onChange:A=>f(A.target.value)}))),W(j,g("无法读取此供应商的账号","Could not read accounts for this provider")),a("div",{className:"s2-connection-actions"},a(U,{variant:"outline",disabled:D,onClick:()=>H(()=>n("account.update",{accountId:c,patch:{nickname:p}}),F)},b("ct.saveNickname")),a(U,{variant:"outline",disabled:D,onClick:()=>H(()=>n("account.reorder",{provider:e,orderedIds:[c,...V.filter(N=>N.id!==c).map(N=>N.id)]}),F)},b("ct.preferAccount")),a(U,{variant:"outline",disabled:D,onClick:()=>H(()=>n("account.reset",{accountId:c}),F)},b("ct.resetThrottle"))),m&&a(X,{title:b("ct.rpcError"),error:m,online:t}),a("div",{role:"status",className:"s2-connection-muted"},y))}const nn=8*1024*1024;async function an(e){if(e.size>nn)return{error:"size"};try{const n=JSON.parse(await e.text());return n&&typeof n=="object"&&!Array.isArray(n)?{payload:n}:{error:"format"}}catch{return{error:"format"}}}function tn({rpc:e,online:n,signal:t,onImported:o}){const l=s.useRef(null),i=s.useRef(null),d=s.useRef(null),c=s.useRef(!1),[k,p]=s.useState(!1),[f,v]=s.useState(""),[h,y]=s.useState(),[w,m]=s.useState(""),I=s.useRef(!1);function T(){d.current=null,p(!1)}async function P(O){const R=O.target.files?.[0];if(O.target.value="",!(!R||!n||c.current)){c.current=!0,v("read"),y(void 0),m(""),I.current=!1;try{const j=await an(R);if(t.aborted)return;j.error?(I.current=!0,y(j.error)):(d.current=j.payload,p(!0))}finally{c.current=!1,t.aborted||v("")}}}async function z(O){if(!(!n||c.current)){c.current=!0,v(O),m(""),y(void 0),I.current=!1;try{if(O==="import"){const R=d.current;if(T(),!R||(await e("backup.import",{payload:R}),t.aborted))return;o(),m(g("备份已合并。","Backup merged."))}else{const R=await e("backup.export");if(t.aborted)return;const j=new Blob([JSON.stringify(R.payload,null,2)],{type:"application/json"}),L=URL.createObjectURL(j),E=document.createElement("a");E.href=L,E.download="ofm-channels-"+new Date().toISOString().slice(0,10)+".json",E.click(),setTimeout(()=>URL.revokeObjectURL(L),6e4),m(g("已发起备份下载。","Backup download started."))}}catch(R){t.aborted||y(R)}finally{c.current=!1,t.aborted||v("")}}}return a(xe,{label:g("账号备份","Account backup"),description:b("ct.backupNote")},a("div",{className:"s2-connection-actions"},a(U,{variant:"outline",busy:f==="export",disabled:!n||f!==""&&f!=="export",onClick:()=>z("export")},b("ct.exportBackup")),a(U,{ref:i,variant:"outline",busy:f==="read"||f==="import",disabled:!n||f==="export",onClick:()=>l.current?.click()},b("ct.importBackup")),a("input",{ref:l,type:"file",hidden:!0,accept:".json,application/json",onChange:P})),h&&a(X,{online:n,error:h,title:g("无法处理备份","Could not process the backup"),detail:h==="size"?g("备份文件不能超过 8 MiB。","The backup cannot exceed 8 MiB."):I.current?g("请选择内容有效的 JSON 备份文件。","Choose a backup file containing a valid JSON object."):g("请确认文件使用支持的备份格式，或检查本机服务后重试。","Check the backup format or local service, then try again.")}),a("div",{role:"status",className:"s2-connection-muted"},w),a(Me,{open:k,onClose:T,title:g("合并账号备份？","Merge account backup?"),restoreFocus:()=>i.current,className:"s2-backup-dialog",footer:a("div",{className:"s2-backup-actions"},a(U,{variant:"outline",onClick:T},g("取消","Cancel")),a(U,{disabled:!n,onClick:()=>z("import")},g("合并备份","Merge backup")))},a("p",{className:"s2-backup-copy"},g("账号、模型开关和积分锁定设置会按备份规则合并到当前工作区。请确认文件来自你信任的位置。","Accounts, model switches and credit-lock settings will merge into this workspace under the existing backup rules. Confirm that you trust the file."))))}function sn({summary:e,rpc:n,online:t,signal:o}){const[l,i]=s.useState("lobsterai"),[d,c]=s.useState(0),[k,p]=s.useState(!1);return a("section",{className:"s2-channel-tools","aria-label":b("ct.toolsHeading")},a(xe,{label:b("ct.toolsHeading")},a(ce,{label:b("ct.provider")},f=>a(Ce,{...f,value:l,disabled:k,onChange:v=>i(v.target.value)},Qe.map(v=>a("option",{value:v.id,key:v.id},$(v,"name"))))),a(en,{key:l,provider:l,rpc:n,online:t,summary:e,revision:d,signal:o,onSaving:p})),a(tn,{rpc:n,online:t,signal:o,onImported:()=>{Ee(e),c(f=>f+1)}}))}function on({page:e,summary:n,online:t}){const[o]=s.useState(()=>new AbortController),{signal:l}=o;s.useEffect(()=>()=>o.abort(),[o]);const{ctx:i,rpc:d}=s.useMemo(()=>Ye(l),[l]);return e==="accounts"?a(Ve,{rpc:d,summary:n,online:t}):e==="tools"?a(sn,{rpc:d,summary:n,online:t,signal:l}):a(e==="ledger"?Xe:Ze,{t:b,ctx:i,summary:n})}function rn({summary:e}){const[n,t]=s.useState("accounts"),o=Ne(),l=["accounts","ledger","logs","tools"].map((i,d)=>({id:i,label:b(["ct.tabAccounts","ct.tabLedger","ct.tabLogs","ct.tabTools"][d])}));return a("section",{className:"s2-channel-console"},a(ke,{title:g("账号渠道","Account channels"),description:b("ct.sub")}),a(Fe,{label:b("ct.tabsAria"),options:l,value:n,onChange:t,children:i=>a(on,{page:i,summary:e,online:o})}))}const te="eac.done",me=Object.assign(e=>e===te?te:e==="eac.startFailed"?g("无法完成授权操作。请核验当前状态后再试。","Could not complete the authorization action. Check the current status before trying again."):e==="eac.pollFailed"?g("暂时无法领取授权，正在自动重试。","Could not collect authorization. Retrying automatically."):b(e),{get locale(){return ae()},format:b.format});function cn(e){if(typeof e?.available!="boolean"||typeof e.authorized!="boolean"||e.unverified!==void 0&&typeof e.unverified!="boolean")throw new Error("INVALID_EAC_STATUS");if([null,"direct","worker"].includes(e.mode))return e;if(!Object.hasOwn(e,"mode")&&!e.authorized&&e.local===!1&&e.login===""&&!e.unverified)return{...e,mode:e.available?"worker":null};throw new Error("INVALID_EAC_STATUS")}async function ln(e){const n=await se("/eac/pool",void 0,e,{timeoutMs:25e3});if(!dn(n))throw new Error("INVALID_EAC_POOL");return n}function dn(e){return e?.ok===!0&&Number.isFinite(e.inflight)&&e.inflight>=0}function un(e){const n=d=>typeof d=="number"&&Number.isFinite(d)&&d>=0?d:null,t=n(e.inflight),o=n(e.active24h),l=n(e.pool),i=l>0&&o!==null?o/l*100:null;return{inflight:t,active:o,capacity:l,percent:i!==null&&Number.isFinite(i)?Math.round(i):null}}function fn({online:e}){const n=Q(ln,e,3e4),t=K(n.error)===void 0,o=n.value&&t?un(n.value):void 0,l=o&&Je(n.value).level,i=b("eac.poolUnknown"),d=new Intl.NumberFormat(fe()),c=p=>p===null?i:d.format(p),k=a(U,{variant:"outline",busy:n.loading,disabled:!e,onClick:n.refresh},b("action.retry"));return a("section",{className:"s2-eac-group s2-eac-pool","aria-labelledby":"s2-eac-pool-title"},a("h2",{id:"s2-eac-pool-title"},g("协付资源池","Co-paid resource pool")),n.loading&&!o&&!n.error&&a(J,{kind:"loading",scope:"row",title:b("eac.poolLoading")}),!e&&t&&a(De,{tone:"warning",role:"status","data-state":"offline"},o?g("当前离线，显示缓存读数。联网后会重新读取。","Offline. Showing cached readings until you reconnect."):g("当前离线，尚无资源池缓存。","Offline. No cached pool readings are available.")),n.error&&(e||!t)&&(n.error.status===404?a(J,{kind:"empty",scope:"row",title:b("eac.poolUnavailable"),actions:k}):a(X,{online:e,error:n.error,title:g("资源池读取失败","Could not read the resource pool"),detail:o?g("保留控制台最后读到的资源池数据。","Keeping the last pool data read by the console."):void 0,actions:k})),o&&a(s.Fragment,null,a("dl",{className:"s2-eac-readings"},[[g("当前并发请求","Concurrent requests"),o.inflight],[g("24 小时活跃","Active in 24 hours"),o.active],[g("资源池容量","Pool capacity"),o.capacity]].map(([p,f])=>a("div",{key:p},a("dt",null,p),a("dd",null,c(f))))),o.percent!==null&&a("div",{className:"s2-eac-capacity"},a("div",null,a("span",null,g("活跃量 / 容量","Active / capacity")),a("strong",null,c(o.percent)+"%")),a("div",{className:"s2-eac-meter","aria-hidden":"true"},a("span",{style:{transform:"scaleX("+Math.min(o.percent,100)/100+")"}})),o.percent>100&&a("div",{className:"s2-eac-over"},g("活跃量已超过容量。","Active users exceed capacity."))),(l==="over"||l==="busy")&&a("div",{className:"s2-eac-over"},l==="over"?g("资源池当前负载偏高。","The pool is under high load."):g("资源池当前繁忙。","The pool is currently busy.")),o.capacity!==null&&a("p",{className:"s2-connection-muted"},Ge(n.value,b)),a("p",{className:"s2-connection-muted"},g("控制台最后读取","Last read by the console")," ",a("time",{dateTime:new Date(n.lastSuccessAt).toISOString()},new Date(n.lastSuccessAt).toLocaleString(fe(),{dateStyle:"medium",timeStyle:"short"})))))}const be="ofm.eac.pending:/api/management";function pn(e,n){let t,o;try{t=e(),o=JSON.parse(t.getItem(be))}catch{return!0}if(o===null)return!0;if(o.link!==n)return!1;try{return t.removeItem(be),!0}catch{return!1}}function hn({summary:e,online:n,auth:t,history:o,onAuth:l,onLogout:i,onFinished:d,onStart:c,onNotice:k,loginTrigger:p}){const f=We({t:me,summary:e,onAuth:l}),[v,h]=s.useState(!1),y=s.useRef(null),w=s.useRef(null);w.current=f.pending,s.useLayoutEffect(()=>()=>y.current?.request?.abort(),[]);const{value:m,refresh:I}=t,T=K(t.error)!==void 0,P=m?.unverified===!0,z=f.pending!==null,O=n&&!t.error&&!P&&m?.available===!0&&m.mode==="worker",R=!T&&z,[j,L]=s.useState(!1),E=M=>(p.current=M.currentTarget,h(!1),L(!1),c(),f.login()),_=()=>(y.current?.request?.abort(),y.current=null,h(!1),L(!0),c(),i(),f.logout());async function F(M){if(!n||!f.pending||f.busy||y.current?.request)return;const{link:V}=f.pending,u=new AbortController,S=ne(),D={link:V,request:u,trigger:M.currentTarget};y.current=D,h(!1);const W=()=>!u.signal.aborted&&S===ne()&&y.current===D&&w.current?.link===V;try{const N=await se("/eac/login/cancel?link="+encodeURIComponent(V),{},u.signal);if(!W())return;const A=N?.status==="ok";if(!A&&N?.ok!==!0)throw new Error("EAC_CANCEL_UNCONFIRMED");pn(()=>window.sessionStorage,V)&&(y.current=null,d(A?"completed":"cancelled",D,!0))}catch{W()&&h(!0)}finally{y.current===D&&(D.request=null)}}s.useLayoutEffect(()=>{const M=y.current;if(!M||f.pending?.link===M.link||(M.request?.abort(),y.current=null,h(!1),z))return;const V=f.notice===te?"completed":f.notice===""?"cancelled":null;d(V,M,!1)},[f.pending,f.notice,z,d]);let q=f.notice;q===te&&(q=!j&&O&&m.authorized?g("协付授权成功。","Co-paid access authorized."):""),v&&z&&(q=b("eac.cancelFailed")),T&&(q=""),s.useLayoutEffect(()=>{k(q)},[k,q]);const H=a(U,{variant:"outline",busy:t.loading,disabled:!n||f.busy,onClick:I},b("eac.recheck")),G=a(U,{variant:"outline",busy:t.loading,disabled:!n,onClick:I},b("action.retry"));return a(s.Fragment,null,t.loading&&!m&&!t.error&&a(J,{kind:"loading",scope:"row",title:g("正在核验协付授权","Checking authorization")}),(!n||t.error)&&a(X,{online:n,error:t.error,title:g("无法查询协付授权","Could not query authorization"),actions:G,lastSuccessAt:o?.at}),!n&&!T&&o&&a("div",{className:"s2-connection-muted"},g("上次核验（历史）","Last verified status (historical)")," · ",o.available===!1?g("未开通","Unavailable"):b(o.authorized?"eac.pillOk":"eac.pillLocked")),n&&!t.error&&m?.available===!1&&a(J,{kind:"empty",scope:"row",title:b("eac.noLane"),actions:H}),n&&!t.error&&m?.available&&m.mode==="direct"&&a("div",{className:"s2-connection-actions"},a(le,{tone:"success"},b("eac.pillOk")),a("span",null,g("协付渠道已由本机配置接通。","Co-paid access is configured on this device.")),H),n&&!t.error&&P&&a(J,{kind:"error",scope:"row",title:g("协付授权尚未核实","Authorization could not be verified"),detail:m.local===!0?g("本机保存了授权，但协付服务暂时无法确认。","Authorization is saved locally, but the service could not confirm it."):g("协付服务暂时无法核验授权。","The service could not verify authorization."),actions:a("div",{className:"s2-connection-actions"},H,m.local===!0&&!z?a(U,{variant:"outline",busy:f.busy,onClick:_},b("eac.logout")):null)}),(O||R)&&a("div",{className:"s2-eac-auth-controls","data-unconfirmed":!O||void 0},a(He,{t:me,auth:O?m:{available:!0,authorized:!1},eacLogin:{...f,login:E,cancel:F,logout:_,notice:"",refresh:I,busy:f.busy||!n}}),O&&!m.authorized&&a("div",{className:"s2-connection-actions"},H)))}function mn({summary:e}){const n=Ne(),t=s.useRef(null),o=s.useCallback(async L=>{const E=ne();try{const _=cn(await se("/eac/status",void 0,L,{timeoutMs:22e3}));return L.throwIfAborted(),E===ne()&&!_.unverified&&(t.current={at:Date.now(),epoch:E,available:_.available,authorized:_.authorized}),_}catch(_){throw!L.aborted&&K(_)!==void 0&&(t.current=null),_}},[]),l=Q(o,n),{value:i,refresh:d,cancel:c}=l,k=K(l.error)===void 0&&t.current?.epoch===ne()?t.current:null,[p,f]=s.useState(0),[v,h]=s.useState(null),[y,w]=s.useState(""),m=s.useRef(null),I=s.useRef(null),T=s.useRef(null),P=s.useCallback(()=>{c(),d()},[c,d]),z=s.useCallback(()=>h(null),[]),O=s.useCallback(()=>{t.current=null,c()},[c]),R=s.useCallback((L,E,_)=>{T.current={trigger:E.trigger,outcome:L,lastStatus:i},h({outcome:L}),_&&(w(""),f(F=>F+1),L==="completed"&&(P(),e.reload?.()))},[P,e.reload,i]);s.useLayoutEffect(()=>{const L=T.current;if(!L||L.outcome==="completed"&&n&&!l.error&&i===L.lastStatus&&!i?.authorized||(T.current=null,document.activeElement!==document.body&&document.activeElement!==L.trigger))return;const E=m.current,_=E.querySelector(".s2-eac-auth-controls button.ofm_btn.primary"),F=[I.current,_,...E.querySelectorAll("button"),E.querySelector("h2")].find(Pe);F&&(F.focus({preventScroll:!0}),Oe(F))},[l.error,n,v,i]);let j=y;return!j&&v?.outcome==="cancelled"&&(j=g("已取消此次授权。","Authorization cancelled.")),!j&&v?.outcome==="completed"&&n&&!l.error&&!i?.unverified&&i?.authorized&&(j=g("协付授权成功。","Co-paid access authorized.")),K(l.error)!==void 0&&(j=""),a("section",{className:"s2-eac"},a(ke,{title:b("nav.eac"),description:b("eac.sub")}),a("div",{className:"s2-eac-layout"},a("section",{ref:m,className:"s2-eac-group s2-eac-auth","aria-labelledby":"s2-eac-auth-title"},a("h2",{id:"s2-eac-auth-title",tabIndex:-1},g("渠道授权","Channel authorization")),a(hn,{key:p,summary:e,online:n,auth:l,history:k,onAuth:P,onLogout:O,onFinished:R,onStart:z,onNotice:w,loginTrigger:I}),a("p",{className:j?"s2-eac-notice":"ui-sr-only",role:"status","aria-atomic":!0},j)),a(fn,{online:n})))}let Y;function yn(e,n){Y||(Y=Te.createRoot(document.getElementById("channel-root"))),Y.render(a(s.Fragment,null,a("style",null,bn),a(e==="eac"?mn:rn,{summary:n})))}function wn(){Y&&(Y.unmount(),Y=void 0)}const bn=`
.s2-channel-console, .s2-eac { min-inline-size: 0; font: var(--type-body); }
/* Isolate text rasterization on Windows without changing the control's hit box or focus ring. */
:is(.s2-channel-console, .s2-eac) .ui-button-content,
.s2-eac-auth-controls .ofm_btn {
  isolation: isolate;
  transform: translateZ(0);
}
.s2-channel-console .s2-connection-muted, .s2-eac .s2-connection-muted {
  color: var(--fg-2); font: var(--type-compact); overflow-wrap: anywhere;
}
.s2-channel-console .ui-tabs-bar { margin-block-end: var(--s-5); }
.s2-channel-console .ui-tabs-bar [role="tablist"] { flex-wrap: wrap; }
.s2-channel-console .ui-tabs-bar [role="tab"] { min-block-size: var(--target); white-space: normal; }
.s2-channel-console [role="tabpanel"] { min-inline-size: 0; }
.s2-channel-console .s2-channel-band {
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(14rem, 1fr);
  align-items: start; margin-block: var(--s-3) var(--s-5);
  background: var(--bg-1); border: 1px solid var(--line-2); border-radius: var(--r-lg);
}
.s2-channel-console .s2-channel-totals {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); margin: 0;
}
.s2-channel-console .s2-channel-totals > div { padding: var(--s-3) var(--s-4); min-inline-size: 0; }
.s2-channel-console .s2-channel-totals > div + div { border-inline-start: 1px solid var(--line-1); }
.s2-channel-console .s2-channel-totals dt { color: var(--fg-2); font: var(--type-label); }
.s2-channel-console .s2-channel-totals dd { margin: 0; color: var(--fg-0); font: var(--type-h2); font-variant-numeric: tabular-nums; }
.s2-channel-console .s2-channel-totals small { color: var(--fg-2); font: var(--type-compact); }
.s2-channel-console .s2-checkin {
  align-self: stretch; min-inline-size: 0; border-inline-start: 1px solid var(--line-1);
  padding: var(--s-3) var(--s-4);
}
.s2-channel-console .s2-checkin-control {
  display: grid; min-block-size: var(--target); grid-template-columns: minmax(0, 1fr) auto;
  align-items: center; gap: var(--s-3);
}
.s2-channel-console .s2-checkin-control strong { color: var(--fg-0); font: var(--type-h3); }
.s2-channel-console .s2-checkin-actions { display: flex; align-items: center; gap: var(--s-2); }
.s2-channel-console .s2-checkin-control .s2-connection-muted { min-block-size: calc(2 * 20px); }
.s2-channel-read-button.ui-button {
  inline-size: 6rem; block-size: var(--target); min-block-size: var(--target); padding-inline: var(--s-2);
}
.s2-channel-read-button .ui-button-content { white-space: nowrap; }
.s2-directory-read-slot {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center;
  gap: var(--s-3); padding-block: var(--s-2); border-block-end: 1px solid var(--line-1);
}
.s2-directory-read-slot strong, .s2-detail-read-slot strong { font: var(--type-label); }
.s2-directory-read-message {
  margin: 0; line-height: 20px !important; block-size: 40px; overflow: hidden;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
}
.s2-detail-read-slots {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--s-3); border-block-end: 1px solid var(--line-1);
}
.s2-detail-read-slot {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center;
  gap: var(--s-1); min-block-size: var(--target); padding-block: var(--s-2);
}
.s2-detail-read-slot .s2-channel-read-button.ui-button { inline-size: 4.25rem; padding-inline: var(--s-1); }
.s2-provider-detail .s2-detail-read-message {
  block-size: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

.s2-channel-console .s2-channel-toolbar {
  display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2) var(--s-3);
  margin-block-end: var(--s-3);
}
.s2-channel-console .s2-channel-result { margin-inline-start: auto; }
.s2-channel-console .s2-channel-search { position: relative; flex: 1 1 13rem; max-inline-size: 22rem; }
.s2-channel-console .s2-channel-search svg {
  position: absolute; inset-inline-start: var(--s-3); inset-block-start: calc((var(--target) - 16px) / 2);
  pointer-events: none; color: var(--fg-2);
}
#channel-root .s2-channel-console .s2-channel-search .ui-input {
  inline-size: 100%; min-block-size: var(--target); padding-inline-start: calc(var(--s-3) + 24px);
  background: var(--bg-2); font: var(--type-body);
}
.s2-channel-console .s2-channel-toolbar [role="group"] { flex-wrap: wrap; max-inline-size: 100%; }
.s2-channel-console .s2-channel-toolbar button:disabled .ui-button-content {
  color: color-mix(in srgb, var(--fg-2) 76%, var(--fg-0));
}
.s2-channel-console .s2-channel-rows {
  padding: var(--s-1); background: var(--bg-1); border: 1px solid var(--line-2); border-radius: var(--r-lg);
}
.s2-channel-console .s2-channel-row.ui-button {
  min-block-size: 58px; border-radius: var(--r-sm); padding-block: var(--s-2);
}
.s2-channel-console .s2-channel-row:last-child { border-block-end-color: transparent; }
.s2-channel-console .s2-channel-row > .ui-button-content {
  display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, .95fr); gap: var(--s-2) var(--s-3);
}
.s2-channel-console .s2-channel-row .ui-list-detail-row-copy { gap: var(--s-1); white-space: normal; overflow-wrap: anywhere; }
.s2-channel-console .s2-channel-row .ui-list-detail-row-meta {
  display: flex; flex-wrap: wrap; gap: var(--s-1) var(--s-3);
}
.s2-channel-console .s2-channel-row .ui-list-detail-row-status {
  display: flex; align-items: center; justify-content: flex-end; gap: var(--s-2); flex-wrap: wrap;
}
.s2-channel-console .s2-channel-row-action {
  display: inline-flex; align-items: center; gap: var(--s-1); color: var(--accent); font: var(--type-label);
}
.s2-channel-console .s2-channel-layout[data-layout="desktop"][data-has-detail] {
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
}
.s2-channel-console .s2-channel-layout[data-layout="desktop"] .ui-detail-dialog[data-detail-presentation="inline"][open] {
  position: sticky; inset-block-start: calc(var(--target) + var(--s-6));
  max-block-size: calc(100dvh - var(--target) - var(--s-7)); overflow: auto;
}
.s2-provider-detail { display: grid; gap: var(--s-3); min-inline-size: 0; font: var(--type-body); color: var(--fg-0); }
.s2-provider-detail p { margin: 0; }
.s2-provider-detail .s2-connection-muted { color: var(--fg-2); font: var(--type-compact); overflow-wrap: anywhere; }
.s2-provider-detail .s2-provider-status {
  display: flex; align-items: center; justify-content: space-between; gap: var(--s-2);
  min-block-size: 68px; padding-block: var(--s-2); border-block: 1px solid var(--line-1);
}
.s2-provider-detail .s2-provider-status > * { min-inline-size: 0; }
.s2-provider-detail .s2-provider-counts { display: flex; flex-wrap: wrap; gap: var(--s-2) var(--s-5); margin: 0; }
.s2-provider-detail .s2-provider-counts > div { display: flex; align-items: baseline; gap: var(--s-2); }
.s2-provider-detail .s2-provider-counts dt { color: var(--fg-2); font: var(--type-compact); }
.s2-provider-detail .s2-provider-counts dd { margin: 0; font: var(--type-h3); font-variant-numeric: tabular-nums; }
.s2-provider-detail .s2-provider-actions { min-inline-size: 0; border: 0; padding: 0; margin: 0; }
.s2-provider-detail .ofm_chan {
  padding: var(--s-1); border: 0; border-radius: 0; background: transparent; box-shadow: none; min-inline-size: 0;
}
.s2-provider-detail .ofm_chan:hover { transform: none; border-color: transparent; box-shadow: none; }
.s2-provider-detail .ofm_chan::before, .s2-provider-detail .ofm_chanhead,
.s2-provider-detail .ofm_chanmeta > span:nth-child(-n+2) { display: none; }
.s2-provider-detail :is(.ofm_chanacts, .ofm_chanmeta, .ofm_acctacts, .ofm_row) { flex-wrap: wrap; gap: var(--s-2); }
.s2-provider-detail :is(.ofm_chanfold, .ofm_acct, .ofm_chan, .ofm_note) { overflow-wrap: anywhere; }
.s2-provider-detail .ofm_note { color: var(--fg-2); font: var(--type-compact); }
.s2-provider-detail :is(button, a[href], input, select),
.s2-eac .s2-eac-auth-controls :is(button, a[href]) {
  min-block-size: var(--target); min-inline-size: var(--target);
}
.s2-provider-detail :is(button, a[href], input, select):focus-visible,
.s2-eac .s2-eac-auth-controls :is(button, a[href]):focus-visible {
  outline: 2px solid var(--accent); outline-offset: 2px;
}
.s2-channel-console .s2-channel-tools { display: grid; gap: var(--s-6); max-inline-size: var(--form-measure); }
.s2-channel-console .s2-channel-tools .ui-field-group { padding-block: var(--s-3); border-block-end: 1px solid var(--line-1); }
.s2-channel-console .s2-channel-tool-row {
  display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap;
  gap: var(--s-2); padding-block: var(--s-2); border-block-end: 1px solid var(--line-1);
}
.s2-channel-console .s2-channel-tool-fields { display: grid; gap: var(--s-3); grid-template-columns: repeat(2, minmax(0, 1fr)); }
.s2-channel-console .s2-channel-tool-fields > * { min-inline-size: 0; }
.s2-channel-console .s2-connection-actions, .s2-eac .s2-connection-actions, .s2-backup-dialog .s2-backup-actions {
  display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2);
}
.s2-backup-dialog :is(.s2-backup-copy, .s2-backup-actions) { margin: 0; padding: var(--s-4) var(--s-5); }
.s2-backup-dialog .s2-backup-copy { color: var(--fg-1); font: var(--type-body); }
.s2-backup-dialog .s2-backup-actions { justify-content: flex-end; border-block-start: 1px solid var(--line-1); }
.s2-eac .s2-eac-layout { display: grid; align-items: start; gap: var(--s-5); max-inline-size: 76rem; }
.s2-eac .s2-eac-group {
  display: grid; gap: var(--s-3); min-inline-size: 0; padding: var(--s-4);
  background: var(--bg-1); border: 1px solid var(--line-2); border-radius: var(--r-lg);
}
.s2-eac .s2-eac-group h2 { margin: 0; font: var(--type-h2); }
.s2-eac .s2-eac-group p { margin: 0; }
.s2-eac .s2-eac-auth-controls { display: grid; gap: var(--s-2); min-inline-size: 0; }
.s2-eac .s2-eac-auth-controls .ofm_row { padding: 0; border: 0; flex-wrap: wrap; }
.s2-eac .s2-eac-auth-controls .ofm_note { max-inline-size: 54ch; }
.s2-eac .s2-eac-auth-controls .ofm_starbtn { border-radius: var(--r-2); }
.s2-eac .ui-state-slot:is([data-state="loading"], [data-state="empty"]) .ui-inline-notice {
  padding: var(--s-1) 0; border: 0; background: transparent;
}
.s2-eac .s2-eac-auth-controls[data-unconfirmed] > :is(.ofm_row, .ofm_note) { display: none; }
.s2-eac .s2-eac-auth-controls :is(.ofm_callout, .ofm_callout > div > div) { min-inline-size: 0; flex-wrap: wrap; }
.s2-eac .s2-eac-auth-controls :is(.ofm_pill, .ofm_note, .ofm_starbtn, .ofm_callout) {
  font: var(--type-compact); overflow-wrap: anywhere;
}
.s2-eac .s2-eac-auth-controls .ofm_callout a { display: inline-flex; align-items: center; }
.s2-eac .s2-eac-notice {
  color: var(--fg-1); font: var(--type-compact); padding: var(--s-3);
  background: var(--bg-2); border-radius: var(--r-sm); overflow-wrap: anywhere;
}
.s2-eac .s2-eac-readings { margin: 0; font-variant-numeric: tabular-nums; }
.s2-eac .s2-eac-readings > div, .s2-eac .s2-eac-capacity > div:first-child {
  display: flex; align-items: baseline; justify-content: space-between; gap: var(--s-2); flex-wrap: wrap;
}
.s2-eac .s2-eac-readings > div { min-block-size: var(--target); align-items: center; border-block-end: 1px solid var(--line-1); }
.s2-eac .s2-eac-readings dt, .s2-eac .s2-eac-capacity span { color: var(--fg-2); font: var(--type-compact); }
.s2-eac .s2-eac-readings dd { margin: 0; color: var(--fg-0); font: var(--type-h3); }
.s2-eac :is(.s2-eac-readings dd, .s2-eac-capacity strong) { font-variant-numeric: tabular-nums; }
.s2-eac .s2-eac-meter { block-size: var(--s-1); margin-block: var(--s-2); border-radius: var(--r-sm); background: var(--bg-4); }
.s2-eac .s2-eac-meter > span { display: block; block-size: 100%; border-radius: inherit; transform-origin: left; background: var(--accent); }
.s2-eac .s2-eac-over { color: var(--warn); font: var(--type-compact); }
@media (min-width: 960px) {
  .s2-eac .s2-eac-layout { grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); }
}
@media (min-width: 720px) and (max-width: 959px) {
  .s2-eac .s2-eac-layout { max-inline-size: 42rem; }
}
@media (max-width: 719px) {
  :is(.s2-channel-console, .s2-eac) > .ui-page-header { margin-block-end: var(--s-3); }
  .s2-channel-console .ui-tabs-bar { margin-block-end: var(--s-3); }
  .s2-channel-console .ui-tabs-bar [role="tablist"] {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) repeat(2, minmax(0, .85fr)) minmax(0, 1.15fr);
    inline-size: 100%;
  }
  .s2-channel-console .ui-tabs-bar [role="tab"] { padding-inline: var(--s-1); font: var(--type-compact); }
  .s2-channel-console .ui-tabs-bar [role="tab"]:lang(zh) { white-space: nowrap; }
  .s2-channel-console .s2-directory-read-slot {
    padding-block: 0;
    margin-block-end: var(--s-2);
    min-block-size: var(--target);
  }
  .s2-channel-console .s2-directory-read-slot:not([data-problem]) strong { display: none; }
  .s2-channel-console .s2-channel-band {
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    margin-block: 0 var(--s-3);
  }
  .s2-channel-console .s2-channel-totals > div { padding: var(--s-2); }
  .s2-channel-console .s2-channel-totals dd { font: var(--type-h3); white-space: nowrap; }
  .s2-channel-console .s2-channel-totals dd small { font: var(--type-label); }
  .s2-channel-console .s2-checkin { padding: var(--s-2); }
  .s2-channel-console .s2-checkin-control { gap: var(--s-1); }
  .s2-channel-console .s2-checkin-control strong { font: var(--type-label); }
  .s2-channel-console .s2-checkin-control .s2-connection-muted { min-block-size: 18px; font: var(--type-label); }
  .s2-channel-console .s2-checkin-actions { justify-content: flex-end; flex-wrap: wrap; }
  .s2-channel-console:has(.s2-channel-layout[data-layout="compact"][data-has-detail]) .s2-channel-overview { display: none; }
  .s2-channel-console .s2-channel-empty .ui-inline-notice { flex-wrap: wrap; }
  .s2-channel-console .s2-channel-toolbar { margin-block-end: var(--s-2); }
  .s2-channel-console .s2-channel-row.ui-button { padding-block: var(--s-1); }
  .s2-eac .s2-eac-layout, .s2-eac .s2-eac-group { gap: var(--s-2); }
  .s2-eac .s2-eac-group { padding: var(--s-3); }
  .s2-eac .s2-eac-readings > div { min-block-size: var(--s-6); }
  .s2-eac .ui-state-slot .ui-inline-notice { flex-wrap: wrap; }
  .s2-eac .ui-state-slot .ui-inline-message { flex-basis: 100%; }
  .s2-channel-console .s2-channel-toolbar { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
  .s2-channel-console .s2-channel-search { grid-column: 1; grid-row: 1; max-inline-size: none; }
  .s2-channel-console .s2-channel-toolbar > .s2-connection-muted { grid-column: 2; grid-row: 1; }
  .s2-channel-console .s2-channel-toolbar > [role="group"] {
    display: grid; grid-column: 1 / -1; grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .s2-channel-console .s2-channel-toolbar > [role="group"] .ui-button { min-inline-size: 0; padding-inline: var(--s-1); }
  .s2-channel-console .s2-channel-toolbar > [role="group"] .ui-button-content { white-space: nowrap; }
  .s2-channel-console .s2-channel-row > .ui-button-content { grid-template-columns: minmax(0, 1fr) auto; }
  .s2-channel-console .s2-channel-row .ui-list-detail-row-meta { grid-area: 2 / 1; }
  .s2-channel-console .s2-channel-row .ui-list-detail-row-status {
    grid-area: 1 / 2 / span 2; align-content: center; flex-direction: column; align-items: flex-end;
  }
  .s2-channel-console .s2-channel-tool-fields { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 359px) {
  .s2-channel-console .ui-tabs-bar [role="tablist"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`;export{wn as hide,yn as show};
