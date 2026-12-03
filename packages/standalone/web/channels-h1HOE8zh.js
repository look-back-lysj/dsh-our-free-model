import{r as t,v as te,j as r,Q as G,N as ge,p as oe,d as ze,I as ve,a3 as Re,U as Le,l as ie,a4 as _e,k as $,B as V,T as Ie,a5 as ye,a6 as we,a7 as Te,a1 as ae,a8 as ne,a9 as Pe,aa as Fe,P as ke,ab as Oe,f as De,n as fe,ac as pe,V as xe,W as ce,e as Ce,ad as he,D as Me}from"./app.js";import{shared as de}from"./_ofm-shared-client-BT_2uDRR.js";const k=ye(e=>de.DICT[te()][e]);function x(e,n){return te()==="en"?n:e}function W(e){if(e&&typeof e=="object"&&"status"in e){const{status:n}=e;if(n===401||n===403)return n}}function Ne(){const[e,n]=t.useState(()=>navigator.onLine);return t.useEffect(()=>{const s=()=>n(navigator.onLine);return window.addEventListener("online",s),window.addEventListener("offline",s),s(),()=>{window.removeEventListener("online",s),window.removeEventListener("offline",s)}},[]),e}function Q(e,n,s=0,o=!0){const[f,i]=t.useState({loading:n&&o}),l=t.useRef(!1),c=t.useRef(null),y=t.useCallback(()=>{if(!l.current||!n)return Promise.resolve(!1);if(c.current)return c.current.result;const u=new AbortController,{signal:j}=u;i(b=>({...b,loading:!0}));const h=Promise.resolve().then(()=>e(j)).then(b=>j.aborted?!1:(i({value:b,lastSuccessAt:Date.now(),loading:!1}),!0),b=>(j.aborted||i(D=>W(b)===401?{error:b,loading:!1}:{...D,error:b,loading:!1}),!1)).finally(()=>{c.current?.controller===u&&(c.current=null)});return c.current={controller:u,result:h},h},[n,e]),p=t.useCallback(()=>{c.current&&(c.current.controller.abort(),c.current=null,l.current&&i(u=>u.loading?{...u,loading:!1}:u))},[]),w=t.useCallback(u=>{l.current&&(p(),i({value:u,lastSuccessAt:Date.now(),loading:!1}))},[p]),m=t.useCallback(u=>{l.current&&i(j=>({...j,value:u(j.value)}))},[]);return t.useEffect(()=>{l.current=!0,n&&o&&y(),n||i(j=>({...j,loading:!1}));const u=n&&s>0?setInterval(()=>{document.hidden||y()},s):void 0;return()=>{l.current=!1,p(),clearInterval(u)}},[y,n,o,s,p]),{...f,refresh:y,accept:w,patch:m,cancel:p}}function X({title:e,error:n,online:s,lastSuccessAt:o,actions:f,scope:i="row",detail:l}){const c=W(n);return c===401||c===403?r.jsx(G,{kind:"permission",scope:i,status:c,title:c===401?k("err.sessionExpired"):x("当前管理会话没有这项权限","This management session lacks permission"),detail:c===401?x("请重新登录控制台。","Sign in to the console again."):x("请切换到有权限的管理会话。","Switch to a management session with permission."),actions:c===403?f:void 0}):s?r.jsx(G,{kind:"error",scope:i,title:e,detail:l??ge(n),actions:f}):r.jsx(G,{kind:"offline",scope:i,lastSuccessAt:o,title:x("当前离线","Offline"),detail:o!==void 0?x("显示本次会话最后读到的数据，联网后会重新核验。","Showing the last data read in this session. It will be checked when you reconnect."):x("尚无可用缓存，联网后会重新读取。","No cached data is available. It will be read when you reconnect.")})}function ee(e){return typeof e=="number"&&Number.isFinite(e)&&e>=0?e:void 0}function Se(e){const n=ee(e?.accounts?.total),s=ee(e?.accounts?.enabled),o=ee(e?.models?.total),f=ee(e?.models?.disabled),i=o===void 0||f===void 0?void 0:Math.max(0,o-f);return{accounts:n,enabled:s,totalModels:o,models:i}}function le(e){if(e?.closed===!0)return"closed";const n=ee(e?.accounts?.enabled);return n===void 0?"unknown":n>0?"connected":"pending"}function Be(e,n,s,o,f){const i=o.toLowerCase().trim(),l={all:e.length,connected:0,pending:0,unknown:0};let c=0,y=0;const p=e.map(m=>{const u=n?.[m.id],j=le(u),{accounts:h,models:b}=Se(u);return h!==void 0&&(y++,c+=h),l[j==="closed"?"pending":j]++,{provider:m,state:j,accounts:h,models:b}}).filter(({provider:m,state:u})=>(s==="all"||u===s||s==="pending"&&u==="closed")&&[m.name,m.org,f(m,"name"),f(m,"org")].join(" ").toLowerCase().includes(i)).sort((m,u)=>+(u.state==="connected")-+(m.state==="connected")),w=n!==void 0;return{rows:p,counts:{...l,connected:w?l.connected:"—",pending:w?l.pending:"—"},accountTotal:y?c:void 0,partialAccounts:y<e.length}}function ue(e){return e==="unknown"?x("状态未知","Status unknown"):k(e==="closed"?"cb.closed":e==="connected"?"cb.connected":"cb.pending")}function me(e){if(typeof e?.autoCheckin?.enabled!="boolean")throw new Error("INVALID_CHECKIN_RESPONSE");return e.autoCheckin}function Ue({rpc:e,online:n}){const s=t.useCallback(async F=>me(await e("usage.autoCheckin",{},void 0,F)),[e]),o=Q(s,n),f=t.useId(),[i,l]=t.useState(!1),[c,y]=t.useState(),p=t.useRef(null);t.useEffect(()=>()=>{p.current?.abort()},[]);const w=async F=>{if(!n||!o.value||o.loading||o.error||c||p.current||F===o.value.enabled)return;const R=new AbortController;p.current=R,l(!0);try{const I=me(await e("usage.autoCheckin",{enabled:F},void 0,R.signal));R.signal.aborted||o.accept(I)}catch(I){R.signal.aborted||y(I)}finally{R.signal.aborted||(p.current=null,l(!1))}},m=async()=>{await o.refresh()&&y(void 0)},u=o.refresh;t.useEffect(()=>{if(!o.value?.running||i||c||!n)return;const F=setInterval(()=>{document.hidden||u()},5e3);return()=>clearInterval(F)},[u,o.value?.running,i,c,n]);const j=c??o.error,h=W(j),b=j!=null&&n,D=i?x("正在保存","Saving"):o.loading?k("cb.reading"):o.value?.running?k("cb.checkinRunning"):o.value?.ranToday?k("cb.checkinDone"):o.value?o.value.enabled?k("chan.enabled"):k("chan.disabled"):ue("unknown"),A=h===401?k("err.sessionExpired"):h===403?x("当前会话无签到权限","This session lacks check-in permission"):c?x("签到设置保存未确认","Check-in change unconfirmed"):x("签到设置读取失败","Check-in setting read failed");return r.jsx("div",{className:"s2-checkin",children:r.jsxs("div",{className:"s2-checkin-control",children:[r.jsxs("div",{children:[r.jsx("strong",{children:k("cb.autoCheckin")}),r.jsx("div",{id:f,className:"s2-connection-muted",role:b?"alert":"status",children:b?A:D})]}),r.jsxs("div",{className:"s2-checkin-actions",children:[b&&h!==401&&r.jsx(V,{variant:"outline",busy:o.loading,"aria-label":x("重新读取签到设置","Read the check-in setting again"),onClick:m,children:k("action.retry")}),o.value&&h!==401&&r.jsx(we,{checked:o.value.enabled,onCheckedChange:w,"aria-label":k("cb.autoCheckin"),"aria-describedby":f,"aria-disabled":!n||o.loading||!!j||void 0,busy:i})]})]})})}function je(e){if(!e?.statuses||typeof e.statuses!="object"||Array.isArray(e.statuses))throw new Error("INVALID_CHANNEL_RESPONSE");return e.statuses}const Ae=["account.list","model.list"],re=new Set([...Ae,"credits.status","credits.balances"]);function qe({provider:e,status:n,online:s,rpc:o,onChanged:f,onRead:i}){const[l,c]=t.useState(),[y]=t.useState(()=>new AbortController),p=y.signal,[w,m]=t.useState({}),[u,j]=t.useState(),h=t.useRef(void 0),b=t.useRef(new WeakSet),D=t.useRef(new Map),A=t.useRef(new Map),F=t.useRef(null);t.useLayoutEffect(()=>()=>y.abort(),[y]);const R=t.useCallback((d,C,H)=>{const q=F.current;if(q&&re.has(d)){if(d===q.method)return Promise.resolve(q.value);if(A.current.has(d))return Promise.resolve(A.current.get(d));const M=D.current.get(d);if(M)return M;const Z=new DOMException("No previous read to replay","AbortError");return b.current.add(Z),Promise.reject(Z)}const N=o(d,C,H,p);re.has(d)&&N.then(M=>{p.aborted||A.current.set(d,M)},()=>{});const E=d!=="account.list"&&d!=="model.list"?N:N.then(M=>(p.aborted||m(Z=>({...Z,[d]:{}})),M),M=>{throw p.aborted||(m(Z=>({...Z,[d]:{error:M}})),M&&typeof M=="object"&&b.current.add(M)),M});return re.has(d)&&D.current.set(d,E),E},[o,p]),I=t.useCallback((d,C)=>{!p.aborted&&!(C&&typeof C=="object"&&b.current.has(C))&&c(C)},[p]),S=t.useMemo(()=>Object.assign(d=>d==="chan.noAccount"&&w["account.list"]?.error!=null?x("可在上方重试账号读取。","Retry the account read above."):k(d),{get locale(){return te()},format:k.format}),[w]);async function L(d){if(!(!s||h.current)){h.current=d,j(d);try{const C=await R(d,{provider:e.id});if(p.aborted)return;F.current={method:d,value:C};try{window.dispatchEvent(new CustomEvent("ofm:channels"))}finally{F.current=null}}catch{}finally{h.current=void 0,p.aborted||j(void 0)}}}const J=t.useCallback(async d=>{const C=je(await o("provider.status",{providers:[e.id]},void 0,d));if(d.throwIfAborted(),i(C[e.id]),le(C[e.id])==="unknown")throw new Error("CHANNEL_STATUS_UNKNOWN");return!0},[i,e.id,o]),O=Q(J,s,0,!1),K=t.useCallback(()=>{p.aborted||(c(void 0),f())},[p,f]),T=le(n),{accounts:z,enabled:_,totalModels:P,models:U}=Se(n),B=O.error==null?"":W(O.error)===403?x("没有读取权限","Read permission denied"):x("无法读取状态","Could not read status");return r.jsxs("div",{className:"s2-provider-detail","data-testid":"provider-detail",children:[r.jsx("p",{className:"s2-connection-muted",children:$(e,"org")}),r.jsxs("div",{className:"s2-provider-status","data-channel-read":"provider.status",children:[r.jsxs("div",{children:[r.jsx(ie,{tone:T==="connected"?"success":T==="unknown"?"warning":"neutral",children:ue(T)}),r.jsx("p",{className:"s2-detail-read-message s2-connection-muted",role:"status",children:O.loading?k("cb.reading"):B})]}),r.jsx(V,{variant:"outline",className:"s2-channel-read-button",busy:O.loading,disabled:!s,onClick:O.refresh,children:B||T==="unknown"?k("action.retry"):x("核验状态","Check status")})]}),r.jsxs("dl",{className:"s2-provider-counts","aria-label":x("可用数量 / 总数","Available / total"),children:[r.jsxs("div",{children:[r.jsx("dt",{children:k("cb.accounts")}),r.jsxs("dd",{children:[_??"—"," / ",z??"—"]})]}),r.jsxs("div",{children:[r.jsx("dt",{children:k("cb.models")}),r.jsxs("dd",{children:[U??"—"," / ",P??"—"]})]})]}),r.jsx("div",{className:"s2-detail-read-slots",children:Ae.map(d=>{const C=w[d],H=d==="account.list",q=u===d,N=W(C?.error),E=H?x("账号列表","Accounts"):x("模型列表","Models"),M=q?k("cb.reading"):N?x("无读取权限","Read denied"):C?.error!=null?x("读取失败","Read failed"):C?x("已读取","Read complete"):x("待展开","Not read");return r.jsxs("div",{className:"s2-detail-read-slot","data-channel-read":d,children:[r.jsxs("div",{children:[r.jsx("strong",{children:E}),r.jsx("p",{className:"s2-detail-read-message s2-connection-muted",role:"status",title:M,children:M})]}),r.jsx(V,{variant:"outline",className:"s2-channel-read-button","aria-label":H?x("重新读取账号列表","Read accounts again"):x("重新读取模型列表","Read models again"),busy:q,disabled:!s||!C,"aria-disabled":!!u||void 0,onClick:()=>L(d),children:C?.error!=null?k("action.retry"):x("重读","Read again")})]},d)})}),l!=null&&r.jsx(X,{online:s,error:l,title:x("此渠道的请求未完成","The request for this channel did not complete")}),r.jsx("fieldset",{disabled:!s||W(l)===401,className:"s2-provider-actions",children:r.jsx(de.ChannelCard,{channel:e,status:n,rpc:R,t:S,onChanged:K,onError:I})}),r.jsx("p",{className:"s2-connection-muted",children:k("cb.credentialNote")})]})}function Ve({rpc:e,summary:n,online:s}){const[o,f]=t.useState(""),[i,l]=t.useState("all"),[c,y]=t.useState(null),[p,w]=t.useState(!1),m=t.useRef(null),u=t.useCallback(()=>m.current,[]),j=t.useCallback(async d=>je(await e("provider.status",{providers:oe.map(C=>C.id)},void 0,d)),[e]),h=Q(j,s,45e3),{refresh:b,patch:D}=h,A=n.reload,F=t.useCallback(()=>{b(),window.dispatchEvent(new CustomEvent("ofm:channels")),A?.()},[b,A]),R=oe.find(d=>d.id===c),I=t.useCallback(d=>{c&&D(C=>{const H={...C};return d?H[c]=d:delete H[c],H})},[c,D]),{rows:S,counts:L,accountTotal:J,partialAccounts:O}=Be(oe,h.value,i,o,$),K=h.loading&&!h.value,T=W(h.error),z=T===void 0,_=p||K&&h.error==null,P=async()=>{w(!0);try{await b()}finally{w(!1)}},U=_?k("cb.reading"):T===403?x("当前管理会话没有读取权限。","This management session lacks read permission."):h.error!=null?ge(h.error):x("渠道状态已读取。","Channel status read."),B=r.jsxs(r.Fragment,{children:[r.jsxs("div",{className:"s2-channel-toolbar",children:[r.jsxs("div",{className:"s2-channel-search",children:[r.jsx(ze,{size:16,"aria-hidden":"true"}),r.jsx(ve,{ref:m,type:"search","aria-label":k("cb.searchChannels"),placeholder:k("cb.searchPlaceholder"),value:o,onChange:d=>f(d.target.value)})]}),r.jsx(Re,{label:k("cb.statusFilter"),value:i,onChange:l,options:[{id:"all",label:k("mdl.allChannels")+" "+L.all},{id:"connected",label:k("cb.connected")+" "+L.connected,disabled:K},{id:"pending",label:k("cb.pending")+" "+L.pending,disabled:K}]}),r.jsx("span",{className:o.trim()||i!=="all"?"s2-channel-result s2-connection-muted":"ui-sr-only","aria-live":"polite",children:k.format("cb.resultCount",{n:S.length})})]}),S.length?r.jsx("div",{className:"s2-channel-rows","aria-label":x("账号渠道","Account channels"),children:S.map(({provider:d,state:C,accounts:H,models:q})=>r.jsx(Le,{itemId:d.id,className:"s2-channel-row",title:$(d,"name"),summary:$(d,"org"),selected:c===d.id,onSelect:y,meta:r.jsxs(r.Fragment,{children:[r.jsxs("span",{children:[k("cb.accounts")," ",r.jsx("strong",{children:H??"—"})]}),r.jsxs("span",{children:[k("cb.models")," ",r.jsx("strong",{children:q??"—"})]})]}),status:r.jsxs(r.Fragment,{children:[r.jsx(ie,{tone:C==="connected"?"success":C==="unknown"?"warning":"neutral",children:K&&C==="unknown"?"—":ue(C)}),r.jsxs("span",{className:"s2-channel-row-action",children:[k(C==="connected"||C==="closed"?"cb.manage":"cb.connect"),r.jsx(_e,{size:14,"aria-hidden":"true"})]})]})},d.id))}):r.jsx(G,{kind:"empty",scope:"row",className:"s2-channel-empty",title:k("cb.noMatch"),detail:k("cb.noMatchHint"),actions:r.jsx(V,{variant:"outline",onClick:()=>{f(""),l("all"),m.current?.focus()},children:k("cb.resetFilters")})})]});return r.jsxs(r.Fragment,{children:[T!==401&&r.jsxs("div",{className:"s2-channel-overview",children:[!s&&r.jsx(X,{scope:"row",title:x("无法读取渠道状态","Could not read channel status"),error:h.error,online:s,lastSuccessAt:h.lastSuccessAt}),s&&r.jsxs("div",{className:"s2-directory-read-slot","data-channel-read":"directory","data-problem":h.error!=null||void 0,children:[r.jsxs("div",{children:[r.jsx("strong",{children:h.error!=null?x("无法读取渠道状态","Could not read channel status"):x("渠道状态","Channel status")}),r.jsx("p",{className:"s2-directory-read-message s2-connection-muted",role:"status",title:U,children:U})]}),r.jsx(V,{variant:"outline",className:"s2-channel-read-button",busy:_,onClick:P,children:h.error!=null?k("action.retry"):x("刷新","Refresh")})]}),r.jsxs("div",{className:"s2-channel-band",children:[r.jsxs("dl",{className:"s2-channel-totals",children:[r.jsxs("div",{children:[r.jsx("dt",{children:k("cb.connectedChannels")}),r.jsxs("dd",{children:[z?L.connected:"—",r.jsxs("small",{children:[" / ",L.all]})]}),z&&h.value&&L.unknown>0&&r.jsxs("span",{className:"s2-connection-muted",children:[L.unknown," ",x("条状态未知","with unknown status")]})]}),r.jsxs("div",{children:[r.jsx("dt",{children:O?x("已知本机账号","Known local accounts"):k("cb.localAccounts")}),r.jsx("dd",{children:z?J??"—":"—"})]})]}),r.jsx(Ue,{rpc:e,online:s})]})]}),z&&r.jsx(Ie,{list:B,onClose:()=>y(null),fallbackFocus:u,className:"s2-channel-layout",detail:R?{id:R.id,title:$(R,"name"),content:r.jsx(qe,{provider:R,status:h.value?.[R.id],rpc:e,online:s,onChanged:F,onRead:I},R.id)}:null})]})}const{EacAuth:He,useEacLogin:We,DICT:Ke,poolReading:Je,capacityText:Ge,CHANNEL_PROVIDERS:Qe,LedgerPage:Xe,LogsPage:Ze}=de,a=t.createElement,g=ye(e=>Ke[te()][e]),v=x,$e=new Set(["loomy"]);function Ye(e){async function n(s,o,f,i,l=18e4){const c=i?AbortSignal.any([i,e]):e;c.throwIfAborted();const y=await ae("/channels/rpc",f,c,{timeoutMs:l});if(y?.ok!==!1)return y;const p=pe(200,y,f.payload).message;return{...y,error:typeof y.error=="string"?p:{...y.error,message:p}}}return{ctx:{connection:{rpc:{call:n}}},async rpc(s,o={},f,i){const l=await n("/api","channel-pack",{method:s,payload:o},i,f);if(!l?.ok)throw pe(200,l,o);return l.value}}}function Ee(e){window.dispatchEvent(new CustomEvent("ofm:channels")),e.reload?.()}function en({provider:e,rpc:n,online:s,summary:o,revision:f,signal:i,onSaving:l}){const[c,y]=t.useState(""),[p,w]=t.useState(""),[m,u]=t.useState(!1),[j,h]=t.useState(""),[b,D]=t.useState(),A=t.useRef(!1),F=t.useCallback(async N=>{const E=(await n("provider.status",{providers:[e]},void 0,N))?.statuses?.[e];if(typeof E?.closed!="boolean")throw new Error("CHANNEL_STATUS_UNKNOWN");return E},[e,n]),R=t.useCallback(async N=>{const E=(await n("account.list",{provider:e},void 0,N))?.accounts;if(!Array.isArray(E))throw new Error("INVALID_ACCOUNT_RESPONSE");return E},[e,n]),I=t.useCallback(async N=>{const E=await n("credits.permanentLock",{provider:e},void 0,N);if(typeof E?.locked!="boolean")throw new Error("INVALID_CREDIT_LOCK_RESPONSE");return E},[e,n]),S=Q(F,s),L=Q(R,s),J=$e.has(e),O=Q(I,s&&J),{refresh:K}=S,{refresh:T}=L,{refresh:z}=O;t.useEffect(()=>{f&&Promise.all([K(),T(),z()])},[f,K,T,z]);async function _(N,E){if(!(!s||A.current)){A.current=!0,u(!0),l(!0),D(void 0),h("");try{if(await N(),i.aborted)return;Ee(o),h(g("ct.saved")),await E()}catch(M){i.aborted||D(M)}finally{A.current=!1,i.aborted||(u(!1),l(!1))}}}const P=W(S.error)===void 0?S.value:void 0,U=W(O.error)===void 0?O.value:void 0,B=W(L.error)===void 0?L.value??[]:[],d=Math.max(S.lastSuccessAt??0,L.lastSuccessAt??0,O.lastSuccessAt??0)||void 0,C=B.find(N=>N.id===c),H=!s||m||!!L.error||!C,q=(N,E)=>N.error?a(X,{online:s,error:N.error,title:E,actions:a(V,{variant:"outline",busy:N.loading,disabled:!s,onClick:N.refresh},g("action.retry"))}):N.loading&&N.value===void 0?a(G,{kind:"loading",scope:"row",title:g("cb.reading")}):null;return a(t.Fragment,null,!s&&a(X,{online:s,lastSuccessAt:d}),a("div",{className:"s2-channel-tool-row"},a("div",null,a("strong",null,v("供应商状态","Provider status")),a("div",{className:"s2-connection-muted"},P?P.closed?g("cb.closed"):g("chan.enabled"):v("状态未知","Status unknown"))),a(V,{variant:"outline",disabled:!s||!!S.error||!S.value,busy:m,onClick:()=>_(()=>n("provider.setEnabled",{provider:e,enabled:S.value.closed}),K)},P?.closed?g("ct.enableProvider"):g("ct.disableProvider"))),q(S,v("无法读取供应商状态","Could not read provider status")),J&&a(t.Fragment,null,a("div",{className:"s2-channel-tool-row"},a("div",null,a("strong",null,g("ct.lockCredits")),U&&a("div",{className:"s2-connection-muted"},U.windowDays?g.format("ct.lockWindowed",{days:U.windowDays}):g("ct.lockPlain"))),U&&a(we,{checked:U.locked,"aria-label":g("ct.lockCredits"),disabled:!s||!!O.error,busy:m,onCheckedChange:N=>_(()=>n("credits.permanentLock",{provider:e,locked:N}),z)})),q(O,v("无法读取积分锁定设置","Could not read the credit lock"))),a("div",{className:"s2-channel-tool-fields"},a(ce,{label:g("ct.account")},N=>a(Ce,{...N,value:C?c:"",disabled:m||!B.length,onChange:E=>{y(E.target.value),w(B.find(M=>M.id===E.target.value)?.nickname??"")}},a("option",{value:""},g("ct.pickAccount")),B.map(E=>a("option",{value:E.id,key:E.id},E.nickname??E.id)))),a(ce,{label:g("ct.nickname")},N=>a(ve,{...N,value:p,disabled:H,onChange:E=>w(E.target.value)}))),q(L,v("无法读取此供应商的账号","Could not read accounts for this provider")),a("div",{className:"s2-connection-actions"},a(V,{variant:"outline",disabled:H,onClick:()=>_(()=>n("account.update",{accountId:c,patch:{nickname:p}}),T)},g("ct.saveNickname")),a(V,{variant:"outline",disabled:H,onClick:()=>_(()=>n("account.reorder",{provider:e,orderedIds:[c,...B.filter(N=>N.id!==c).map(N=>N.id)]}),T)},g("ct.preferAccount")),a(V,{variant:"outline",disabled:H,onClick:()=>_(()=>n("account.reset",{accountId:c}),T)},g("ct.resetThrottle"))),b&&a(X,{title:g("ct.rpcError"),error:b,online:s}),a("div",{role:"status",className:"s2-connection-muted"},j))}const nn=8*1024*1024;async function an(e){if(e.size>nn)return{error:"size"};try{const n=JSON.parse(await e.text());return n&&typeof n=="object"&&!Array.isArray(n)?{payload:n}:{error:"format"}}catch{return{error:"format"}}}function tn({rpc:e,online:n,signal:s,onImported:o}){const f=t.useRef(null),i=t.useRef(null),l=t.useRef(null),c=t.useRef(!1),[y,p]=t.useState(!1),[w,m]=t.useState(""),[u,j]=t.useState(),[h,b]=t.useState(""),D=t.useRef(!1);function A(){l.current=null,p(!1)}async function F(I){const S=I.target.files?.[0];if(I.target.value="",!(!S||!n||c.current)){c.current=!0,m("read"),j(void 0),b(""),D.current=!1;try{const L=await an(S);if(s.aborted)return;L.error?(D.current=!0,j(L.error)):(l.current=L.payload,p(!0))}finally{c.current=!1,s.aborted||m("")}}}async function R(I){if(!(!n||c.current)){c.current=!0,m(I),b(""),j(void 0),D.current=!1;try{if(I==="import"){const S=l.current;if(A(),!S||(await e("backup.import",{payload:S}),s.aborted))return;o(),b(v("备份已合并。","Backup merged."))}else{const S=await e("backup.export");if(s.aborted)return;const L=new Blob([JSON.stringify(S.payload,null,2)],{type:"application/json"}),J=URL.createObjectURL(L),O=document.createElement("a");O.href=J,O.download="ofm-channels-"+new Date().toISOString().slice(0,10)+".json",O.click(),setTimeout(()=>URL.revokeObjectURL(J),6e4),b(v("已发起备份下载。","Backup download started."))}}catch(S){s.aborted||j(S)}finally{c.current=!1,s.aborted||m("")}}}return a(xe,{label:v("账号备份","Account backup"),description:g("ct.backupNote")},a("div",{className:"s2-connection-actions"},a(V,{variant:"outline",busy:w==="export",disabled:!n||w!==""&&w!=="export",onClick:()=>R("export")},g("ct.exportBackup")),a(V,{ref:i,variant:"outline",busy:w==="read"||w==="import",disabled:!n||w==="export",onClick:()=>f.current?.click()},g("ct.importBackup")),a("input",{ref:f,type:"file",hidden:!0,accept:".json,application/json",onChange:F})),u&&a(X,{online:n,error:u,title:v("无法处理备份","Could not process the backup"),detail:u==="size"?v("备份文件不能超过 8 MiB。","The backup cannot exceed 8 MiB."):D.current?v("请选择内容有效的 JSON 备份文件。","Choose a backup file containing a valid JSON object."):v("请确认文件使用支持的备份格式，或检查本机服务后重试。","Check the backup format or local service, then try again.")}),a("div",{role:"status",className:"s2-connection-muted"},h),a(Me,{open:y,onClose:A,title:v("合并账号备份？","Merge account backup?"),restoreFocus:()=>i.current,className:"s2-backup-dialog",footer:a("div",{className:"s2-backup-actions"},a(V,{variant:"outline",onClick:A},v("取消","Cancel")),a(V,{disabled:!n,onClick:()=>R("import")},v("合并备份","Merge backup")))},a("p",{className:"s2-backup-copy"},v("账号、模型开关和积分锁定设置会按备份规则合并到当前工作区。请确认文件来自你信任的位置。","Accounts, model switches and credit-lock settings will merge into this workspace under the existing backup rules. Confirm that you trust the file."))))}function sn({summary:e,rpc:n,online:s,signal:o}){const[f,i]=t.useState("lobsterai"),[l,c]=t.useState(0),[y,p]=t.useState(!1);return a("section",{className:"s2-channel-tools","aria-label":g("ct.toolsHeading")},a(xe,{label:g("ct.toolsHeading")},a(ce,{label:g("ct.provider")},w=>a(Ce,{...w,value:f,disabled:y,onChange:m=>i(m.target.value)},Qe.map(m=>a("option",{value:m.id,key:m.id},$(m,"name"))))),a(en,{key:f,provider:f,rpc:n,online:s,summary:e,revision:l,signal:o,onSaving:p})),a(tn,{rpc:n,online:s,signal:o,onImported:()=>{Ee(e),c(w=>w+1)}}))}function on({page:e,summary:n,online:s}){const[o]=t.useState(()=>new AbortController),{signal:f}=o;t.useEffect(()=>()=>o.abort(),[o]);const{ctx:i,rpc:l}=t.useMemo(()=>Ye(f),[f]);return e==="accounts"?a(Ve,{rpc:l,summary:n,online:s}):e==="tools"?a(sn,{rpc:l,summary:n,online:s,signal:f}):a(e==="ledger"?Xe:Ze,{t:g,ctx:i,summary:n})}function rn({summary:e}){const[n,s]=t.useState("accounts"),o=Ne(),f=["accounts","ledger","logs","tools"].map((i,l)=>({id:i,label:g(["ct.tabAccounts","ct.tabLedger","ct.tabLogs","ct.tabTools"][l])}));return a("section",{className:"s2-channel-console"},a(ke,{title:v("账号渠道","Account channels"),description:g("ct.sub")}),a(Oe,{label:g("ct.tabsAria"),options:f,value:n,onChange:s,children:i=>a(on,{page:i,summary:e,online:o})}))}const se="eac.done",be=Object.assign(e=>e===se?se:e==="eac.startFailed"?v("无法完成授权操作。请核验当前状态后再试。","Could not complete the authorization action. Check the current status before trying again."):e==="eac.pollFailed"?v("暂时无法领取授权，正在自动重试。","Could not collect authorization. Retrying automatically."):g(e),{get locale(){return te()},format:g.format});function cn(e){if(typeof e?.available!="boolean"||typeof e.authorized!="boolean"||e.unverified!==void 0&&typeof e.unverified!="boolean")throw new Error("INVALID_EAC_STATUS");if([null,"direct","worker"].includes(e.mode))return e;if(!Object.hasOwn(e,"mode")&&!e.authorized&&e.local===!1&&e.login===""&&!e.unverified)return{...e,mode:e.available?"worker":null};throw new Error("INVALID_EAC_STATUS")}async function ln(e){const n=await ae("/eac/pool",void 0,e,{timeoutMs:25e3});if(!dn(n))throw new Error("INVALID_EAC_POOL");return n}function dn(e){return e?.ok===!0&&Number.isFinite(e.inflight)&&e.inflight>=0}function un(e){const n=l=>typeof l=="number"&&Number.isFinite(l)&&l>=0?l:null,s=n(e.inflight),o=n(e.active24h),f=n(e.pool),i=f>0&&o!==null?o/f*100:null;return{inflight:s,active:o,capacity:f,percent:i!==null&&Number.isFinite(i)?Math.round(i):null}}function fn({online:e}){const n=Q(ln,e,3e4),s=W(n.error)===void 0,o=n.value&&s?un(n.value):void 0,f=o&&Je(n.value).level,i=g("eac.poolUnknown"),l=new Intl.NumberFormat(fe()),c=p=>p===null?i:l.format(p),y=a(V,{variant:"outline",busy:n.loading,disabled:!e,onClick:n.refresh},g("action.retry"));return a("section",{className:"s2-eac-group s2-eac-pool","aria-labelledby":"s2-eac-pool-title"},a("h2",{id:"s2-eac-pool-title"},v("协付资源池","Co-paid resource pool")),n.loading&&!o&&!n.error&&a(G,{kind:"loading",scope:"row",title:g("eac.poolLoading")}),!e&&s&&a(De,{tone:"warning",role:"status","data-state":"offline"},o?v("当前离线，显示缓存读数。联网后会重新读取。","Offline. Showing cached readings until you reconnect."):v("当前离线，尚无资源池缓存。","Offline. No cached pool readings are available.")),n.error&&(e||!s)&&(n.error.status===404?a(G,{kind:"empty",scope:"row",title:g("eac.poolUnavailable"),actions:y}):a(X,{online:e,error:n.error,title:v("资源池读取失败","Could not read the resource pool"),detail:o?v("保留控制台最后读到的资源池数据。","Keeping the last pool data read by the console."):void 0,actions:y})),o&&a(t.Fragment,null,a("dl",{className:"s2-eac-readings"},[[v("当前并发请求","Concurrent requests"),o.inflight],[v("24 小时活跃","Active in 24 hours"),o.active],[v("资源池容量","Pool capacity"),o.capacity]].map(([p,w])=>a("div",{key:p},a("dt",null,p),a("dd",null,c(w))))),o.percent!==null&&a("div",{className:"s2-eac-capacity"},a("div",null,a("span",null,v("活跃量 / 容量","Active / capacity")),a("strong",null,c(o.percent)+"%")),a("div",{className:"s2-eac-meter","aria-hidden":"true"},a("span",{style:{transform:"scaleX("+Math.min(o.percent,100)/100+")"}})),o.percent>100&&a("div",{className:"s2-eac-over"},v("活跃量已超过容量。","Active users exceed capacity."))),(f==="over"||f==="busy")&&a("div",{className:"s2-eac-over"},f==="over"?v("资源池当前负载偏高。","The pool is under high load."):v("资源池当前繁忙。","The pool is currently busy.")),o.capacity!==null&&a("p",{className:"s2-connection-muted"},Ge(n.value,g)),a("p",{className:"s2-connection-muted"},v("控制台最后读取","Last read by the console")," ",a("time",{dateTime:new Date(n.lastSuccessAt).toISOString()},new Date(n.lastSuccessAt).toLocaleString(fe(),{dateStyle:"medium",timeStyle:"short"})))))}function pn(e,n){let s,o;try{s=e(),o=JSON.parse(s.getItem(he))}catch{return!0}if(o===null)return!0;if(o.link!==n)return!1;try{return s.removeItem(he),!0}catch{return!1}}function hn({summary:e,online:n,auth:s,history:o,onAuth:f,onPollForbidden:i,onLogout:l,onFinished:c,onStart:y,onNotice:p,loginTrigger:w}){const m=W(s.error)!==void 0,u=We({t:be,summary:e,onAuth:f,request:ae,canPoll:n&&!m,onPollForbidden:i}),[j,h]=t.useState(!1),b=t.useRef(null),D=t.useRef(null);D.current=u.pending,t.useLayoutEffect(()=>()=>b.current?.request?.abort(),[]);const{value:A,refresh:F}=s,R=A?.unverified===!0,I=u.pending!==null,S=n&&!s.error&&!R&&A?.available===!0&&A.mode==="worker",L=!m&&I,[J,O]=t.useState(!1),K=B=>(w.current=B.currentTarget,h(!1),O(!1),y(),u.login()),T=()=>(b.current?.request?.abort(),b.current=null,h(!1),O(!0),y(),l(),u.logout());async function z(B){if(!n||!u.pending||u.busy||b.current?.request)return;const{link:d}=u.pending,C=new AbortController,H=ne(),q={link:d,request:C,trigger:B.currentTarget};b.current=q,h(!1);const N=()=>!C.signal.aborted&&H===ne()&&b.current===q&&D.current?.link===d;try{const E=await ae("/eac/login/cancel?link="+encodeURIComponent(d),{},C.signal);if(!N())return;const M=E?.status==="ok";if(!M&&E?.ok!==!0)throw new Error("EAC_CANCEL_UNCONFIRMED");pn(()=>window.sessionStorage,d)&&(b.current=null,c(M?"completed":"cancelled",q,!0))}catch{N()&&h(!0)}finally{b.current===q&&(q.request=null)}}t.useLayoutEffect(()=>{const B=b.current;if(!B||u.pending?.link===B.link||(B.request?.abort(),b.current=null,h(!1),I))return;const d=u.notice===se?"completed":u.notice===""?"cancelled":null;c(d,B,!1)},[u.pending,u.notice,I,c]);let _=u.notice;_===se&&(_=!J&&S&&A.authorized?v("协付授权成功。","Co-paid access authorized."):""),j&&I&&(_=g("eac.cancelFailed")),m&&(_=""),t.useLayoutEffect(()=>{p(_)},[p,_]);const P=a(V,{variant:"outline",busy:s.loading,disabled:!n||u.busy,onClick:F},g("eac.recheck")),U=a(V,{variant:"outline",busy:s.loading,disabled:!n,onClick:F},g("action.retry"));return a(t.Fragment,null,s.loading&&!A&&!s.error&&a(G,{kind:"loading",scope:"row",title:v("正在核验协付授权","Checking authorization")}),(!n||s.error)&&a(X,{online:n,error:s.error,title:v("无法查询协付授权","Could not query authorization"),actions:m?P:U,lastSuccessAt:o?.at}),!n&&!m&&o&&a("div",{className:"s2-connection-muted"},v("上次核验（历史）","Last verified status (historical)")," · ",o.available===!1?v("未开通","Unavailable"):g(o.authorized?"eac.pillOk":"eac.pillLocked")),n&&!s.error&&A?.available===!1&&a(G,{kind:"empty",scope:"row",title:g("eac.noLane"),actions:P}),n&&!s.error&&A?.available&&A.mode==="direct"&&a("div",{className:"s2-connection-actions"},a(ie,{tone:"success"},g("eac.pillOk")),a("span",null,v("协付渠道已由本机配置接通。","Co-paid access is configured on this device.")),P),n&&!s.error&&R&&a(G,{kind:"error",scope:"row",title:v("协付授权尚未核实","Authorization could not be verified"),detail:A.local===!0?v("本机保存了授权，但协付服务暂时无法确认。","Authorization is saved locally, but the service could not confirm it."):v("协付服务暂时无法核验授权。","The service could not verify authorization."),actions:a("div",{className:"s2-connection-actions"},P,A.local===!0&&!I?a(V,{variant:"outline",busy:u.busy,onClick:T},g("eac.logout")):null)}),(S||L)&&a("div",{className:"s2-eac-auth-controls","data-unconfirmed":!S||void 0},a(He,{t:be,auth:S?A:{available:!0,authorized:!1},eacLogin:{...u,login:K,cancel:z,logout:T,notice:"",refresh:F,busy:u.busy||!n}}),S&&!A.authorized&&a("div",{className:"s2-connection-actions"},P)))}function mn({summary:e}){const n=Ne(),s=t.useRef(null),[o,f]=t.useState(null),i=t.useCallback(async z=>{const _=ne();try{const P=cn(await ae("/eac/status",void 0,z,{timeoutMs:22e3}));return z.throwIfAborted(),_===ne()&&!P.unverified&&(s.current={at:Date.now(),epoch:_,available:P.available,authorized:P.authorized},f(null)),P}catch(P){throw!z.aborted&&W(P)!==void 0&&(s.current=null),P}},[]),l=Q(i,n),{value:c,refresh:y,cancel:p}=l,w=W(l.error)===401?l.error:o??l.error,m=W(w)===void 0&&s.current?.epoch===ne()?s.current:null,[u,j]=t.useState(0),[h,b]=t.useState(null),[D,A]=t.useState(""),F=t.useRef(null),R=t.useRef(null),I=t.useRef(null),S=t.useCallback(()=>{p(),y()},[p,y]),L=t.useCallback(z=>{p(),s.current=null,f(z),b(null)},[p]),J=t.useCallback(()=>b(null),[]),O=t.useCallback(()=>{s.current=null,p()},[p]),K=t.useCallback((z,_,P)=>{I.current={trigger:_.trigger,outcome:z,lastStatus:c},b({outcome:z}),P&&(A(""),j(U=>U+1),z==="completed"&&(S(),e.reload?.()))},[S,e.reload,c]);t.useLayoutEffect(()=>{const z=I.current;if(!z||z.outcome==="completed"&&n&&!w&&c===z.lastStatus&&!c?.authorized||(I.current=null,document.activeElement!==document.body&&document.activeElement!==z.trigger))return;const _=F.current,P=_.querySelector(".s2-eac-auth-controls button.ofm_btn.primary"),U=[R.current,P,..._.querySelectorAll("button"),_.querySelector("h2")].find(Pe);U&&(U.focus({preventScroll:!0}),Fe(U))},[w,n,h,c]);let T=D;return!T&&h?.outcome==="cancelled"&&(T=v("已取消此次授权。","Authorization cancelled.")),!T&&h?.outcome==="completed"&&n&&!w&&!c?.unverified&&c?.authorized&&(T=v("协付授权成功。","Co-paid access authorized.")),W(w)!==void 0&&(T=""),a("section",{className:"s2-eac"},a(ke,{title:g("nav.eac"),description:g("eac.sub")}),a("div",{className:"s2-eac-layout"},a("section",{ref:F,className:"s2-eac-group s2-eac-auth","aria-labelledby":"s2-eac-auth-title"},a("h2",{id:"s2-eac-auth-title",tabIndex:-1},v("渠道授权","Channel authorization")),a(hn,{key:u,summary:e,online:n,auth:{...l,error:w},history:m,onAuth:S,onPollForbidden:L,onLogout:O,onFinished:K,onStart:J,onNotice:A,loginTrigger:R}),a("p",{className:T?"s2-eac-notice":"ui-sr-only",role:"status","aria-atomic":!0},T)),a(fn,{online:n})))}let Y;function yn(e,n){Y||(Y=Te.createRoot(document.getElementById("channel-root"))),Y.render(a(t.Fragment,null,a("style",null,bn),a(e==="eac"?mn:rn,{summary:n})))}function wn(){Y&&(Y.unmount(),Y=void 0)}const bn=`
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
