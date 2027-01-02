import {useState,useEffect} from 'react';
import {createClient} from '@supabase/supabase-js';
const supabase=createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_ANON_KEY);
async function proofs(body){
 const {data,error}=await supabase.functions.invoke('proofs',{body});
 if(error)throw error;
 return data;
}
async function compress(file){
 if(!file.type.startsWith('image/'))return file;
 const img=await createImageBitmap(file);
 const k=Math.min(1,1280/Math.max(img.width,img.height));
 const c=document.createElement('canvas');
 c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
 const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
 const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',0.7));
 return blob&&blob.size<file.size?new File([blob],'proof.jpg',{type:'image/jpeg'}):file;
}
function exportCsv(rows,from,to){
 const cols=['date','type','name','usdt','price','amount','orderId','utr','status'];
 const cell=v=>{let t=String(v??'');if(/^[=+\-@]/.test(t)||/^\d{10,}$/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"'};
 const text=[cols,...rows.map(r=>cols.map(c=>r[c]))].map(l=>l.map(cell).join(',')).join('\n');
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv'}));
 a.download='p2p-orders-'+(from||'start')+'-to-'+(to||new Date().toLocaleDateString('en-CA'))+'.csv';a.click();
}
async function openProof(path){
 const w=window.open('','_blank');
 try{const {url}=await proofs({action:'view',key:path});if(w)w.location=url}
 catch(e){if(w)w.close();alert('Could not open file: '+e.message)}
}
const n=v=>(+v||0).toLocaleString('en-IN',{maximumFractionDigits:2});
const label=t=>t==='buy'?'Buy':'Sell';

function OrderForm({type,order,rows,userId,onClose,onSaved}){
 const [f,setF]=useState(order?{status:'Completed',...order}:{date:new Date().toLocaleDateString('en-CA'),name:'',usdt:'',price:'',amount:'',orderId:'',utr:'',status:'Completed'});
 const [files,setFiles]=useState({});
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const set=(k,v)=>setF(p=>{const x={...p,[k]:v};if((k==='usdt'||k==='price')&&x.usdt*x.price)x.amount=String(+(x.usdt*x.price).toFixed(2));return x});
 const input=(k,text,t='text')=><label>{text}<input type={t} step="any" value={f[k]} onChange={e=>set(k,e.target.value)}/></label>;
 const upload=(k,text,accept)=><label>{text}<input type="file" accept={accept} onChange={e=>setFiles({...files,[k]:e.target.files[0]})}/></label>;
 async function save(){
  const o={receipt:'',shot:'',chat:'',...f,id:order?order.id:String(Date.now()),type};
  ['name','orderId','utr'].forEach(k=>o[k]=o[k].trim());
  if(!o.date||!o.name||!(o.usdt>0)||!(o.price>0)||!(o.amount>0))return setError('Date, name, USDT, price and amount are required.');
  const dup=rows.find(r=>r.id!==o.id&&((o.utr&&r.utr===o.utr)||(o.orderId&&r.orderId===o.orderId)));
  if(dup)return setError('This Order ID or UTR already exists in the record for '+dup.name+'.');
  setBusy(true);setError('Saving…');
  try{
   for(const k in files)if(files[k]){
    const file=await compress(files[k]);
    const path=userId+'/'+o.id+'-'+k+'-'+Date.now()+'.'+file.name.split('.').pop();
    const {url}=await proofs({action:'upload',key:path});
    const res=await fetch(url,{method:'PUT',body:file,headers:{'Content-Type':file.type}});
    if(!res.ok)throw new Error('Upload failed ('+res.status+')');
    o[k]=path;
   }
   const {error}=await supabase.from('orders').upsert(o);
   if(error)throw error;
   await onSaved();onClose();
  }catch(e){setError('Could not save: '+e.message);setBusy(false)}
 }
 return <dialog ref={d=>d&&!d.open&&d.showModal()} onCancel={onClose}>
  <h3 className={type}>{order?'Edit':'New'} {label(type)} Order</h3>
  {input('date','Date','date')}{input('name',type==='buy'?'Seller name':'Buyer name')}
  {input('usdt','USDT','number')}{input('price',label(type)+' price (₹ per USDT)','number')}{input('amount',label(type)+' amount (₹)','number')}
  <label>Status<select value={f.status} onChange={e=>set('status',e.target.value)}><option>Completed</option><option>Pending</option><option>Cancelled</option></select></label>
  {input('orderId','Order ID')}{input('utr','RRN / UTR number')}
  {upload('receipt','Order receipt (photo/PDF)','image/*,application/pdf')}{upload('shot','Payment screenshot','image/*')}{upload('chat','Chat screenshot (optional)','image/*')}
  <div className="sell" style={{border:0}}>{error}</div>
  <div className="row"><button onClick={onClose}>Cancel</button><button disabled={busy} onClick={save}>Save</button></div>
 </dialog>;
}

function Order({r,i,onEdit,onSaved}){
 const [confirm,setConfirm]=useState(false);
 const [error,setError]=useState('');
 const remove=async()=>{if(!confirm)return setConfirm(true);const {error}=await supabase.from('orders').delete().eq('id',r.id);
  if(error)return setError('Delete failed');
  const paths=[r.receipt,r.shot,r.chat].filter(Boolean);
  for(const key of paths)await proofs({action:'delete',key}).catch(()=>{});
  await onSaved()};
 const st=r.status||'Completed';
 return <tr>
  <td>{i}</td><td>{r.orderId||'-'}</td><td className={r.type}>{label(r.type)}</td><td><span className={"av "+r.type}>{r.name.charAt(0).toUpperCase()}</span>{r.name}</td><td>{r.utr||'-'}</td><td>{r.date}</td>
  <td>{n(r.usdt)}</td><td>₹{n(r.price)}</td><td>₹{n(r.amount)}</td><td><span className={'badge '+st}>{st}</span></td>
  <td>{r.receipt&&<button title="Order receipt" onClick={()=>openProof(r.receipt)}>🧾</button>}{r.shot&&<button title="Payment screenshot" onClick={()=>openProof(r.shot)}>🖼️</button>}{r.chat&&<button title="Chat screenshot" onClick={()=>openProof(r.chat)}>💬</button>}</td>
  <td><button onClick={onEdit}>Edit</button><button onClick={remove}>{error||(confirm?'Confirm?':'Delete')}</button></td>
 </tr>;
}

function Ledger({userId}){
 const [rows,setRows]=useState([]);
 const [status,setStatus]=useState('Loading database…');
 const [q,setQ]=useState('');
 const [filter,setFilter]=useState('');
 const [form,setForm]=useState(null);
 async function load(){
  let all=[];
  for(let i=0;;i+=1000){
   const {data,error}=await supabase.from('orders').select('*').order('id').range(i,i+999);
   if(error)return setStatus('Could not load data: '+error.message);
   all=all.concat(data);
   if(data.length<1000)break;
  }
  setRows(all);setStatus('');
 }
 useEffect(()=>{load()},[]);
 const [side,setSide]=useState('');
 const [exporting,setExporting]=useState(false);
 const [from,setFrom]=useState('');
 const [to,setTo]=useState('');
 const [sort,setSort]=useState(['date',-1]);
 const [pg,setPg]=useState(1);
 const inRange=rows.filter(r=>(!from||r.date>=from)&&(!to||r.date<=to));
 const sum=t=>inRange.filter(r=>r.type===t&&(r.status||'Completed')==='Completed').reduce((a,r)=>[a[0]+ +r.usdt,a[1]+ +r.amount],[0,0]);
 const b=sum('buy'),s=sum('sell'),m=Math.min(b[0],s[0]),profit=m?(s[1]/s[0]-b[1]/b[0])*m:0;
 const show=inRange.filter(r=>(!side||r.type===side)&&(!filter||r.type===filter||(r.status||'Completed')===filter)&&[r.name,r.orderId,r.utr].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
  .sort((x,y)=>{const k=sort[0],c=k==='date'?x.date.localeCompare(y.date)||x.id-y.id:x[k]-y[k];return c*sort[1]});
 const pages=Math.max(1,Math.ceil(show.length/10)),cur=Math.min(pg,pages);
 const head=(k,t)=><th className="s" onClick={()=>setSort([k,sort[0]===k?-sort[1]:-1])}>{t} {sort[0]===k?(sort[1]>0?'▲':'▼'):'↕'}</th>;
 const heading={'':'All Orders',buy:'Buy Orders',sell:'Sell Orders'}[side];
 return <div className="shell">
  <nav>
   <div className="logo"><i>₮</i>P2P Ledger</div>
   {[['','▦','All Orders'],['buy','↓','Buy Orders'],['sell','↑','Sell Orders']].map(x=><button key={x[2]} className={side===x[0]?'on':''} onClick={()=>{setSide(x[0]);setPg(1)}}><em>{x[1]}</em>{x[2]}</button>)}
   <div className="gap"/>
   <button onClick={()=>setExporting(true)}><em>⤓</em>Export CSV</button>
   <button onClick={()=>supabase.auth.signOut()}><em>⏻</em>Log out</button>
  </nav>
  <main>
  <header>
   <input type="search" placeholder="Search RRN / UTR, Order ID or name" value={q} onChange={e=>{setQ(e.target.value);setPg(1)}}/>
   <div>{['buy','sell'].map(t=><button key={t} className={'add '+t} onClick={()=>setForm({type:t})}>+ {label(t)} Order</button>)}</div>
  </header>
  <section className="stats">{[['↓','Total Buy','₹'+n(b[1]),n(b[0])+' USDT','g'],['↑','Total Sell','₹'+n(s[1]),n(s[0])+' USDT','r'],['₹','Approx. Profit','₹'+n(profit),'Completed, before fees','bl'],['#','Orders',String(inRange.length),'In selected dates','o']].map(c=><div className="stat" key={c[1]}><i className={c[4]}>{c[0]}</i><div><small>{c[1]}</small><strong>{c[2]}</strong><small>{c[3]}</small></div></div>)}</section>
  <section className="panel">
   <div className="title"><h2>{heading} <small>{show.length} found</small></h2>
    <div className="dates"><input type="date" aria-label="From date" value={from} onChange={e=>{setFrom(e.target.value);setPg(1)}}/><span>to</span><input type="date" aria-label="To date" value={to} onChange={e=>{setTo(e.target.value);setPg(1)}}/></div></div>
   <div className="tabs">{[['','All'],['Completed','Completed'],['Pending','Pending'],['Cancelled','Cancelled']].map(t=><button key={t[1]} className={filter===t[0]?'on':''} onClick={()=>{setFilter(t[0]);setPg(1)}}>{t[1]}</button>)}</div>
   <div className="wrap"><table><thead><tr><th>#</th><th>Order ID</th><th>Type</th><th>Name</th><th>RRN / UTR</th>{head('date','Date')}{head('usdt','USDT')}{head('price','Price')}{head('amount','Amount')}<th>Status</th><th>Proof</th><th>Action</th></tr></thead>
    <tbody>{show.slice((cur-1)*10,cur*10).map((r,i)=><Order key={r.id} r={r} i={(cur-1)*10+i+1} onSaved={load} onEdit={()=>setForm({type:r.type,order:r})}/>)}</tbody></table></div>
   {!show.length&&<div className="empty">{status||(rows.length?'No matching record.':'No orders yet. Add your first Buy or Sell order.')}</div>}
   <div className="foot"><span className="mut">{show.length?'Showing '+((cur-1)*10+1)+' to '+Math.min(cur*10,show.length)+' of '+show.length+' entries':''}</span>
    <div className="pg"><button disabled={cur===1} onClick={()=>setPg(cur-1)}>Previous</button>{Array.from({length:pages},(_,i)=>i+1).filter(p=>Math.abs(p-cur)<3).map(p=><button key={p} className={p===cur?'on':''} onClick={()=>setPg(p)}>{p}</button>)}<button disabled={cur===pages} onClick={()=>setPg(cur+1)}>Next</button></div></div>
  </section>
  {exporting&&<ExportBox rows={rows} onClose={()=>setExporting(false)}/>}
  {form&&<OrderForm {...form} rows={rows} userId={userId} onSaved={load} onClose={()=>setForm(null)}/>}
 </main></div>;
}
function ExportBox({rows,onClose}){
 const [from,setFrom]=useState('');
 const [to,setTo]=useState('');
 const list=rows.filter(r=>(!from||r.date>=from)&&(!to||r.date<=to)).sort((a,b)=>a.date.localeCompare(b.date));
 return <dialog ref={d=>d&&!d.open&&d.showModal()} onCancel={onClose}>
  <h3>Export CSV</h3>
  <label>From date<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
  <label>To date<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
  <p className="mut">{list.length} orders selected. Leave both dates empty to export everything.</p>
  <div className="row"><button onClick={onClose}>Cancel</button><button disabled={!list.length} onClick={()=>{exportCsv(list,from,to);onClose()}}>Download</button></div>
 </dialog>;
}

function Login(){
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [error,setError]=useState('');
 async function submit(e){
  e.preventDefault();
  const {error}=await supabase.auth.signInWithPassword({email,password});
  if(error)setError(error.message);
 }
 return <form className="login" onSubmit={submit}>
  <h2>P2P Ledger</h2>
  <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label>
  <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/></label>
  <div className="sell" style={{border:0}}>{error}</div>
  <button>Log in</button>
 </form>;
}

export default function App(){
 const [session,setSession]=useState();
 useEffect(()=>{
  supabase.auth.getSession().then(({data})=>setSession(data.session));
  const {data}=supabase.auth.onAuthStateChange((_,s)=>setSession(s));
  return()=>data.subscription.unsubscribe();
 },[]);
 if(session===undefined)return <p>Loading…</p>;
 return session?<Ledger key={session.user.id} userId={session.user.id}/>:<Login/>;
}