import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { feeAtPrice, margin, priceForTargetMargin, profit } from './finance.js'

const productCategories = ['패션', '리빙', '테크', '뷰티', '기타']
const money = n => `${Math.round(n).toLocaleString('ko-KR')}원`
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback } }
const profitStatus = product => {
  const rate = margin(product)
  if (profit(product) < 0) return { kind: 'loss', label: '손실 예상' }
  if (rate >= 30) return { kind: 'high', label: '고수익' }
  if (rate < 10) return { kind: 'low', label: '저수익' }
  return { kind: 'healthy', label: '양호' }
}
const readProducts = () => {
  const stored = read('sellerfit-products', [])
  if (!Array.isArray(stored)) return []

  const ids = new Set()
  return stored.reduce((valid, product) => {
    if (!product || typeof product !== 'object') return valid
    const { id, name, category, cost, price, shipping, fee, stock } = product
    const feeRate = product.feeRate ?? 0
    const numericValues = [cost, price, shipping, fee, feeRate, stock]
    if ((typeof id !== 'string' && typeof id !== 'number') || !String(id).trim()) return valid
    if (typeof name !== 'string' || !name.trim() || typeof category !== 'string' || !category.trim()) return valid
    if (!numericValues.every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0)) return valid
    if (price <= 0 || feeRate >= 100 || !Number.isInteger(stock) || ids.has(String(id))) return valid

    ids.add(String(id))
    valid.push({
      id: String(id),
      name: name.trim(),
      category: category.trim(),
      cost,
      price,
      shipping,
      fee,
      feeRate,
      stock,
      color: typeof product.color === 'string' && /^#[\da-f]{6}$/i.test(product.color) ? product.color : '#6259d9',
    })
    return valid
  }, [])
}

const readSales = () => {
  const stored = read('sellerfit-sales', [])
  if (!Array.isArray(stored)) return []

  return stored.filter(sale =>
    sale
    && typeof sale === 'object'
    && (typeof sale.id === 'string' || typeof sale.id === 'number')
    && (typeof sale.productId === 'string' || typeof sale.productId === 'number')
    && Number.isInteger(sale.quantity)
    && sale.quantity > 0
    && typeof sale.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(sale.date),
  ).map(sale=>({
    ...sale,
    id:String(sale.id),
    productId:String(sale.productId),
  }))
}

const blankProduct = () => ({
  name: '',
  category: '',
  cost: '',
  price: '',
  shipping: '',
  fee: '',
  feeRate: '0',
  stock: '',
  color: '#6259d9',
})

export default function App(){
  const [view,setView]=useState('dashboard')
  const [products,setProducts]=useState(readProducts)
  const [sales,setSales]=useState(readSales)
  const [period,setPeriod]=useState('2026-12')
  const [toast,setToast]=useState('')
  useEffect(()=>localStorage.setItem('sellerfit-products',JSON.stringify(products)),[products])
  useEffect(()=>localStorage.setItem('sellerfit-sales',JSON.stringify(sales)),[sales])
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(null),2500);return()=>clearTimeout(t)},[toast])
  const map=useMemo(()=>new Map(products.map(p=>[p.id,p])),[products])
  const metrics=useMemo(()=>sales.reduce((r,s)=>{const p=map.get(s.productId);if(!p)return r;r.revenue+=p.price*s.quantity;r.cost+=p.cost*s.quantity;r.shipping+=p.shipping*s.quantity;r.fee+=feeAtPrice(p)*s.quantity;return r},{revenue:0,cost:0,shipping:0,fee:0}),[sales,map])
  const net=metrics.revenue-metrics.cost-metrics.shipping-metrics.fee
  const monthly=useMemo(()=>{const r=new Map();sales.forEach(s=>{const p=map.get(s.productId);if(!p)return;const k=s.date.slice(0,7);const row=r.get(k)||{month:k+'월',매출:0,순이익:0};row.매출+=p.price*s.quantity;row.순이익+=profit(p)*s.quantity;r.set(k,row)});return [...r.values()].sort((a,b)=>a.month.localeCompare(b.month))},[sales,map])
  const productChart=useMemo(()=>products.map(p=>({name:p.name,순이익:sales.filter(s=>s.productId===p.id).reduce((n,s)=>n+profit(p)*s.quantity,0)})).sort((a,b)=>b.순이익-a.순이익),[products,sales])

  const notify=(message,type='success')=>setToast({message,type})
  const addProduct=p=>{setProducts(v=>[...v,{...p,id:'p'+Date.now()}]);notify('상품이 등록되었습니다')}
  const updateProduct=p=>{setProducts(v=>v.map(i=>i.id===p.id?p:i));notify('상품 정보가 수정되었습니다')}
  const deleteProduct=id=>{
    const product=products.find(item=>item.id===id)
    if(!product||!window.confirm(`"${product.name}" 상품과 연결된 판매 기록도 함께 삭제할까요?`))return
    setProducts(v=>v.filter(item=>item.id!==id))
    setSales(v=>v.filter(sale=>sale.productId!==id))
    notify('상품이 삭제되었습니다')
  }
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
      <nav className="side-nav" aria-label="주요 메뉴">{nav.map(([id,icon,label])=><button key={id} className={'nav-item '+(view===id?'active':'')} aria-label={label} aria-current={view===id?'page':undefined} onClick={()=>setView(id)}><NavIcon name={icon}/><span>{label}</span></button>)}</nav>
      <MarketToday/>
      <div className="sidebar-foot"><span className="avatar">고</span><div><strong>고서율</strong><small>판매자 계정</small></div><button className="profile-menu" aria-label="계정 메뉴">···</button></div>
    </aside>
    <main className="main-content">
      <header className="topbar">
        <div className="page-title"><p className="page-kicker"><span>SELLERFIT</span><span aria-hidden="true">/</span>{nav.find(n=>n[0]===view)?.[2]}</p><h1>{nav.find(n=>n[0]===view)?.[2]}</h1></div>
        <div className="top-actions"><label className="period-picker"><span>조회 기간</span><input type="month" value={period} onChange={e=>setPeriod(e.target.value)}/></label><button className="primary-button" onClick={()=>setView(view==='products'?'products':'sales')}><span>＋</span>{view==='sales'?'판매 기록 추가':'새 판매 기록'}</button></div>
      </header>
      {view==='dashboard'&&<Dashboard metrics={{...metrics,net}} monthly={monthly} productChart={productChart} products={products} sales={sales} onProducts={()=>setView('products')} onSales={()=>setView('sales')}/>}
      {view==='products'&&<Products products={products} onAdd={addProduct} onUpdate={updateProduct} onDelete={deleteProduct} onNotify={notify}/>}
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

function Products({products,onAdd,onUpdate,onDelete,onNotify}){
  const [form,setForm]=useState(blankProduct)
  const [editing,setEditing]=useState(null)
  const [query,setQuery]=useState('')
  const [categoryFilter,setCategoryFilter]=useState('')
  const [sortBy,setSortBy]=useState('profit-desc')
  const categories=[...new Set(products.map(product=>product.category))].sort((a,b)=>a.localeCompare(b,'ko'))

  const filteredProducts=useMemo(()=>{
    const search=query.trim().toLocaleLowerCase('ko-KR')
    const visible=products.filter(product=>{
      const matchesName=product.name.toLocaleLowerCase('ko-KR').includes(search)
      const matchesCategory=!categoryFilter||product.category===categoryFilter
      return matchesName&&matchesCategory
    })
    const comparators={
      'profit-desc':(a,b)=>profit(b)-profit(a),
      'profit-asc':(a,b)=>profit(a)-profit(b),
      'price-desc':(a,b)=>b.price-a.price,
      'price-asc':(a,b)=>a.price-b.price,
    }
    return visible.sort(comparators[sortBy]??((a,b)=>a.name.localeCompare(b.name,'ko')))
  },[products,query,categoryFilter,sortBy])
  const maxProfitMagnitude=Math.max(0,...filteredProducts.map(product=>Math.abs(profit(product))))
  const feeRateValue=form.feeRate===''?0:Number(form.feeRate)
  const previewReady=['cost','price','shipping','fee'].every(field=>form[field]!==''&&Number.isFinite(Number(form[field]))&&Number(form[field])>=0)
    &&Number(form.price)>0
    &&Number.isFinite(feeRateValue)
    &&feeRateValue>=0
    &&feeRateValue<100
  const previewProduct=previewReady?{
    cost:Number(form.cost),
    price:Number(form.price),
    shipping:Number(form.shipping),
    fee:Number(form.fee),
    feeRate:feeRateValue,
  }:null

  const submit=e=>{
    e.preventDefault()
    if(!form.name.trim())return onNotify('상품명을 입력해주세요.','error')
    if(!form.category)return onNotify('상품 카테고리를 선택해주세요.','error')

    const numericFields=['cost','price','shipping','fee','stock']
    if(numericFields.some(field=>form[field]===''||!Number.isFinite(Number(form[field]))||Number(form[field])<0)){
      return onNotify('원가, 판매 가격, 배송비, 수수료, 재고를 올바르게 입력해주세요.','error')
    }
    if(['cost','price','shipping','fee'].some(field=>!Number.isInteger(Number(form[field])))){
      return onNotify('금액은 원 단위 정수로 입력해주세요.','error')
    }
    if(!Number.isFinite(feeRateValue)||feeRateValue<0||feeRateValue>=100){
      return onNotify('판매 수수료율은 0% 이상 100% 미만으로 입력해주세요.','error')
    }
    if(Number(form.price)<=0)return onNotify('판매 가격은 0보다 큰 금액을 입력해주세요.','error')
    if(!Number.isInteger(Number(form.stock)))return onNotify('재고 수량은 정수로 입력해주세요.','error')

    const product={
      ...form,
      name:form.name.trim(),
      cost:Number(form.cost),
      price:Number(form.price),
      shipping:Number(form.shipping),
      fee:Number(form.fee),
      feeRate:feeRateValue,
      stock:Number(form.stock),
    }
    if(editing){
      onUpdate({...product,id:editing.id})
      setEditing(null)
    }else{
      onAdd(product)
    }
    setForm(blankProduct())
  }

  const edit=product=>{
    setEditing(product)
    setForm({...product,feeRate:String(product.feeRate??0)})
  }

  const cancelEdit=()=>{
    setEditing(null)
    setForm(blankProduct())
  }

  return <div className="workspace-grid">
    <section className="panel product-form-panel">
      <PanelHeader
        title={editing?'상품 정보 수정':'새 상품 등록'}
        subtitle={editing?'선택한 상품의 정보를 변경합니다.':'상품과 판매 비용, 재고를 함께 등록합니다.'}
      />
      <form className="product-form" onSubmit={submit} noValidate>
        <label className="field full">
          <span>상품명 <em>필수</em></span>
          <input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="예: 데일리 니트"/>
        </label>
        <label className="field full">
          <span>카테고리 <em>필수</em></span>
          <select required value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>
            <option value="">카테고리 선택</option>
            {form.category&&!productCategories.includes(form.category)&&<option value={form.category}>{form.category}</option>}
            {productCategories.map(item=><option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="field">
          <span>상품 원가 <em>필수</em></span>
          <input required type="number" min="0" step="1" value={form.cost} onChange={e=>setForm({...form,cost:e.target.value})} placeholder="0"/>
        </label>
        <label className="field">
          <span>판매 가격 <em>필수</em></span>
          <input required type="number" min="1" step="1" value={form.price} onChange={e=>setForm({...form,price:e.target.value})} placeholder="0"/>
        </label>
        <label className="field">
          <span>배송비 <em>필수</em></span>
          <input required type="number" min="0" step="1" value={form.shipping} onChange={e=>setForm({...form,shipping:e.target.value})} placeholder="0"/>
        </label>
        <label className="field">
          <span>고정 판매 수수료 <em>필수</em></span>
          <input required type="number" min="0" step="1" value={form.fee} onChange={e=>setForm({...form,fee:e.target.value})} placeholder="0"/>
        </label>
        <label className="field">
          <span>판매 수수료율 (미입력 시 0%)</span>
          <input type="number" min="0" max="99.99" step="0.01" value={form.feeRate} onChange={e=>setForm({...form,feeRate:e.target.value})} placeholder="0"/>
        </label>
        <label className="field full">
          <span>재고 수량 <em>필수</em></span>
          <input required type="number" min="0" step="1" value={form.stock} onChange={e=>setForm({...form,stock:e.target.value})} placeholder="0"/>
        </label>
        {previewReady&&profit(previewProduct)<0&&<p className="form-warning full">{Number(form.cost)>Number(form.price)?'상품 원가가 판매 가격보다 높습니다.':'입력한 비용이 판매 가격 이상이어서 손실이 예상됩니다.'} 비용을 확인해주세요.</p>}
        <div className="form-actions full">
          {editing&&<button type="button" className="secondary-button" onClick={cancelEdit}>취소</button>}
          <button className="primary-button" type="submit">{editing?'상품 수정하기':'상품 등록하기'}</button>
        </div>
      </form>
    </section>

    <section className="panel product-list-panel">
      <PanelHeader title="등록 상품" subtitle={`총 ${products.length}개 · 검색 결과 ${filteredProducts.length}개`}/>
      <div className="product-toolbar">
        <label className="product-search">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="상품명 검색" aria-label="상품명 검색"/>
        </label>
        <label className="product-filter">
          <span className="visually-hidden">카테고리 필터</span>
          <select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)} aria-label="카테고리 필터">
            <option value="">전체 카테고리</option>
            {categories.map(item=><option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="product-sort">
          <span className="visually-hidden">상품 정렬</span>
          <select value={sortBy} onChange={e=>setSortBy(e.target.value)} aria-label="상품 정렬">
            <option value="profit-desc">순이익 높은순</option>
            <option value="profit-asc">순이익 낮은순</option>
            <option value="price-desc">판매가 높은순</option>
            <option value="price-asc">판매가 낮은순</option>
            <option value="name">상품명순</option>
          </select>
        </label>
      </div>
      {filteredProducts.length
        ? <div className="table-wrap product-table-wrap">
          <table className="product-list-table">
            <thead><tr><th>상품명</th><th>원가</th><th>판매 가격</th><th>예상 순이익</th><th>수익률</th><th>재고</th><th><span className="visually-hidden">관리</span></th></tr></thead>
            <tbody>{filteredProducts.map(product=><tr key={product.id}>
              <td><div className="table-product"><span className="product-dot" style={{background:product.color}}>{product.name[0]}</span><div><strong>{product.name}</strong><small>{product.category}</small></div></div></td>
              <td>{money(product.cost)}</td>
              <td>{money(product.price)}</td>
              <td className={profit(product)>=0?'profit-value':'loss-value'}>
                <div className="profit-cell">
                  <strong>{money(profit(product))}</strong>
                  <span className="profit-mini-track"><i className={profit(product)<0?'negative':''} style={{width:`${maxProfitMagnitude?Math.abs(profit(product))/maxProfitMagnitude*100:0}%`}}/></span>
                  <small className={`profit-status ${profitStatus(product).kind}`}>{profitStatus(product).label}</small>
                </div>
              </td>
              <td><span className={`margin-badge ${profitStatus(product).kind}`}>{margin(product).toFixed(1)}%</span></td>
              <td><span className={product.stock<=10?'stock-low':'stock-ok'}>{product.stock}개</span></td>
              <td><div className="row-actions"><button type="button" onClick={()=>edit(product)}>수정</button><button type="button" className="danger" onClick={()=>onDelete(product.id)}>삭제</button></div></td>
            </tr>)}</tbody>
          </table>
          <p className="table-scroll-hint">표를 좌우로 밀어 모든 상품 정보를 확인할 수 있습니다.</p>
        </div>
        : products.length
          ? <EmptyState title="검색 결과가 없습니다" description="검색어나 카테고리 필터를 변경해보세요." actionLabel="필터 초기화" onAction={()=>{setQuery('');setCategoryFilter('')}}/>
          : <EmptyState title="등록된 상품이 없습니다" description="왼쪽에서 첫 상품을 등록하면 이곳에 표시됩니다."/>}
    </section>
  </div>
}

function Sales({sales,products,map,onAdd,onDelete,onExport}){
  const [productId,setProductId]=useState(products[0]?.id||''),[quantity,setQuantity]=useState(1),[date,setDate]=useState(new Date().toISOString().slice(0,10))
  const submit=e=>{e.preventDefault();onAdd({productId,quantity:Number(quantity),date})}
  return <div className="workspace-grid sales-grid"><section className="panel sale-form-panel"><PanelHeader title="판매 기록 등록" subtitle="수량과 판매일을 입력하세요."/><form className="product-form" onSubmit={submit}><label className="field full"><span>판매 상품</span><select value={productId} onChange={e=>setProductId(e.target.value)}>{products.map(p=><option key={p.id} value={p.id}>{p.name} · 재고 {p.stock}개</option>)}</select></label><label className="field full"><span>판매 수량</span><input type="number" min="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label><label className="field full"><span>판매 날짜</span><input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><button className="primary-button full" type="submit">판매 기록 등록</button></form></section>
  <section className="panel sales-table-panel"><PanelHeader title="전체 판매 기록" subtitle={`총 ${sales.length}건`} action={<button className="secondary-button" onClick={onExport}>CSV 내보내기</button>}/><div className="table-wrap"><table><thead><tr><th>판매일</th><th>상품</th><th>수량</th><th>매출</th><th>순이익</th><th></th></tr></thead><tbody>{[...sales].reverse().map(s=>{const p=map.get(s.productId);if(!p)return null;return <tr key={s.id}><td>{s.date}</td><td><strong>{p.name}</strong></td><td>{s.quantity}개</td><td>{money(p.price*s.quantity)}</td><td className="profit-value">{money(profit(p)*s.quantity)}</td><td><button className="danger-link" onClick={()=>onDelete(s)}>삭제</button></td></tr>})}</tbody></table>{!sales.length&&<EmptyState title="판매 기록이 없습니다" description="판매 내역을 등록하면 매출과 순이익을 집계합니다."/>}</div></section></div>
}

function Calculator({products}){
  const [id,setId]=useState(products[0]?.id||''),[target,setTarget]=useState('35')
  const p=products.find(x=>x.id===id)
  const targetNumber=Number(target)
  const validTarget=target!==''&&Number.isFinite(targetNumber)&&targetNumber>=0&&targetNumber<100
  const targetPrice=p&&validTarget?priceForTargetMargin(p,targetNumber):null
  const currentProfit=p?profit(p):0
  const targetProfit=p&&targetPrice!==null?profit(p,targetPrice):0
  const priceGap=p&&targetPrice!==null?targetPrice-p.price:0
  const profitGap=targetProfit-currentProfit
  return <div className="calculator-layout">
    <section className="panel calculator-panel">
      <PanelHeader title="상품 수익 계산" subtitle="판매 과정에서 입력한 비용을 반영한 예상 금액입니다."/>
      <label className="field full calculator-select">
        <span>분석할 상품</span>
        <select value={id} onChange={e=>setId(e.target.value)}>{products.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </label>
      {p?<>
        <div className="calculation-list">
          <div><span>판매 가격</span><b>{money(p.price)}</b></div>
          <div><span>상품 원가</span><b>- {money(p.cost)}</b></div>
          <div><span>배송비</span><b>- {money(p.shipping)}</b></div>
          <div><span>고정 판매 수수료</span><b>- {money(p.fee)}</b></div>
          <div><span>판매 수수료율 ({p.feeRate}%)</span><b>- {money(p.price*p.feeRate/100)}</b></div>
          <div className="calculation-total"><span>예상 순이익</span><b className={currentProfit<0?'negative-text':''}>{money(currentProfit)}</b></div>
        </div>
        <div className={`margin-result ${currentProfit<0?'negative-result':''}`}>
          <span>예상 수익률</span><strong>{margin(p).toFixed(1)}%</strong>
          <div className="margin-track"><span style={{width:`${Math.max(0,Math.min(100,margin(p)))}%`}}/></div>
        </div>
        {currentProfit<0&&<p className="calculation-warning">현재 입력한 비용 기준으로 손실이 예상됩니다.</p>}
        <p className="estimate-note">결제·정산 금액이 아닌, 입력한 비용을 기준으로 계산한 예상치입니다.</p>
      </>:<EmptyState title="상품을 먼저 등록해주세요" description="상품을 등록하면 순이익과 수익률을 계산합니다."/>}
    </section>
    <section className="panel target-panel">
      <PanelHeader title="목표 수익률 판매가" subtitle="비례 수수료를 반영해 목표 수익률에 필요한 가격을 계산합니다."/>
      {p?<>
        <label className="target-input">
          <span>목표 수익률</span>
          <div><input type="number" min="0" max="99.99" step="0.1" value={target} onChange={e=>setTarget(e.target.value)}/><b>%</b></div>
        </label>
        {targetPrice!==null
          ? <>
            <div className="target-result">
              <span>권장 판매가</span>
              <strong>{money(targetPrice)}</strong>
              <p className={priceGap>=0?'positive':''}>{priceGap===0?'현재 판매가와 같습니다.':priceGap>0?`${money(priceGap)} 인상 권장`:`${money(Math.abs(priceGap))} 낮춰도 목표 달성`}</p>
            </div>
            <div className="target-compare">
              <div><span>현재 판매가</span><strong>{money(p.price)}</strong></div>
              <div><span>권장 판매가</span><strong>{money(targetPrice)}</strong></div>
              <div><span>현재 예상 순이익</span><strong className={currentProfit<0?'negative-text':''}>{money(currentProfit)}</strong></div>
              <div><span>권장가 예상 순이익</span><strong className={targetProfit<0?'negative-text':''}>{money(targetProfit)}</strong></div>
            </div>
            <p className={`target-profit-difference ${profitGap>=0?'positive':''}`}>현재 대비 예상 순이익 {profitGap>=0?'+':''}{money(profitGap)}</p>
          </>
          : <p className="target-error" role="alert">{validTarget?'목표 수익률과 수수료율의 합이 100% 미만이어야 계산할 수 있습니다.':'목표 수익률을 0% 이상 100% 미만으로 입력해주세요.'}</p>}
        <p className="estimate-note">예상 수익은 실제 결제·정산 금액과 다를 수 있습니다.</p>
      </>:<EmptyState title="상품을 먼저 등록해주세요" description="상품을 등록하면 목표 판매가를 계산할 수 있습니다."/>}
    </section>
  </div>
}
