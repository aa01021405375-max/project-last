import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

const seedProducts = [
  { id:'p1', name:'린넨 셔츠', category:'패션', cost:28000, price:59000, shipping:3000, fee:5900, stock:42, color:'#6860d8' },
  { id:'p2', name:'세라믹 머그', category:'리빙', cost:12000, price:32000, shipping:3000, fee:3200, stock:8, color:'#e58b78' },
  { id:'p3', name:'무선 키보드', category:'테크', cost:45000, price:89000, shipping:3000, fee:8900, stock:26, color:'#3fa995' },
  { id:'p4', name:'데일리 에코백', category:'패션', cost:9000, price:24000, shipping:2500, fee:2400, stock:3, color:'#dea849' },
]
const seedSales = [
  {id:'s1',productId:'p1',quantity:12,date:'2026-10-07'},
  {id:'s2',productId:'p2',quantity:18,date:'2026-10-10'},
  {id:'s3',productId:'p3',quantity:7,date:'2026-10-13'},
  {id:'s4',productId:'p1',quantity:21,date:'2026-11-03'},
  {id:'s5',productId:'p4',quantity:16,date:'2026-11-08'},
  {id:'s6',productId:'p2',quantity:24,date:'2026-11-14'},
  {id:'s7',productId:'p3',quantity:13,date:'2026-11-22'},
  {id:'s8',productId:'p1',quantity:18,date:'2026-12-02'},
]
const money = n => `${Math.round(n).toLocaleString('ko-KR')}원`
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback } }
const profit = p => p.price-p.cost-p.shipping-p.fee
const margin = p => p.price > 0 ? profit(p)/p.price*100 : 0

export default function App(){
  const [view,setView]=useState('dashboard')
  const [products,setProducts]=useState(()=>read('sellerfit-products',seedProducts))
  const [sales,setSales]=useState(()=>read('sellerfit-sales',seedSales))
  const [period,setPeriod]=useState('2026-12')
  const [toast,setToast]=useState('')
  useEffect(()=>localStorage.setItem('sellerfit-products',JSON.stringify(products)),[products])
  useEffect(()=>localStorage.setItem('sellerfit-sales',JSON.stringify(sales)),[sales])
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(null),2500);return()=>clearTimeout(t)},[toast])
  const map=useMemo(()=>new Map(products.map(p=>[p.id,p])),[products])
  const metrics=useMemo(()=>sales.reduce((r,s)=>{const p=map.get(s.productId);if(!p)return r;r.revenue+=p.price*s.quantity;r.cost+=p.cost*s.quantity;r.shipping+=p.shipping*s.quantity;r.fee+=p.fee*s.quantity;return r},{revenue:0,cost:0,shipping:0,fee:0}),[sales,map])
  const net=metrics.revenue-metrics.cost-metrics.shipping-metrics.fee
  const monthly=useMemo(()=>{const r=new Map();sales.forEach(s=>{const p=map.get(s.productId);if(!p)return;const k=s.date.slice(0,7);const row=r.get(k)||{month:k+'월',매출:0,순이익:0};row.매출+=p.price*s.quantity;row.순이익+=profit(p)*s.quantity;r.set(k,row)});return [...r.values()].sort((a,b)=>a.month.localeCompare(b.month))},[sales,map])
  const productChart=useMemo(()=>products.map(p=>({name:p.name,순이익:sales.filter(s=>s.productId===p.id).reduce((n,s)=>n+profit(p)*s.quantity,0)})).sort((a,b)=>b.순이익-a.순이익),[products,sales])

  const notify=(message,type='success')=>setToast({message,type})
  const addProduct=p=>{setProducts(v=>[...v,{...p,id:'p'+Date.now()}]);notify('상품이 등록되었습니다')}
  const updateProduct=p=>{setProducts(v=>v.map(i=>i.id===p.id?p:i));notify('상품 정보가 수정되었습니다')}
  const deleteProduct=id=>{setProducts(v=>v.filter(p=>p.id!==id));setSales(v=>v.filter(s=>s.productId!==id));notify('상품이 삭제되었습니다')}
  const addSale=s=>{const p=map.get(s.productId);if(!p)return notify('상품을 선택해주세요','error');if(s.quantity<1)return notify('판매 수량을 확인해주세요','error');if(s.quantity>p.stock)return notify(`재고가 부족합니다 (남은 재고 ${p.stock}개)`,'error');setSales(v=>[...v,{...s,id:'s'+Date.now()}]);setProducts(v=>v.map(i=>i.id===s.productId?{...i,stock:i.stock-s.quantity}:i));notify('판매 기록이 등록되었습니다')}
  const deleteSale=s=>{setSales(v=>v.filter(i=>i.id!==s.id));setProducts(v=>v.map(p=>p.id===s.productId?{...p,stock:p.stock+s.quantity}:p));notify('판매 기록이 삭제되었습니다')}
  const exportCsv=()=>{const rows=[['날짜','상품명','수량','매출','순이익'],...sales.map(s=>{const p=map.get(s.productId);return p?[s.date,p.name,s.quantity,p.price*s.quantity,profit(p)*s.quantity]:[]})];const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.join(',')).join('\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='sellerfit-sales.csv';a.click();URL.revokeObjectURL(url)}

  const nav=[
    ['dashboard','dashboard','대시보드'],['products','products','상품 관리'],['sales','sales','판매 기록'],['calculator','calculator','수익 계산기'],
  ]
  return <div className="app-shell">
    <aside className="sidebar">
      <button className="logo" onClick={()=>setView('dashboard')} aria-label="SELLERFIT 대시보드로 이동"><span className="logo-mark"><i/><i/><i/></span><span>SELLERFIT</span></button>
      <p className="nav-caption">WORKSPACE</p>
      <nav className="side-nav" aria-label="주요 메뉴">{nav.map(([id,icon,label])=><button key={id} className={'nav-item '+(view===id?'active':'')} aria-current={view===id?'page':undefined} onClick={()=>setView(id)}><NavIcon name={icon}/><span>{label}</span></button>)}</nav>
      <MarketToday/>
      <div className="sidebar-foot"><span className="avatar">고</span><div><strong>고서율</strong><small>판매자 계정</small></div><button className="profile-menu" aria-label="계정 메뉴">···</button></div>
    </aside>
    <main className="main-content">
      <header className="topbar">
        <div className="page-title"><p className="page-kicker"><span>SELLERFIT</span><span aria-hidden="true">/</span>{nav.find(n=>n[0]===view)?.[2]}</p><h1>{nav.find(n=>n[0]===view)?.[2]}</h1></div>
        <div className="top-actions"><label className="period-picker"><span>조회 기간</span><input type="month" value={period} onChange={e=>setPeriod(e.target.value)}/></label><button className="primary-button" onClick={()=>setView(view==='products'?'products':'sales')}><span>＋</span>{view==='sales'?'판매 기록 추가':'새 판매 기록'}</button></div>
      </header>
      {view==='dashboard'&&<Dashboard metrics={{...metrics,net}} monthly={monthly} productChart={productChart} products={products} sales={sales} onProducts={()=>setView('products')} onSales={()=>setView('sales')}/>}
      {view==='products'&&<Products products={products} onAdd={addProduct} onUpdate={updateProduct} onDelete={deleteProduct}/>}
      {view==='sales'&&<Sales sales={sales} products={products} map={map} onAdd={addSale} onDelete={deleteSale} onExport={exportCsv}/>}
      {view==='calculator'&&<Calculator products={products}/>}
    </main>
    {toast&&<div className={`toast toast-${toast.type}`} role={toast.type==='error'?'alert':'status'}><span className="toast-mark" aria-hidden="true">{toast.type==='error'?'!':'✓'}</span>{toast.message}</div>}
  </div>
}

function NavIcon({name}){
  const paths={
    dashboard:<><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></>,
    products:<><path d="m4 7 8-4 8 4-8 4-8-4Z"/><path d="m4 12 8 4 8-4M4 17l8 4 8-4"/></>,
    sales:<><path d="M5 17 10 12l3 3 6-7"/><path d="M14 8h5v5"/></>,
    calculator:<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/></>,
  }
  return <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function MarketToday(){
  const [quotes,setQuotes]=useState({})
  const [status,setStatus]=useState('loading')
  const [refreshKey,setRefreshKey]=useState(0)
  useEffect(()=>{
    const apiKey=import.meta.env.VITE_FINNHUB_API_KEY
    if(!apiKey){setStatus('missing-key');return}
    const controller=new AbortController()
    let active=true
    const load=async()=>{
      setStatus('loading')
      const results=await Promise.allSettled(['AAPL','MSFT'].map(async symbol=>{
        const params=new URLSearchParams({symbol,token:apiKey})
        const response=await fetch(`https://finnhub.io/api/v1/quote?${params}`,{signal:controller.signal})
        if(!response.ok)throw new Error(`Finnhub request failed (${response.status})`)
        const quote=await response.json()
        if(!Number.isFinite(quote.c)||quote.c<=0)throw new Error('Finnhub returned an invalid quote')
        return [symbol,{
          price:quote.c,
          change:Number.isFinite(quote.d)?quote.d:0,
          changePercent:Number.isFinite(quote.dp)?quote.dp:0,
        }]
      }))
      if(!active)return
      const next={}
      results.forEach(result=>{if(result.status==='fulfilled')next[result.value[0]]=result.value[1]})
      setQuotes(next)
      setStatus(Object.keys(next).length===2?'ready':Object.keys(next).length?'partial':'error')
    }
    load().catch(()=>{if(active)setStatus('error')})
    const interval=window.setInterval(()=>load().catch(()=>{if(active)setStatus('error')}),60000)
    return()=>{active=false;controller.abort();window.clearInterval(interval)}
  },[refreshKey])

  const symbols=['AAPL','MSFT']
  const message=status==='missing-key'
    ? 'Set VITE_FINNHUB_API_KEY in .env.local'
    : status==='loading'?'Fetching latest quotes…'
      : status==='error'?'Quotes unavailable. Try again.'
        : status==='partial'?'Some quotes are temporarily unavailable.':'US stocks · refreshes every minute'

  return <section className="market-card" aria-label="Market Today stock quotes">
    <div className="market-heading"><div><span className="market-pulse"/><strong>Market Today</strong></div><button type="button" className="market-refresh" onClick={()=>setRefreshKey(value=>value+1)} aria-label="Refresh market quotes" title="Refresh quotes">↻</button></div>
    <div className="market-quotes">
      {symbols.map(symbol=>{
        const quote=quotes[symbol]
        return <div className="market-quote" key={symbol}>
          <div className="market-symbol"><strong>{symbol}</strong><small>{symbol==='AAPL'?'Apple':'Microsoft'}</small></div>
          {quote
            ? <div className="market-value"><strong>${quote.price.toFixed(2)}</strong><small className={quote.changePercent>=0?'market-up':'market-down'}>{quote.changePercent>=0?'+':''}{quote.changePercent.toFixed(2)}%</small></div>
            : <span className={status==='loading'?'market-skeleton':'market-unavailable'}>{status==='loading'?'·····':'—'}</span>}
        </div>
      })}
    </div>
    <p className={'market-note '+(status==='error'||status==='missing-key'?'market-note-error':'')}>{message}</p>
  </section>
}

function PanelHeader({title,subtitle,action}){return <div className="panel-header"><div><h2>{title}</h2><p>{subtitle}</p></div>{action}</div>}

function Dashboard({metrics,monthly,productChart,products,onProducts,onSales}){
  const netMargin=metrics.revenue?metrics.net/metrics.revenue*100:0
  const cards=[
    ['총 매출',money(metrics.revenue),'↗','violet','+12.8%'],['예상 순이익',money(metrics.net),'◎','green',`${netMargin.toFixed(1)}% 마진`],
    ['상품 원가',money(metrics.cost),'▣','blue','총 판매 원가'],['배송비 · 수수료',money(metrics.shipping+metrics.fee),'◇','orange','합계'],
  ]
  return <div className="dashboard">
    <section className="metric-grid">{cards.map(([label,value,icon,tone,change])=><article className="metric-card" key={label}><div className="metric-top"><span>{label}</span><span className={'metric-icon '+tone}>{icon}</span></div><strong>{value}</strong><small className={tone==='green'?'positive':''}>{change}</small></article>)}</section>
    <section className="chart-grid">
      <article className="panel">
        <PanelHeader title="매출 및 순이익 추이" subtitle="최근 월별 실적"/>
        {monthly.length
          ? <div className="chart-body"><ResponsiveContainer width="100%" height="100%"><AreaChart data={monthly} margin={{top:12,right:8,left:-18,bottom:0}}><defs><linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#655bd8" stopOpacity=".22"/><stop offset="95%" stopColor="#655bd8" stopOpacity="0"/></linearGradient></defs><CartesianGrid stroke="#edf0f5" vertical={false}/><XAxis dataKey="month" axisLine={false} tickLine={false}/><YAxis axisLine={false} tickLine={false} tickFormatter={v=>`${Math.round(v/10000)}만`}/><Tooltip formatter={v=>money(Number(v))}/><Area type="monotone" dataKey="매출" stroke="#655bd8" strokeWidth={3} fill="url(#salesFill)"/><Area type="monotone" dataKey="순이익" stroke="#35a98d" strokeWidth={2} fill="none"/></AreaChart></ResponsiveContainer></div>
          : <EmptyState title="아직 매출 데이터가 없습니다" description="판매 기록을 추가하면 월별 실적이 표시됩니다." actionLabel="판매 기록 추가" onAction={onSales}/>}
      </article>
      <article className="panel">
        <PanelHeader title="상품 수익 순위" subtitle="누적 순이익 기준" action={<button className="text-button" onClick={onProducts}>전체 보기</button>}/>
        {productChart.length
          ? <div className="ranking-list">{productChart.slice(0,4).map((p,i)=><div className="ranking-row" key={p.name}><span className={'rank rank-'+(i+1)}>{i+1}</span><div><strong>{p.name}</strong><small>{i?'순이익 상품':'가장 높은 수익'}</small></div><b>{money(p.순이익)}</b></div>)}</div>
          : <EmptyState title="등록된 상품이 없습니다" description="상품을 등록하면 수익 순위를 확인할 수 있습니다." actionLabel="상품 등록" onAction={onProducts}/>}
      </article>
    </section>
    <section className="bottom-grid">
      <article className="panel">
        <PanelHeader title="상품별 수익 분석" subtitle="상품별 누적 순이익"/>
        {productChart.length
          ? <div className="chart-body small"><ResponsiveContainer width="100%" height="100%"><BarChart data={productChart} layout="vertical" margin={{top:8,right:24,left:12,bottom:0}}><CartesianGrid stroke="#edf0f5" horizontal={false}/><XAxis type="number" hide/><YAxis type="category" dataKey="name" axisLine={false} tickLine={false} width={82}/><Tooltip formatter={v=>money(Number(v))}/><Bar dataKey="순이익" fill="#655bd8" radius={[0,7,7,0]} barSize={16}/></BarChart></ResponsiveContainer></div>
          : <EmptyState title="분석할 상품이 없습니다" description="상품을 등록한 뒤 수익 데이터를 확인하세요." actionLabel="상품 등록" onAction={onProducts}/>}
      </article>
      <article className="panel">
        <PanelHeader title="재고 현황" subtitle={`${products.filter(p=>p.stock<=10).length}개 상품 재고 부족`} action={<button className="text-button" onClick={onProducts}>관리</button>}/>
        {products.length
          ? <div className="stock-list">{products.slice(0,4).map(p=><div className="stock-row" key={p.id}><span className="product-dot" style={{background:p.color}}>{p.name[0]}</span><div><strong>{p.name}</strong><small>{p.category}</small></div><span className={p.stock<=10?'stock-low':'stock-ok'}>{p.stock}개</span></div>)}</div>
          : <EmptyState title="등록된 상품이 없습니다" description="상품을 추가하면 재고 현황을 관리할 수 있습니다." actionLabel="상품 등록" onAction={onProducts}/>}
      </article>
    </section>
  </div>
}

function EmptyState({title,description,actionLabel,onAction}){
  return <div className="empty-state"><strong>{title}</strong><p>{description}</p>{actionLabel&&<button className="text-button" onClick={onAction}>{actionLabel} →</button>}</div>
}

function Products({products,onAdd,onUpdate,onDelete}){
  const empty={name:'',category:'패션',cost:0,price:0,shipping:0,fee:0,stock:0,color:'#6860d8'}
  const [form,setForm]=useState(empty),[editing,setEditing]=useState(null)
  const submit=e=>{e.preventDefault();if(!form.name.trim()||form.price<=0||form.stock<0)return;if(editing){onUpdate({...form,id:editing.id});setEditing(null)}else onAdd(form);setForm(empty)}
  const edit=p=>{setEditing(p);setForm({...p})}
  return <div className="workspace-grid"><section className="panel product-form-panel"><PanelHeader title={editing?'상품 정보 수정':'새 상품 등록'} subtitle={editing?'선택한 상품의 정보를 변경합니다.':'판매 비용과 재고를 함께 등록합니다.'}/><form className="product-form" onSubmit={submit}><label className="field full"><span>상품명</span><input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="예: 데일리 니트"/></label><label className="field full"><span>카테고리</span><select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}><option>패션</option><option>리빙</option><option>테크</option><option>뷰티</option><option>기타</option></select></label><label className="field"><span>원가</span><input type="number" min="0" value={form.cost||''} onChange={e=>setForm({...form,cost:Number(e.target.value)})}/></label><label className="field"><span>판매가</span><input required type="number" min="1" value={form.price||''} onChange={e=>setForm({...form,price:Number(e.target.value)})}/></label><label className="field"><span>배송비</span><input type="number" min="0" value={form.shipping||''} onChange={e=>setForm({...form,shipping:Number(e.target.value)})}/></label><label className="field"><span>판매 수수료</span><input type="number" min="0" value={form.fee||''} onChange={e=>setForm({...form,fee:Number(e.target.value)})}/></label><label className="field full"><span>재고 수량</span><input required type="number" min="0" value={form.stock||''} onChange={e=>setForm({...form,stock:Number(e.target.value)})}/></label><div className="form-actions full">{editing&&<button type="button" className="secondary-button" onClick={()=>{setEditing(null);setForm(empty)}}>취소</button>}<button className="primary-button" type="submit">{editing?'상품 수정하기':'상품 등록하기'}</button></div></form></section>
  <section className="panel"><PanelHeader title="등록 상품" subtitle={`총 ${products.length}개 상품`}/><div className="table-wrap"><table><thead><tr><th>상품</th><th>판매가</th><th>예상 순이익</th><th>수익률</th><th>재고</th><th></th></tr></thead><tbody>{products.map(p=><tr key={p.id}><td><div className="table-product"><span className="product-dot" style={{background:p.color}}>{p.name[0]}</span><div><strong>{p.name}</strong><small>{p.category}</small></div></div></td><td>{money(p.price)}</td><td className="profit-value">{money(profit(p))}</td><td>{margin(p).toFixed(1)}%</td><td><span className={p.stock<=10?'stock-low':'stock-ok'}>{p.stock}개</span></td><td><div className="row-actions"><button onClick={()=>edit(p)}>수정</button><button className="danger" onClick={()=>onDelete(p.id)}>삭제</button></div></td></tr>)}</tbody></table>{!products.length&&<div className="empty-state"><strong>등록된 상품이 없습니다</strong></div>}</div></section></div>
}

function Sales({sales,products,map,onAdd,onDelete,onExport}){
  const [productId,setProductId]=useState(products[0]?.id||''),[quantity,setQuantity]=useState(1),[date,setDate]=useState(new Date().toISOString().slice(0,10))
  const submit=e=>{e.preventDefault();onAdd({productId,quantity:Number(quantity),date})}
  return <div className="workspace-grid sales-grid"><section className="panel sale-form-panel"><PanelHeader title="판매 기록 등록" subtitle="수량과 판매일을 입력하세요."/><form className="product-form" onSubmit={submit}><label className="field full"><span>판매 상품</span><select value={productId} onChange={e=>setProductId(e.target.value)}>{products.map(p=><option key={p.id} value={p.id}>{p.name} · 재고 {p.stock}개</option>)}</select></label><label className="field full"><span>판매 수량</span><input type="number" min="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label><label className="field full"><span>판매 날짜</span><input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><button className="primary-button full" type="submit">판매 기록 등록</button></form></section>
  <section className="panel sales-table-panel"><PanelHeader title="전체 판매 기록" subtitle={`총 ${sales.length}건`} action={<button className="secondary-button" onClick={onExport}>CSV 내보내기</button>}/><div className="table-wrap"><table><thead><tr><th>판매일</th><th>상품</th><th>수량</th><th>매출</th><th>순이익</th><th></th></tr></thead><tbody>{[...sales].reverse().map(s=>{const p=map.get(s.productId);if(!p)return null;return <tr key={s.id}><td>{s.date}</td><td><strong>{p.name}</strong></td><td>{s.quantity}개</td><td>{money(p.price*s.quantity)}</td><td className="profit-value">{money(profit(p)*s.quantity)}</td><td><button className="danger-link" onClick={()=>onDelete(s)}>삭제</button></td></tr>})}</tbody></table>{!sales.length&&<EmptyState title="판매 기록이 없습니다" description="판매 내역을 등록하면 매출과 순이익을 집계합니다."/>}</div></section></div>
}

function Calculator({products}){
  const [id,setId]=useState(products[0]?.id||''),[target,setTarget]=useState(35)
  const p=products.find(x=>x.id===id)
  const base=p?p.cost+p.shipping+p.fee:0
  const targetPrice=target<100?base/(1-target/100):0
  const gap=p?targetPrice-p.price:0
  return <div className="calculator-layout"><section className="panel calculator-panel"><PanelHeader title="상품 수익 계산" subtitle="상품의 판매가와 비용을 기준으로 수익을 계산합니다."/><label className="field full calculator-select"><span>분석할 상품</span><select value={id} onChange={e=>setId(e.target.value)}>{products.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>{p?<><div className="calculation-list"><div><span>판매 가격</span><b>{money(p.price)}</b></div><div><span>상품 원가</span><b>- {money(p.cost)}</b></div><div><span>배송비</span><b>- {money(p.shipping)}</b></div><div><span>판매 수수료</span><b>- {money(p.fee)}</b></div><div className="calculation-total"><span>예상 순이익</span><b>{money(profit(p))}</b></div></div><div className="margin-result"><span>예상 수익률</span><strong>{margin(p).toFixed(1)}%</strong><div className="margin-track"><span style={{width:`${Math.max(0,Math.min(100,margin(p)))}%`}}/></div></div></>:<EmptyState title="상품을 먼저 등록해주세요" description="상품을 등록하면 순이익과 수익률을 계산합니다."/>}</section>
  <section className="panel target-panel"><PanelHeader title="목표 수익률 판매가" subtitle="원하는 수익률을 달성할 권장 판매가를 계산합니다."/>{p?<><label className="target-input"><span>목표 수익률</span><div><input type="number" min="0" max="99" value={target} onChange={e=>setTarget(Math.max(0,Math.min(99,Number(e.target.value))))}/><b>%</b></div></label><div className="target-result"><span>권장 판매가</span><strong>{money(targetPrice)}</strong><p className={gap>=0?'positive':''}>{gap>=0?`${money(gap)} 높게 설정 권장`:`${money(Math.abs(gap))} 낮춰도 목표 달성`}</p></div><div className="target-compare"><div><span>현재 판매가</span><strong>{money(p.price)}</strong></div><div><span>목표 수익률</span><strong>{target}%</strong></div></div></>:<EmptyState title="상품을 먼저 등록해주세요" description="상품을 등록하면 목표 판매가를 계산할 수 있습니다."/>}</section></div>
}
