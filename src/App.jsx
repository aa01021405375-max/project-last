import { useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { feeAtPrice, margin, priceForTargetMargin, profit } from './finance.js'
import { applySaleInventory } from './inventory.js'
import { analyzeInsights, calculateBreakEven, monthlyPerformance } from './insights.js'
import { toCsv, validateBackup } from './backup.js'
import { writeJsonEntries } from './storage.js'
import { compressProductImage, normalizeProductImage } from './product-image.js'
import { buildMonthGrid, summarizeSalesByDate } from './sales-calendar.js'
import dailyEcoBagPhoto from './assets/products/daily-eco-bag.jpg'
import ceramicMugPhoto from './assets/products/ceramic-mug.jpg'
import wirelessKeyboardPhoto from './assets/products/wireless-keyboard.jpg'
import linenShirtPhoto from './assets/products/linen-shirt.jpg'

const productCategories = ['패션', '리빙', '테크', '뷰티', '기타']
const referenceProductPhotos = {
  '데일리 에코백': dailyEcoBagPhoto,
  '세라믹 머그': ceramicMugPhoto,
  '무선 키보드': wirelessKeyboardPhoto,
  '린넨 셔츠': linenShirtPhoto,
}
const referenceProductPhoto = product => referenceProductPhotos[product.name] || ''
const defaultProductPhoto = '/product-placeholder.svg'
const productPhoto = product => product.image || referenceProductPhoto(product) || defaultProductPhoto
const productPhotoAlt = product => product.image
  ? `${product.name} 사진`
  : referenceProductPhoto(product)
    ? `${product.name} 참고 이미지`
    : `${product.name} 기본 이미지`
const money = n => `${Math.round(n).toLocaleString('ko-KR')}원`
const downloadFile = (name,content,type) => {
  const url=URL.createObjectURL(new Blob([content],{type}))
  const link=document.createElement('a')
  link.href=url
  link.download=name
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}
const compactMoney = value => {
  const amount=Number(value)
  const absoluteAmount=Math.abs(amount)
  if(absoluteAmount>=10000)return `${(amount/10000).toLocaleString('ko-KR',{maximumFractionDigits:1})}만`
  if(absoluteAmount>=1000)return `${(amount/1000).toLocaleString('ko-KR',{maximumFractionDigits:1})}천`
  return Math.round(amount).toLocaleString('ko-KR')
}
const productChartHeight=count=>Math.min(560,Math.max(300,count*42+70))
const chartTick={fill:'#A5B1AA',fontSize:12,fontWeight:500}
const chartTooltipProps={
  contentStyle:{backgroundColor:'#242C28',border:'1px solid #35413B',borderRadius:10,boxShadow:'0 8px 24px rgb(0 0 0 / 24%)',fontSize:12},
  labelStyle:{color:'#F3F5F4',fontWeight:700,marginBottom:4},
  itemStyle:{color:'#A5B1AA',padding:'2px 0'},
}
const storageReadErrors=new Set()
const storageLabels={
  'sellerfit-products':'상품',
  'sellerfit-sales':'판매 기록',
  'sellerfit-goals':'판매 목표',
  'sellerfit-inventory-history':'재고 변경 내역',
  'sellerfit-stock-alert-threshold':'재고 알림 기준',
}
const stockAlertStorageKey = 'sellerfit-stock-alert-threshold'
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback }
  catch { storageReadErrors.add(key); return fallback }
}
const dateString = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
const isValidDate = value => {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false
  const [year,month,day]=value.split('-').map(Number)
  return dateString(new Date(year,month-1,day))===value
}
const monthRange = (offset=0) => {
  const now=new Date()
  const start=new Date(now.getFullYear(),now.getMonth()+offset,1)
  const end=new Date(start.getFullYear(),start.getMonth()+1,0)
  return {start:dateString(start),end:dateString(end)}
}
const today = () => dateString(new Date())
const profitStatus = product => {
  const rate = margin(product)
  if (profit(product) < 0) return { kind: 'loss', label: '손실 예상' }
  if (rate >= 30) return { kind: 'high', label: '고수익' }
  if (rate < 10) return { kind: 'low', label: '저수익' }
  return { kind: 'healthy', label: '양호' }
}
const saleValues = (sale,product) => ({
  price:Number.isFinite(sale.unitPrice)?sale.unitPrice:product.price,
  cost:Number.isFinite(sale.unitCost)?sale.unitCost:product.cost,
  shipping:Number.isFinite(sale.unitShipping)?sale.unitShipping:product.shipping,
  fee:Number.isFinite(sale.unitFee)?sale.unitFee:product.fee,
  feeRate:Number.isFinite(sale.unitFeeRate)?sale.unitFeeRate:product.feeRate??0,
})
const saleProfit = (sale,product) => {
  const values=saleValues(sale,product)
  return profit(values,values.price)
}
const snapshotSaleCosts = product => ({
  unitPrice:product.price,
  unitCost:product.cost,
  unitShipping:product.shipping,
  unitFee:product.fee,
  unitFeeRate:product.feeRate??0,
})
const snapshotSaleValues = values => ({
  unitPrice:values.price,
  unitCost:values.cost,
  unitShipping:values.shipping,
  unitFee:values.fee,
  unitFeeRate:values.feeRate,
})
const readProducts = () => {
  const stored = read('sellerfit-products', [])
  if (!Array.isArray(stored)) {
    storageReadErrors.add('sellerfit-products')
    return []
  }

  const ids = new Set()
  let invalid=false
  const result=stored.reduce((valid, product) => {
    const reject=()=>{invalid=true;return valid}
    if (!product || typeof product !== 'object') return reject()
    const { id, name, category, cost, price, shipping, fee, stock } = product
    const feeRate = product.feeRate ?? 0
    const numericValues = [cost, price, shipping, fee, feeRate, stock]
    if ((typeof id !== 'string' && typeof id !== 'number') || !String(id).trim()) return reject()
    if (typeof name !== 'string' || !name.trim() || typeof category !== 'string' || !category.trim()) return reject()
    if (!numericValues.every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0)) return reject()
    if (price <= 0 || feeRate >= 100 || !Number.isInteger(stock) || ids.has(String(id))) return reject()
    if(product.minStock!==undefined&&(!Number.isInteger(product.minStock)||product.minStock<0))invalid=true

    ids.add(String(id))
    valid.push({
      id: String(id),
      name: name.trim(),
      category: category.trim(),
      description: typeof product.description === 'string' ? product.description.slice(0, 500) : '',
      image: normalizeProductImage(product.image),
      cost,
      price,
      shipping,
      fee,
      feeRate,
      stock,
      minStock: Number.isInteger(product.minStock) && product.minStock >= 0 ? product.minStock : 10,
      createdAt: typeof product.createdAt === 'string' && Number.isFinite(Date.parse(product.createdAt)) ? product.createdAt : '',
      color: typeof product.color === 'string' && /^#[\da-f]{6}$/i.test(product.color) ? product.color : '#20C997',
    })
    return valid
  }, [])
  if(invalid)storageReadErrors.add('sellerfit-products')
  return result
}

const readSales = products => {
  const stored = read('sellerfit-sales', [])
  if (!Array.isArray(stored)) {
    storageReadErrors.add('sellerfit-sales')
    return []
  }

  const productIds=new Set(products.map(product=>product.id))
  const snapshotFields=['unitPrice','unitCost','unitShipping','unitFee','unitFeeRate']
  const valid=stored.filter(sale =>
    sale
    && typeof sale === 'object'
    && (typeof sale.id === 'string' || typeof sale.id === 'number')
    && (typeof sale.productId === 'string' || typeof sale.productId === 'number')
    && Number.isInteger(sale.quantity)
    && sale.quantity > 0
    && typeof sale.date === 'string'
    && isValidDate(sale.date)
    && productIds.has(String(sale.productId))
    && snapshotFields.every(field=>sale[field]===undefined||(typeof sale[field]==='number'&&Number.isFinite(sale[field])&&sale[field]>=0))
    && (sale.unitPrice===undefined||sale.unitPrice>0)
    && (sale.unitFeeRate===undefined||sale.unitFeeRate<100),
  )
  if(valid.length!==stored.length)storageReadErrors.add('sellerfit-sales')
  return valid.map(sale=>({
    ...sale,
    id:String(sale.id),
    productId:String(sale.productId),
  }))
}

const readGoals = () => {
  const stored = read('sellerfit-goals', {})
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    storageReadErrors.add('sellerfit-goals')
    return { revenue: 0, netProfit: 0 }
  }
  if(Object.keys(stored).length&&(!Number.isSafeInteger(stored.revenue)||stored.revenue<0||!Number.isSafeInteger(stored.netProfit)||stored.netProfit<0))storageReadErrors.add('sellerfit-goals')
  return {
    revenue: Number.isSafeInteger(stored.revenue) && stored.revenue >= 0 ? stored.revenue : 0,
    netProfit: Number.isSafeInteger(stored.netProfit) && stored.netProfit >= 0 ? stored.netProfit : 0,
  }
}

const readStockAlertThreshold = () => {
  const stored = read(stockAlertStorageKey, 10)
  if (!Number.isSafeInteger(stored) || stored < 0) {
    storageReadErrors.add(stockAlertStorageKey)
    return 10
  }
  return stored
}

const readInventoryHistory = () => {
  const stored = read('sellerfit-inventory-history', [])
  if (!Array.isArray(stored)) {
    storageReadErrors.add('sellerfit-inventory-history')
    return []
  }
  const valid=stored.filter(event =>
    event
    && typeof event === 'object'
    && typeof event.id === 'string'
    && typeof event.productId === 'string'
    && typeof event.productName === 'string'
    && typeof event.action === 'string'
    && Number.isInteger(event.delta)
    && typeof event.createdAt === 'string'
    && Number.isFinite(Date.parse(event.createdAt)),
  )
  if(valid.length!==stored.length)storageReadErrors.add('sellerfit-inventory-history')
  return valid.slice(-500)
}

const inventoryChanges = (before,after,action) => {
  const beforeMap=new Map(before.map(product=>[product.id,product]))
  const afterMap=new Map(after.map(product=>[product.id,product]))
  const changes=[]
  before.forEach(product=>{
    if(!afterMap.has(product.id)&&product.stock>0)changes.push({productId:product.id,productName:product.name,delta:-product.stock})
  })
  after.forEach(product=>{
    const previous=beforeMap.get(product.id)
    const delta=product.stock-(previous?.stock??0)
    if(delta)changes.push({productId:product.id,productName:product.name,delta})
  })
  const createdAt=new Date().toISOString()
  return changes.map((change,index)=>({...change,id:`i${Date.now()}-${index}-${Math.random().toString(36).slice(2,7)}`,action,createdAt}))
}

const blankProduct = () => ({
  name: '',
  category: '',
  description: '',
  image: '',
  cost: '',
  price: '',
  shipping: '',
  fee: '',
  feeRate: '0',
  stock: '',
  minStock: '10',
  color: '#20C997',
})

const groupedInput = value => String(value ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')

function MoneyInput({value,onChange,...props}){
  return <input
    {...props}
    type="text"
    inputMode="numeric"
    value={groupedInput(value)}
    onChange={event=>onChange(event.target.value.replace(/[^\d]/g,''))}
  />
}

export default function App(){
  const [view,setView]=useState('dashboard')
  const [mobileMenuOpen,setMobileMenuOpen]=useState(false)
  const [products,setProducts]=useState(readProducts)
  const [sales,setSales]=useState(()=>readSales(products))
  const [goals,setGoals]=useState(readGoals)
  const [stockAlertThreshold,setStockAlertThreshold]=useState(readStockAlertThreshold)
  const [inventoryHistory,setInventoryHistory]=useState(readInventoryHistory)
  const [dateRange,setDateRange]=useState(()=>({...monthRange(),mode:'this-month'}))
  const [toast,setToast]=useState(()=>{
    if(!storageReadErrors.size)return ''
    const labels=[...storageReadErrors].map(key=>storageLabels[key]??'저장 데이터').join(', ')
    return {message:`${labels} 일부를 읽지 못해 올바른 항목만 표시합니다. 백업 파일이 있다면 복원해주세요.`,type:'error'}
  })
  const notify=(message,type='success')=>setToast({message,type})
  const [productStockFilter,setProductStockFilter]=useState('')
  const [monthKeys]=useState(()=>{
    const now=new Date()
    return {
      current:dateString(now).slice(0,7),
      previous:dateString(new Date(now.getFullYear(),now.getMonth()-1,1)).slice(0,7),
    }
  })
  const [analysisDate]=useState(()=>new Date())
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(null),2500);return()=>clearTimeout(t)},[toast])
  const map=useMemo(()=>new Map(products.map(p=>[p.id,p])),[products])
  const currentMonth=monthKeys.current
  const previousMonth=monthKeys.previous
  const monthPerformance=useMemo(()=>monthlyPerformance(sales,map,currentMonth),[sales,map,currentMonth])
  const previousMonthPerformance=useMemo(()=>monthlyPerformance(sales,map,previousMonth),[sales,map,previousMonth])
  const insights=useMemo(()=>analyzeInsights(products,sales,analysisDate,goals),[products,sales,analysisDate,goals])
  const dateRangeValid=dateRange.mode==='all'||Boolean(dateRange.start&&dateRange.end&&dateRange.start<=dateRange.end)
  const periodSales=useMemo(()=>{
    if(!dateRangeValid)return []
    if(dateRange.mode==='all')return sales
    return sales.filter(sale=>sale.date>=dateRange.start&&sale.date<=dateRange.end)
  },[sales,dateRange,dateRangeValid])
  const metrics=useMemo(()=>periodSales.reduce((r,s)=>{
    const p=map.get(s.productId)
    if(!p)return r
    const values=saleValues(s,p)
    r.revenue+=values.price*s.quantity
    r.quantity+=s.quantity
    r.cost+=values.cost*s.quantity
    r.shipping+=values.shipping*s.quantity
    r.fee+=feeAtPrice(values,values.price)*s.quantity
    return r
  },{revenue:0,quantity:0,cost:0,shipping:0,fee:0}),[periodSales,map])
  const net=metrics.revenue-metrics.cost-metrics.shipping-metrics.fee
  const monthly=useMemo(()=>{
    const result=new Map()
    periodSales.forEach(sale=>{
      const product=map.get(sale.productId)
      if(!product)return
      const values=saleValues(sale,product)
      const key=sale.date.slice(0,7)
      const row=result.get(key)||{month:key,매출:0,순이익:0}
      row.매출+=values.price*sale.quantity
      row.순이익+=saleProfit(sale,product)*sale.quantity
      result.set(key,row)
    })
    return [...result.values()].sort((a,b)=>a.month.localeCompare(b.month))
  },[periodSales,map])
  const productStats=useMemo(()=>products.map(product=>{
    const productSales=periodSales.filter(sale=>sale.productId===product.id)
    return {
      id:product.id,
      name:product.name,
      판매량:productSales.reduce((total,sale)=>total+sale.quantity,0),
      순이익:productSales.reduce((total,sale)=>total+saleProfit(sale,product)*sale.quantity,0),
    }
  }).filter(product=>product.판매량>0),[products,periodSales])
  const quantityChart=useMemo(()=>productStats.map(({id,name,판매량})=>({id,name,판매량})).sort((a,b)=>b.판매량-a.판매량),[productStats])
  const productChart=useMemo(()=>productStats.map(({id,name,순이익})=>({id,name,순이익})).sort((a,b)=>b.순이익-a.순이익),[productStats])

  const persistData=(nextProducts,nextSales,nextGoals=goals,nextHistory=inventoryHistory,nextStockThreshold=stockAlertThreshold,includeStockThreshold=false)=>{
    const next={
      'sellerfit-products':nextProducts,
      'sellerfit-sales':nextSales,
      'sellerfit-goals':nextGoals,
      'sellerfit-inventory-history':nextHistory.slice(-500),
    }
    if(includeStockThreshold)next[stockAlertStorageKey]=nextStockThreshold
    const result=writeJsonEntries(localStorage,Object.entries(next))
    if(!result.ok){
      notify(result.rollbackFailed
        ?'저장에 실패했고 기존 데이터를 복구하지 못했습니다. 브라우저 저장 공간을 확인하고 백업을 보관해주세요.'
        :'데이터를 브라우저에 저장하지 못했습니다. 저장 공간을 확인해주세요.','error')
      return false
    }
    setProducts(nextProducts)
    setSales(nextSales)
    setGoals(nextGoals)
    setInventoryHistory(nextHistory.slice(-500))
    if(includeStockThreshold)setStockAlertThreshold(nextStockThreshold)
    return true
  }
  const persistProducts=(nextProducts,nextHistory=inventoryHistory)=>persistData(nextProducts,sales,goals,nextHistory)
  const saveGoals=nextGoals=>{
    if(!persistData(products,sales,nextGoals,inventoryHistory))return false
    notify('이번 달 판매 목표가 저장되었습니다.')
    return true
  }
  const saveStockAlertThreshold=nextThreshold=>{
    if(!Number.isSafeInteger(nextThreshold)||nextThreshold<0){
      notify('재고 알림 기준은 0 이상의 정수로 입력해주세요.','error')
      return false
    }
    const result=writeJsonEntries(localStorage,[[stockAlertStorageKey,nextThreshold]])
    if(!result.ok){
      notify('재고 알림 기준을 저장하지 못했습니다. 브라우저 저장 공간을 확인해주세요.','error')
      return false
    }
    setStockAlertThreshold(nextThreshold)
    notify('재고 알림 기준을 저장했습니다.')
    return true
  }
  const restoreBackup=input=>{
    try{
      const restored=validateBackup(input,{products,sales,goals,inventoryHistory,stockAlertThreshold})
      if(!persistData(restored.products,restored.sales,restored.goals,restored.inventoryHistory,restored.stockAlertThreshold,true))return false
      notify('백업 데이터를 복원했습니다.')
      return true
    }catch(error){
      notify(error instanceof Error?error.message:'백업 파일을 확인해주세요.','error')
      return false
    }
  }
  const choosePeriod=mode=>{
    if(mode==='all'){setDateRange({mode,start:'',end:''});return}
    if(mode==='custom'){setDateRange(current=>({...current,mode}));return}
    setDateRange({...monthRange(mode==='last-month'?-1:0),mode})
  }
  const changeDateRange=(key,value)=>setDateRange(current=>({...current,mode:'custom',[key]:value}))
  const showLowStock=()=>{
    setProductStockFilter('alert-low')
    setView('products')
  }
  const showProducts=()=>{
    setProductStockFilter('')
    setView('products')
  }
  const addProduct=p=>{
    const nextProducts=[...products,{...p,id:'p'+Date.now(),createdAt:new Date().toISOString()}]
    const nextHistory=[...inventoryHistory,...inventoryChanges(products,nextProducts,'상품 등록')]
    if(!persistProducts(nextProducts,nextHistory))return false
    notify('상품이 등록되었습니다')
    return true
  }
  const updateProduct=p=>{
    const nextProducts=products.map(item=>item.id===p.id?p:item)
    const nextHistory=[...inventoryHistory,...inventoryChanges(products,nextProducts,'상품 정보 수정')]
    if(!persistProducts(nextProducts,nextHistory))return false
    notify('상품 정보가 수정되었습니다')
    return true
  }
  const deleteProduct=id=>{
    const product=products.find(item=>item.id===id)
    if(!product||!window.confirm(`"${product.name}" 상품과 연결된 판매 기록도 함께 삭제할까요?`))return
    const nextProducts=products.filter(item=>item.id!==id)
    const nextSales=sales.filter(sale=>sale.productId!==id)
    const nextHistory=[...inventoryHistory,...inventoryChanges(products,nextProducts,'상품 삭제')]
    if(!persistData(nextProducts,nextSales,goals,nextHistory))return
    notify('상품이 삭제되었습니다')
  }
  const inventoryFailure=result=>{
    if(result.reason==='insufficient-stock')notify(`재고가 부족합니다 (판매 가능 ${result.available}개)`,'error')
    else if(result.reason==='missing-product')notify('판매 상품 정보를 찾을 수 없습니다.','error')
    else notify('판매 수량을 올바르게 입력해주세요.','error')
  }
  const addSale=s=>{
    const product=map.get(s.productId)
    if(!product){notify('판매 상품을 선택해주세요.','error');return false}
    if(!Number.isInteger(s.quantity)||s.quantity<1){notify('판매 수량은 1개 이상의 정수로 입력해주세요.','error');return false}
    if(!isValidDate(s.date)){notify('판매 날짜를 확인해주세요.','error');return false}
    const result=applySaleInventory(products,null,s)
    if(!result.ok){inventoryFailure(result);return false}
    const nextSales=[...sales,{...s,id:'s'+Date.now(),...snapshotSaleCosts(product)}]
    const nextHistory=[...inventoryHistory,...inventoryChanges(products,result.products,'판매 기록 등록')]
    if(!persistData(result.products,nextSales,goals,nextHistory))return false
    notify('판매 기록이 등록되었습니다')
    return true
  }
  const updateSale=s=>{
    const previous=sales.find(sale=>sale.id===s.id)
    const product=map.get(s.productId)
    if(!previous){notify('수정할 판매 기록을 찾을 수 없습니다.','error');return false}
    if(!product){notify('판매 상품을 선택해주세요.','error');return false}
    if(!Number.isInteger(s.quantity)||s.quantity<1){notify('판매 수량은 1개 이상의 정수로 입력해주세요.','error');return false}
    if(!isValidDate(s.date)){notify('판매 날짜를 확인해주세요.','error');return false}
    const result=applySaleInventory(products,previous,s)
    if(!result.ok){inventoryFailure(result);return false}
    const previousProduct=map.get(previous.productId)
    const costs=previous.productId===s.productId&&previousProduct
      ?snapshotSaleValues(saleValues(previous,previousProduct))
      :snapshotSaleCosts(product)
    const nextSales=sales.map(sale=>sale.id===s.id?{...s,...costs}:sale)
    const nextHistory=[...inventoryHistory,...inventoryChanges(products,result.products,'판매 기록 수정')]
    if(!persistData(result.products,nextSales,goals,nextHistory))return false
    notify('판매 기록이 수정되었습니다')
    return true
  }
  const deleteSale=s=>{
    const previous=sales.find(sale=>sale.id===s.id)
    if(!previous){notify('삭제할 판매 기록을 찾을 수 없습니다.','error');return false}
    if(!window.confirm('이 판매 기록을 삭제하고 해당 수량을 재고에 복구할까요?'))return false
    const result=applySaleInventory(products,previous,null)
    if(!result.ok){inventoryFailure(result);return false}
    const nextSales=sales.filter(sale=>sale.id!==s.id)
    const nextHistory=[...inventoryHistory,...inventoryChanges(products,result.products,'판매 기록 삭제')]
    if(!persistData(result.products,nextSales,goals,nextHistory))return false
    notify('판매 기록이 삭제되었습니다')
    return true
  }
  const exportCsv=()=>{
    const rows=[['날짜','상품명','수량','매출','순이익'],...periodSales.map(sale=>{
      const product=map.get(sale.productId)
      return product?[sale.date,product.name,sale.quantity,saleValues(sale,product).price*sale.quantity,saleProfit(sale,product)*sale.quantity]:[]
    })]
    downloadFile('sellerfit-sales.csv',toCsv(rows),'text/csv;charset=utf-8')
  }

  const nav=[
    ['dashboard','dashboard','대시보드'],['products','products','상품 관리'],['sales','sales','판매 기록'],['calculator','calculator','수익 계산기'],['data','data','데이터 백업'],['premium','premium','SELLERFIT PRO'],
  ]
  return <div className="app-shell">
    <aside className={`sidebar${mobileMenuOpen?' mobile-open':''}`}>
      <button className="logo" onClick={()=>{setProductStockFilter('');setView('dashboard')}} aria-label="SELLERFIT 대시보드로 이동"><span className="logo-mark"><i/><i/><i/></span><span>SELLERFIT</span></button>
      <p className="nav-caption">작업 공간</p>
      <nav id="primary-navigation" className="side-nav" aria-label="주요 메뉴">{nav.map(([id,icon,label])=><button key={id} className={'nav-item '+(view===id?'active':'')} aria-label={label} aria-current={view===id?'page':undefined} onClick={()=>{setView(id);if(id==='products')setProductStockFilter('');setMobileMenuOpen(false)}}><NavIcon name={icon}/><span>{label}</span></button>)}</nav>
      <MarketToday/>
      <div className="sidebar-foot"><span className="avatar">고</span><div><strong>고서율</strong><small>판매자 계정</small></div></div>
    </aside>
    <main className="main-content">
      <header className="topbar">
        <div className="page-title"><p className="page-kicker"><span>SELLERFIT</span><span aria-hidden="true">/</span>{nav.find(n=>n[0]===view)?.[2]}</p><h1>{nav.find(n=>n[0]===view)?.[2]}</h1></div>
        <div className="top-actions">
          <button type="button" className="mobile-menu-toggle secondary-button" aria-expanded={mobileMenuOpen} aria-controls="primary-navigation" onClick={()=>setMobileMenuOpen(open=>!open)}>{mobileMenuOpen?'메뉴 닫기':'메뉴'}</button>
          <label className="period-picker">
            <span>조회 기간</span>
            <select value={dateRange.mode} onChange={e=>choosePeriod(e.target.value)} aria-label="조회 기간">
              <option value="this-month">이번 달</option>
              <option value="last-month">지난달</option>
              <option value="custom">직접 선택</option>
              <option value="all">전체 기간</option>
            </select>
          </label>
          {dateRange.mode==='custom'&&<div className="date-range-picker">
            <label><span>시작일</span><input type="date" value={dateRange.start} onChange={e=>changeDateRange('start',e.target.value)}/></label>
            <span aria-hidden="true">~</span>
            <label><span>종료일</span><input type="date" value={dateRange.end} onChange={e=>changeDateRange('end',e.target.value)}/></label>
          </div>}
          <button className="primary-button" onClick={()=>setView('sales')}><span>＋</span>{view==='sales'?'판매 기록 추가':'새 판매 기록'}</button>
        </div>
      </header>
      {!dateRangeValid&&<p className="period-error" role="alert">시작일과 종료일을 확인해주세요. 시작일은 종료일보다 늦을 수 없습니다.</p>}
      <div hidden={view!=='dashboard'} className={view==='dashboard'?'page-enter':''}><Dashboard metrics={{...metrics,net}} monthly={monthly} productChart={productChart} quantityChart={quantityChart} products={products} sales={sales} map={map} dateRangeValid={dateRangeValid} insights={insights} goals={goals} stockAlertThreshold={stockAlertThreshold} monthPerformance={monthPerformance} previousMonthPerformance={previousMonthPerformance} onSaveGoals={saveGoals} onSaveStockAlertThreshold={saveStockAlertThreshold} onProducts={showProducts} onLowStock={showLowStock} onSales={()=>setView('sales')}/></div>
      <div hidden={view!=='products'} className={view==='products'?'page-enter':''}><Products products={products} sales={sales} stockFilter={productStockFilter} stockAlertThreshold={stockAlertThreshold} onStockFilterChange={setProductStockFilter} onAdd={addProduct} onUpdate={updateProduct} onDelete={deleteProduct} onNotify={notify}/></div>
      <div hidden={view!=='sales'} className={view==='sales'?'page-enter':''}><Sales sales={periodSales} totalSales={sales.length} products={products} map={map} dateRangeValid={dateRangeValid} onAdd={addSale} onUpdate={updateSale} onDelete={deleteSale} onExport={exportCsv}/></div>
      <div hidden={view!=='calculator'} className={view==='calculator'?'page-enter':''}><Calculator products={products}/></div>
      <div hidden={view!=='data'} className={view==='data'?'page-enter':''}><DataManagement products={products} sales={sales} map={map} goals={goals} inventoryHistory={inventoryHistory} stockAlertThreshold={stockAlertThreshold} onRestore={restoreBackup} onNotify={notify}/></div>
      <div hidden={view!=='premium'} className={view==='premium'?'page-enter':''}><PremiumOverview/></div>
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
    data:<><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></>,
    premium:<><path d="m12 3 2.6 5.3 5.9.9-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.2 5.9-.9L12 3Z"/></>,
  }
  return <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function MarketToday(){
  const apiKey=import.meta.env.VITE_FINNHUB_API_KEY
  const [quotes,setQuotes]=useState({})
  const [status,setStatus]=useState(apiKey?'loading':'missing-key')
  const [refreshKey,setRefreshKey]=useState(0)
  useEffect(()=>{
    if(!apiKey)return
    const controller=new AbortController()
    let active=true
    const load=async()=>{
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
  },[refreshKey,apiKey])

  const symbols=['AAPL','MSFT']
  const message=status==='missing-key'
    ? '시세 조회 설정이 없습니다.'
    : status==='loading'?'시세를 불러오는 중입니다…'
      : status==='error'?'시세를 불러오지 못했습니다. 다시 시도해주세요.'
        : status==='partial'?'일부 시세를 불러오지 못했습니다.':'미국 증시 참고 · 1분마다 갱신'

  return <section className="market-card" aria-label="미국 증시 시세">
    <div className="market-heading"><div><span className="market-pulse"/><strong>미국 증시 참고</strong></div><button type="button" className="market-refresh" onClick={()=>{if(apiKey)setStatus('loading');setRefreshKey(value=>value+1)}} aria-label="시세 새로고침" title="시세 새로고침">↻</button></div>
    <div className="market-quotes">
      {symbols.map(symbol=>{
        const quote=quotes[symbol]
        return <div className="market-quote" key={symbol}>
          <div className="market-symbol"><strong>{symbol}</strong><small>{symbol==='AAPL'?'애플':'마이크로소프트'}</small></div>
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

function Dashboard({metrics,monthly,productChart,quantityChart,products,sales,map,dateRangeValid,insights,goals,stockAlertThreshold,monthPerformance,previousMonthPerformance,onSaveGoals,onSaveStockAlertThreshold,onProducts,onLowStock,onSales}){
  const netMargin=metrics.revenue?metrics.net/metrics.revenue*100:0
  const lowStock=products.filter(product=>product.stock<=stockAlertThreshold).length
  const outOfStock=products.filter(product=>product.stock===0).length
  const cards=[
    ['전체 매출',money(metrics.revenue),'↗','green','조회 기간 기준'],
    ['총 판매 수량',`${metrics.quantity.toLocaleString('ko-KR')}개`,'▤','blue','수량 합계'],
    ['총 상품 원가',money(metrics.cost),'▣','blue','판매 수량 기준'],
    ['총 배송비',money(metrics.shipping),'◇','orange','판매 수량 기준'],
    ['총 판매 수수료',money(metrics.fee),'％','orange','고정·비례 수수료'],
    ['예상 순이익',money(metrics.net),'◎',metrics.net<0?'negative':'green',`${netMargin.toFixed(1)}% 마진`],
    ['등록 상품',`${products.length}개`,'□','violet','현재 등록 기준'],
    ['재고 알림 대상',`${lowStock}개`,'!','negative',`기준 ${stockAlertThreshold}개 이하 · 품절 ${outOfStock}개`],
  ]
  const recentProducts=[...products].filter(product=>product.createdAt).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,4)
  const recentSales=[...sales].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id)).slice(0,4)
  return <div className="dashboard">
    <section className="panel quick-actions-panel">
      <PanelHeader title="빠른 작업" subtitle="자주 사용하는 기능으로 바로 이동"/>
      <div className="quick-actions">
        <button type="button" className="primary-button" onClick={onProducts}>＋ 상품 등록</button>
        <button type="button" className="secondary-button" onClick={onSales}>＋ 판매 기록</button>
        <button type="button" className="secondary-button" onClick={onLowStock}>재고 부족 확인</button>
      </div>
    </section>
    <section className="metric-grid">{cards.map(([label,value,icon,tone,detail])=><article className={`metric-card metric-${tone}`} key={label}><div className="metric-top"><span>{label}</span><span className={'metric-icon '+tone}>{icon}</span></div><strong>{value}</strong><small className={tone==='green'?'positive':''}>{detail}</small></article>)}</section>
    {!dateRangeValid&&<p className="dashboard-range-note">조회 기간이 올바르지 않아 통계를 표시할 수 없습니다.</p>}
    <section className="panel insight-panel">
      <PanelHeader title="SELLERFIT INSIGHT" subtitle="저장된 상품·판매 기록을 바탕으로 계산한 규칙 기반 분석"/>
      <div className="insight-grid">
        <div><span>가장 많이 판매</span><strong>{insights.bestSeller?insights.bestSeller.product.name:'판매 데이터 부족'}</strong><small>{insights.bestSeller?`${insights.bestSeller.quantity.toLocaleString('ko-KR')}개 판매`:'판매 기록을 추가하면 확인할 수 있습니다.'}</small></div>
        <div><span>상품당 예상 순이익 1위</span><strong>{insights.highestProfit?insights.highestProfit.name:'상품 데이터 부족'}</strong><small>{insights.highestProfit?`${money(profit(insights.highestProfit))} · 1개 판매 기준`:'상품을 등록하면 비교할 수 있습니다.'}</small></div>
        <div><span>현재 입력 기준 수익률 1위</span><strong>{insights.highestMargin?insights.highestMargin.name:'상품 데이터 부족'}</strong><small>{insights.highestMargin?`${margin(insights.highestMargin).toFixed(1)}%`: '상품을 등록하면 비교할 수 있습니다.'}</small></div>
        <div><span>수익성 점검</span><strong>{insights.lossProducts.length?`${insights.lossProducts.length}개 손실 예상`:insights.lowProfitProducts.length?`${insights.lowProfitProducts.length}개 저수익`: '손실·저수익 상품 없음'}</strong><small>{[...insights.lossProducts,...insights.lowProfitProducts].slice(0,2).map(product=>product.name).join(', ')||'현재 등록된 상품의 입력 비용 기준'}</small></div>
        <div><span>재고 확인</span><strong>{insights.lowStock.length?`${insights.lowStock.length}개 재고 부족`: '부족 상품 없음'}</strong><small>{insights.lowStock.slice(0,2).map(product=>product.name).join(', ')||'최소 재고 기준'}</small></div>
        <div><span>최근 판매량 증가</span><strong>{insights.increasing?insights.increasing.product.name:'비교 데이터 부족'}</strong><small>{insights.increasing?`직전 30일 ${insights.increasing.previous}개 → 최근 30일 ${insights.increasing.recent}개`:'증가 여부 판단에 필요한 기간별 판매 기록이 없습니다.'}</small></div>
        <div><span>최근 판매량 감소</span><strong>{insights.decreasing?insights.decreasing.product.name:'비교 데이터 부족'}</strong><small>{insights.decreasing?`직전 30일 ${insights.decreasing.previous}개 → 최근 30일 ${insights.decreasing.recent}개`:'감소 여부 판단에 필요한 기간별 판매 기록이 없습니다.'}</small></div>
      </div>
      <ul className="insight-recommendations">{insights.recommendations.length?insights.recommendations.map((item,index)=><li key={`${index}-${item}`}>{item}</li>):<li>현재 등록된 데이터에서 추가 권장 사항을 찾지 못했습니다.</li>}</ul>
    </section>
    <MonthlyGoalPanel key={`${goals.revenue}:${goals.netProfit}`} goals={goals} performance={monthPerformance} onSave={onSaveGoals}/>
    <MonthlyComparison current={monthPerformance} previous={previousMonthPerformance}/>
    <PopularProducts quantityChart={quantityChart} productChart={productChart} products={products} onSales={onSales}/>
    <SalesCalendar sales={sales} map={map}/>
    <section className="bottom-grid recent-work-grid">
      <article className="panel">
        <PanelHeader title="최근 등록 상품" subtitle="최근 추가한 상품" action={<button className="text-button" onClick={onProducts}>상품 관리</button>}/>
        {recentProducts.length?<div className="recent-list">{recentProducts.map(product=><div key={product.id}><strong>{product.name}</strong><small>{new Date(product.createdAt).toLocaleDateString('ko-KR')}</small><b>{money(product.price)}</b></div>)}</div>:<EmptyState title="최근 등록 상품이 없습니다" description="상품을 새로 등록하면 이곳에 표시됩니다." actionLabel="상품 등록" onAction={onProducts}/>}
      </article>
      <article className="panel">
        <PanelHeader title="최근 판매 기록" subtitle="최근 입력한 판매 내역" action={<button className="text-button" onClick={onSales}>전체 기록</button>}/>
        {recentSales.length?<div className="recent-list">{recentSales.map(sale=>{
          const product=map.get(sale.productId)
          return product?<div key={sale.id}><strong>{product.name}</strong><small>{sale.date} · {sale.quantity}개</small><b>{money(saleProfit(sale,product)*sale.quantity)}</b></div>:null
        })}</div>:<EmptyState title="판매 기록이 없습니다" description="첫 판매를 기록하면 매출과 수익을 분석할 수 있습니다." actionLabel="판매 기록 추가" onAction={onSales}/>}
      </article>
    </section>
    <section className="chart-grid">
      <article className="panel">
        <PanelHeader title="월별 매출 · 예상 순이익" subtitle="매출(왼쪽) · 순이익(오른쪽)"/>
        {monthly.length
          ? <div className="chart-body chart-body-monthly">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthly} margin={{top:10,right:4,left:0,bottom:4}}>
                <CartesianGrid stroke="#35413B" strokeDasharray="4 5" vertical={false}/>
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={chartTick} tickMargin={10} minTickGap={18}/>
                <YAxis yAxisId="revenue" domain={[0,'auto']} axisLine={false} tickLine={false} tick={{...chartTick,fill:'#20C997'}} tickFormatter={compactMoney} tickMargin={8} width={54}/>
                <YAxis yAxisId="profit" orientation="right" axisLine={false} tickLine={false} tick={{...chartTick,fill:'#A5B1AA'}} tickFormatter={compactMoney} tickMargin={8} width={54}/>
                <Tooltip {...chartTooltipProps} cursor={{fill:'#1E3C31'}} formatter={value=>money(Number(value))}/>
                <Legend align="center" verticalAlign="top" height={34} iconType="circle" iconSize={9} wrapperStyle={{fontSize:12,color:'#A5B1AA'}}/>
                <Line yAxisId="revenue" type="monotone" dataKey="매출" name="매출" stroke="#20C997" strokeWidth={3} dot={{r:4,fill:'#20C997',stroke:'#242C28',strokeWidth:2}} activeDot={{r:6,fill:'#20C997',stroke:'#242C28',strokeWidth:2}}/>
                <Line yAxisId="profit" type="monotone" dataKey="순이익" name="예상 순이익" stroke="#A5B1AA" strokeWidth={3} dot={{r:4,fill:'#A5B1AA',stroke:'#242C28',strokeWidth:2}} activeDot={{r:6,fill:'#A5B1AA',stroke:'#242C28',strokeWidth:2}}/>
              </LineChart>
            </ResponsiveContainer>
          </div>
          : <EmptyState title="조회 기간에 판매 기록이 없습니다" description="다른 기간을 선택하거나 판매 기록을 추가하세요." actionLabel="판매 기록 추가" onAction={onSales}/>}
      </article>
      <article className="panel">
        <PanelHeader title="상품별 판매량" subtitle="선택 기간의 누적 판매 수량"/>
        {quantityChart.length
          ? <div className="chart-body chart-body-products" style={{height:productChartHeight(quantityChart.length)}}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={quantityChart} layout="vertical" margin={{top:6,right:54,left:4,bottom:8}} barCategoryGap="24%">
                <CartesianGrid stroke="#35413B" strokeDasharray="4 5" horizontal={false}/>
                <XAxis type="number" domain={[0,'dataMax']} allowDecimals={false} tickCount={5} tick={chartTick} axisLine={{stroke:'#435149'}} tickLine={false} tickMargin={8}/>
                <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} tick={chartTick} tickFormatter={name=>name.length>8?`${name.slice(0,7)}…`:name} interval={0} width={112}/>
                <Tooltip {...chartTooltipProps} cursor={{fill:'#1E3C31'}} formatter={value=>[`${Number(value).toLocaleString('ko-KR')}개`,'판매 수량']}/>
                <Bar dataKey="판매량" name="판매 수량" fill="#20C997" radius={[0,8,8,0]} barSize={20} maxBarSize={24}>
                  <LabelList dataKey="판매량" position="right" formatter={value=>`${Number(value).toLocaleString('ko-KR')}개`} fill="#F3F5F4" fontSize={12} fontWeight={700}/>
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          : <EmptyState title="비교할 판매량이 없습니다" description="선택 기간에 판매된 상품이 없습니다."/>}
      </article>
    </section>
    <section className="bottom-grid inventory-chart-grid">
      <article className="panel">
        <PanelHeader title="상품별 예상 순이익" subtitle="판매 수량과 판매 당시 입력 비용 기준"/>
        {productChart.length
          ? <div className="chart-body chart-body-products" style={{height:productChartHeight(productChart.length)}}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={productChart} layout="vertical" margin={{top:8,right:12,left:4,bottom:8}} barCategoryGap="24%">
                <CartesianGrid stroke="#35413B" strokeDasharray="4 5" horizontal={false}/>
                <XAxis type="number" domain={([minimum,maximum])=>[Math.min(0,minimum),Math.max(0,maximum)]} tickFormatter={compactMoney} tickCount={5} tick={chartTick} axisLine={{stroke:'#435149'}} tickLine={false} tickMargin={8}/>
                <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} tick={chartTick} tickFormatter={name=>name.length>8?`${name.slice(0,7)}…`:name} interval={0} width={112}/>
                <ReferenceLine x={0} stroke="#819088" strokeWidth={1.5}/>
                <Tooltip {...chartTooltipProps} cursor={{fill:'#1E3C31'}} formatter={value=>[money(Number(value)),'예상 순이익']}/>
                <Bar dataKey="순이익" name="예상 순이익" radius={[0,8,8,0]} barSize={20} maxBarSize={24}>
                  {productChart.map((entry,index)=><Cell key={`${entry.name}-${index}`} fill={entry.순이익<0?'#EF6461':'#20C997'}/>)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          : <EmptyState title="분석할 판매 기록이 없습니다" description="선택 기간에 판매 기록을 등록하면 상품별 수익을 비교할 수 있습니다." actionLabel="판매 기록 추가" onAction={onSales}/>}
      </article>
      <StockAlertPanel key={stockAlertThreshold} products={products} threshold={stockAlertThreshold} onSave={onSaveStockAlertThreshold} onViewAll={onLowStock}/>
    </section>
  </div>
}

function MonthlyComparison({current,previous}){
  return <section className="panel comparison-panel">
    <PanelHeader title="이번 달 · 지난달 비교" subtitle="각 월의 판매일을 기준으로 집계한 금액과 수량"/>
    <div className="comparison-grid">
      <ComparisonMetric label="매출" current={current.revenue} previous={previous.revenue} format={money}/>
      <ComparisonMetric label="예상 순이익" current={current.netProfit} previous={previous.netProfit} format={money}/>
      <ComparisonMetric label="판매량" current={current.quantity} previous={previous.quantity} format={value=>`${value.toLocaleString('ko-KR')}개`}/>
    </div>
  </section>
}

function PopularProducts({quantityChart,productChart,products,onSales}){
  const productsById=new Map(products.map(product=>[product.id,product]))
  const renderRanking=(items,kind)=>items.slice(0,5).map((item,index)=>{
    const product=productsById.get(item.id)
    if(!product)return null
    const value=kind==='sales'?`${item.판매량.toLocaleString('ko-KR')}개`:`${money(item.순이익)}`
    return <div className="popular-product-row" key={item.id}>
      <span className={`rank rank-${index+1}`}>{index+1}</span>
      <ProductImage product={product} className="popular-product-image"/>
      <div><strong>{product.name}</strong><small>{product.category}</small></div>
      <b className={kind==='profit'&&item.순이익<0?'loss-value':''}>{value}</b>
    </div>
  })

  return <section className="panel popular-products-panel">
    <PanelHeader title="인기 상품 TOP 5" subtitle="선택 기간의 판매량과 총 예상 순이익 기준"/>
    {quantityChart.length
      ? <div className="popular-ranking-grid">
        <section className="popular-ranking">
          <h3>판매량 순위</h3>
          <div className="popular-ranking-list">{renderRanking(quantityChart,'sales')}</div>
        </section>
        <section className="popular-ranking">
          <h3>총수익 순위</h3>
          <div className="popular-ranking-list">{renderRanking(productChart,'profit')}</div>
        </section>
      </div>
      : <EmptyState title="판매 데이터가 없습니다" description="판매 기록을 추가하면 판매량과 총수익 기준 TOP 5를 확인할 수 있습니다." actionLabel="판매 기록 추가" onAction={onSales}/>}
  </section>
}

function SalesCalendar({sales,map}){
  const [displayMonth,setDisplayMonth]=useState(()=>{
    const current=new Date()
    return new Date(current.getFullYear(),current.getMonth(),1)
  })
  const [selectedDate,setSelectedDate]=useState(today)
  const year=displayMonth.getFullYear()
  const month=displayMonth.getMonth()
  const monthCells=useMemo(()=>buildMonthGrid(year,month),[year,month])
  const dailySummary=useMemo(()=>summarizeSalesByDate(sales,sale=>{
    const product=map.get(sale.productId)
    return product?saleValues(sale,product).price*sale.quantity:0
  }),[sales,map])
  const selectedSales=sales.filter(sale=>sale.date===selectedDate)
  const monthLabel=displayMonth.toLocaleDateString('ko-KR',{year:'numeric',month:'long'})
  const moveMonth=offset=>{
    const next=new Date(year,month+offset,1)
    setDisplayMonth(next)
    setSelectedDate(dateString(next))
  }
  const selectDate=date=>setSelectedDate(date)

  return <section className="panel sales-calendar-panel">
    <PanelHeader
      title="판매 캘린더"
      subtitle="날짜별 판매 건수와 매출을 확인하고 날짜를 선택하세요."
      action={<div className="calendar-month-nav">
        <button type="button" className="secondary-button" aria-label="이전 달" onClick={()=>moveMonth(-1)}>‹</button>
        <strong>{monthLabel}</strong>
        <button type="button" className="secondary-button" aria-label="다음 달" onClick={()=>moveMonth(1)}>›</button>
      </div>}
    />
    <div className="sales-calendar">
      <div className="calendar-weekdays" aria-hidden="true">{['일','월','화','수','목','금','토'].map(day=><span key={day}>{day}</span>)}</div>
      <div className="calendar-days">
        {monthCells.map((date,index)=>{
          if(!date)return <span className="calendar-empty-cell" key={`empty-${index}`} aria-hidden="true"/>
          const summary=dailySummary.get(date)
          const selected=date===selectedDate
          const isToday=date===today()
          return <button
            type="button"
            className={`calendar-day${selected?' selected':''}${isToday?' today':''}${summary?' has-sales':''}`}
            key={date}
            aria-pressed={selected}
            aria-label={`${date}${summary?` · 판매 ${summary.count}건 · 매출 ${money(summary.revenue)}`:' · 판매 기록 없음'}`}
            onClick={()=>selectDate(date)}
          >
            <span className="calendar-day-number">{Number(date.slice(-2))}</span>
            {summary&&<><small>{summary.count}건</small><strong>{compactMoney(summary.revenue)}</strong></>}
          </button>
        })}
      </div>
    </div>
    <section className="calendar-selected-sales" aria-live="polite">
      <div className="calendar-selected-heading">
        <h3>{selectedDate} 판매 내역</h3>
        <strong>{dailySummary.has(selectedDate)?`${dailySummary.get(selectedDate).count}건 · ${money(dailySummary.get(selectedDate).revenue)}`:'판매 없음'}</strong>
      </div>
      {selectedSales.length
        ? <div className="calendar-sales-list">{selectedSales.map(sale=>{
          const product=map.get(sale.productId)
          if(!product)return null
          const revenue=saleValues(sale,product).price*sale.quantity
          return <div className="calendar-sale-row" key={sale.id}>
            <ProductImage product={product} className="calendar-product-image"/>
            <div><strong>{product.name}</strong><small>{sale.quantity}개 판매</small></div>
            <b>{money(revenue)}</b>
          </div>
        })}</div>
        : <p className="calendar-no-sales">선택한 날짜에 등록된 판매 기록이 없습니다.</p>}
    </section>
  </section>
}

function StockAlertPanel({products,threshold,onSave,onViewAll}){
  const [draft,setDraft]=useState(String(threshold))
  const lowProducts=products.filter(product=>product.stock>0&&product.stock<=threshold).sort((a,b)=>a.stock-b.stock)
  const outProducts=products.filter(product=>product.stock===0)
  const save=event=>{
    event.preventDefault()
    const value=draft.trim()===''?NaN:Number(draft)
    if(!Number.isSafeInteger(value)||value<0){onSave(value);return}
    onSave(value)
  }

  return <section className="panel stock-alert-panel">
    <PanelHeader
      title="재고 부족 알림"
      subtitle={`기준 ${threshold}개 이하 ${lowProducts.length}개 · 품절 ${outProducts.length}개`}
      action={<button type="button" className="text-button" onClick={onViewAll}>상품 목록 보기</button>}
    />
    <form className="stock-alert-settings" onSubmit={save}>
      <label className="field">
        <span>재고 알림 기준 수량</span>
        <input aria-label="재고 알림 기준 수량" type="number" min="0" step="1" required value={draft} onChange={event=>setDraft(event.target.value)}/>
      </label>
      <button type="submit" className="secondary-button">기준 저장</button>
      <small>설정한 수량 이하의 상품을 알립니다. 상품별 최소 재고 설정은 그대로 유지됩니다.</small>
    </form>
    <div className="stock-alert-columns">
      <section className="stock-alert-group">
        <h3>기준 이하 재고 <span>{lowProducts.length}</span></h3>
        {lowProducts.length
          ? <div className="stock-alert-list">{lowProducts.slice(0,5).map(product=><StockAlertRow product={product} key={product.id}/>)}</div>
          : <p className="stock-alert-empty">기준 이하 재고 상품이 없습니다.</p>}
      </section>
      <section className="stock-alert-group out-of-stock-group">
        <h3>품절 <span>{outProducts.length}</span></h3>
        {outProducts.length
          ? <div className="stock-alert-list">{outProducts.slice(0,5).map(product=><StockAlertRow product={product} key={product.id}/>)}</div>
          : <p className="stock-alert-empty">품절 상품이 없습니다.</p>}
      </section>
    </div>
  </section>
}

function StockAlertRow({product}){
  return <div className="stock-alert-row">
    <ProductImage product={product} className="stock-alert-image"/>
    <div><strong>{product.name}</strong><small>{product.category}</small></div>
    <span className={product.stock===0?'stock-out':'stock-low'}>{product.stock===0?'품절':'재고 '+product.stock+'개'}</span>
  </div>
}

function ProductImage({product,className}){
  return <img
    className={`product-image ${className}`}
    src={productPhoto(product)}
    alt={productPhotoAlt(product)}
    loading="lazy"
  />
}

function ComparisonMetric({label,current,previous,format}){
  const difference=current-previous
  const trend=difference>0?'up':difference<0?'down':'same'
  const change=previous?`${difference>0?'+':''}${(difference/Math.abs(previous)*100).toFixed(1)}%`:current?'지난달 실적 없음':'변화 없음'
  return <div className="comparison-metric">
    <span>{label}</span>
    <strong>{format(current)}</strong>
    <small>지난달 {format(previous)}</small>
    <b className={`comparison-${trend}`}>{change}</b>
  </div>
}

function MonthlyGoalPanel({goals,performance,onSave}){
  const [draft,setDraft]=useState(()=>({revenue:String(goals.revenue),netProfit:String(goals.netProfit)}))
  const submit=event=>{
    event.preventDefault()
    const revenue=Number(draft.revenue)
    const netProfit=Number(draft.netProfit)
    if(!Number.isSafeInteger(revenue)||revenue<0||!Number.isSafeInteger(netProfit)||netProfit<0)return
    onSave({revenue,netProfit})
  }
  const percent=(value,target)=>target>0?Math.min(100,Math.round(value/target*100)):0
  const remaining=(value,target)=>Math.max(0,target-value)
  return <section className="panel goals-panel">
    <PanelHeader title="이번 달 판매 목표" subtitle="현재 달 기준 판매 기록과 목표 달성 현황"/>
    <form className="goals-content" onSubmit={submit}>
      <div className="goal-fields">
        <label className="field"><span>월간 매출 목표</span><MoneyInput min="0" required value={draft.revenue} onChange={value=>setDraft(current=>({...current,revenue:value}))} placeholder="0"/></label>
        <label className="field"><span>월간 순이익 목표</span><MoneyInput min="0" required value={draft.netProfit} onChange={value=>setDraft(current=>({...current,netProfit:value}))} placeholder="0"/></label>
        <button className="primary-button" type="submit">목표 저장</button>
      </div>
      <GoalProgress label="매출" current={performance.revenue} target={goals.revenue} remaining={remaining(performance.revenue,goals.revenue)} progress={percent(performance.revenue,goals.revenue)}/>
      <GoalProgress label="예상 순이익" current={performance.netProfit} target={goals.netProfit} remaining={remaining(performance.netProfit,goals.netProfit)} progress={percent(performance.netProfit,goals.netProfit)}/>
      {(goals.revenue>0&&performance.revenue>=goals.revenue)||(goals.netProfit>0&&performance.netProfit>=goals.netProfit)
        ?<p className="goal-celebration" role="status">목표를 달성했습니다. 이번 달 성과를 확인해보세요.</p>
        :null}
    </form>
  </section>
}

function GoalProgress({label,current,target,remaining,progress}){
  return <div className="goal-progress">
    <div><span>{label}</span><strong>{target>0?`${progress}% 달성`:'목표 미설정'}</strong></div>
    <div className="goal-track" role="progressbar" aria-label={`${label} 목표 달성률`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress}><i style={{width:`${progress}%`}}/></div>
    <small>{money(current)} 달성{target>0?` · ${money(remaining)} 남음`:''}</small>
  </div>
}

function EmptyState({title,description,actionLabel,onAction}){
  return <div className="empty-state"><strong>{title}</strong><p>{description}</p>{actionLabel&&<button className="text-button" onClick={onAction}>{actionLabel} →</button>}</div>
}

function Products({products,sales,stockFilter,stockAlertThreshold,onStockFilterChange,onAdd,onUpdate,onDelete,onNotify}){
  const [form,setForm]=useState(blankProduct)
  const [editing,setEditing]=useState(null)
  const [query,setQuery]=useState('')
  const [categoryFilter,setCategoryFilter]=useState('')
  const [sortBy,setSortBy]=useState('profit-desc')
  const [imageError,setImageError]=useState('')
  const [imageLoading,setImageLoading]=useState(false)
  const categories=[...new Set(products.map(product=>product.category))].sort((a,b)=>a.localeCompare(b,'ko'))
  const soldByProduct=useMemo(()=>sales.reduce((totals,sale)=>{
    totals.set(sale.productId,(totals.get(sale.productId)??0)+sale.quantity)
    return totals
  },new Map()),[sales])

  const filteredProducts=useMemo(()=>{
    const search=query.trim().toLocaleLowerCase('ko-KR')
    const visible=products.filter(product=>{
      const matchesName=product.name.toLocaleLowerCase('ko-KR').includes(search)
      const matchesCategory=!categoryFilter||product.category===categoryFilter
      const matchesStock=!stockFilter
        ||(stockFilter==='low'&&product.stock<=product.minStock)
        ||(stockFilter==='alert-low'&&product.stock<=stockAlertThreshold)
        ||(stockFilter==='out'&&product.stock===0)
        ||(stockFilter==='high-profit'&&margin(product)>=30)
      return matchesName&&matchesCategory&&matchesStock
    })
    const comparators={
      'profit-desc':(a,b)=>profit(b)-profit(a),
      'profit-asc':(a,b)=>profit(a)-profit(b),
      'margin-desc':(a,b)=>margin(b)-margin(a),
      'price-desc':(a,b)=>b.price-a.price,
      'price-asc':(a,b)=>a.price-b.price,
    }
    return visible.sort(comparators[sortBy]??((a,b)=>a.name.localeCompare(b.name,'ko')))
  },[products,query,categoryFilter,stockFilter,sortBy,stockAlertThreshold])
  const maxProfitMagnitude=Math.max(0,...filteredProducts.map(product=>Math.abs(profit(product))))
  const feeRateValue=form.feeRate===''?0:Number(form.feeRate)
  const previewReady=['cost','price','shipping','fee'].every(field=>form[field]!==''&&Number.isFinite(Number(form[field]))&&Number(form[field])>=0)
    &&Number(form.price)>0
    &&Number.isFinite(feeRateValue)
    &&feeRateValue>=0
    &&feeRateValue<100
  const previewProductImage={...form,name:form.name}
  const previewImage=productPhoto(previewProductImage)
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

    const numericFields=['cost','price','shipping','fee','stock','minStock']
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
    if(!Number.isInteger(Number(form.stock))||!Number.isInteger(Number(form.minStock)))return onNotify('재고와 최소 재고 수량은 정수로 입력해주세요.','error')

    const product={
      ...form,
      name:form.name.trim(),
      description:form.description.trim(),
      cost:Number(form.cost),
      price:Number(form.price),
      shipping:Number(form.shipping),
      fee:Number(form.fee),
      feeRate:feeRateValue,
      stock:Number(form.stock),
      minStock:Number(form.minStock),
    }
    const saved=editing
      ?onUpdate({...product,id:editing.id})
      :onAdd(product)
    if(saved===false)return
    if(editing){
      setEditing(null)
    }
    setImageError('')
    setForm(blankProduct())
  }

  const edit=product=>{
    setEditing(product)
    setForm({...product,feeRate:String(product.feeRate??0),minStock:String(product.minStock??10)})
    setImageError('')
  }

  const cancelEdit=()=>{
    setEditing(null)
    setImageError('')
    setForm(blankProduct())
  }

  const changeImage=async event=>{
    const input=event.currentTarget
    const file=input.files?.[0]
    if(!file)return
    setImageError('')
    setImageLoading(true)
    try{
      const image=await compressProductImage(file)
      setForm(current=>({...current,image}))
    }catch(error){
      setImageError(error instanceof Error?error.message:'사진을 처리하지 못했습니다.')
    }finally{
      setImageLoading(false)
      input.value=''
    }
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
        <label className="field full">
          <span>상품 설명 <small>(선택 · 최대 500자)</small></span>
          <textarea maxLength="500" rows="3" value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="상품의 특징이나 구매 포인트를 간단히 적어주세요."/>
        </label>
        <div className="field full">
          <span>상품 사진 <small>(선택 · JPG, PNG, WebP · 최대 10MB)</small></span>
          <div className="product-image-control">
            <img className="product-image product-image-preview" src={previewImage} alt={productPhotoAlt(previewProductImage)}/>
            <div className="product-image-actions">
              <label className="secondary-button image-select-button">
                {imageLoading?'사진 처리 중…':form.image?'사진 변경':'사진 선택'}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={changeImage} disabled={imageLoading}/>
              </label>
              {form.image&&<button type="button" className="text-button image-remove-button" onClick={()=>setForm({...form,image:''})}>사진 삭제</button>}
              <small>{form.image?'업로드 사진은 압축 후 이 브라우저에만 저장됩니다.':referenceProductPhoto(previewProductImage)?'참고용 이미지이며 상품 데이터에는 저장되지 않습니다.':'사진이 없을 때는 기본 이미지를 표시합니다.'}</small>
            </div>
          </div>
          {imageError&&<p className="form-warning" role="alert">{imageError}</p>}
        </div>
        <label className="field">
          <span>상품 원가 <em>필수</em></span>
          <MoneyInput required min="0" value={form.cost} onChange={value=>setForm({...form,cost:value})} placeholder="0"/>
        </label>
        <label className="field">
          <span>판매 가격 <em>필수</em></span>
          <MoneyInput required min="1" value={form.price} onChange={value=>setForm({...form,price:value})} placeholder="0"/>
        </label>
        <label className="field">
          <span>배송비 <em>필수</em></span>
          <MoneyInput required min="0" value={form.shipping} onChange={value=>setForm({...form,shipping:value})} placeholder="0"/>
        </label>
        <label className="field">
          <span>고정 판매 수수료 <em>필수</em></span>
          <MoneyInput required min="0" value={form.fee} onChange={value=>setForm({...form,fee:value})} placeholder="0"/>
        </label>
        <label className="field">
          <span>판매 수수료율 (미입력 시 0%)</span>
          <input type="number" min="0" max="99.99" step="0.01" value={form.feeRate} onChange={e=>setForm({...form,feeRate:e.target.value})} placeholder="0"/>
        </label>
        <label className="field full">
          <span>재고 수량 <em>필수</em></span>
          <input required type="number" min="0" step="1" value={form.stock} onChange={e=>setForm({...form,stock:e.target.value})} placeholder="0"/>
        </label>
        <label className="field full">
          <span>최소 재고 수량 <em>필수</em></span>
          <input required type="number" min="0" step="1" value={form.minStock} onChange={e=>setForm({...form,minStock:e.target.value})} placeholder="10"/>
        </label>
        {previewReady&&profit(previewProduct)<0&&<p className="form-warning full">{Number(form.cost)>Number(form.price)?'상품 원가가 판매 가격보다 높습니다.':'입력한 비용이 판매 가격 이상이어서 손실이 예상됩니다.'} 비용을 확인해주세요.</p>}
        <div className="form-actions full">
          {editing&&<button type="button" className="secondary-button" onClick={cancelEdit}>취소</button>}
          <button className="primary-button" type="submit" disabled={imageLoading}>{editing?'상품 수정하기':'상품 등록하기'}</button>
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
            <option value="margin-desc">수익률 높은순</option>
            <option value="price-desc">판매가 높은순</option>
            <option value="price-asc">판매가 낮은순</option>
            <option value="name">상품명순</option>
          </select>
        </label>
        <label className="product-filter">
          <span className="visually-hidden">재고 및 수익 필터</span>
          <select value={stockFilter} onChange={e=>onStockFilterChange(e.target.value)} aria-label="재고 및 수익 필터">
            <option value="">전체 상품</option>
            <option value="low">최소 재고 이하</option>
            <option value="alert-low">알림 기준 이하</option>
            <option value="out">품절 상품</option>
            <option value="high-profit">수익률 30% 이상</option>
          </select>
        </label>
        {(query||categoryFilter||stockFilter)&&<button type="button" className="text-button filter-reset" onClick={()=>{setQuery('');setCategoryFilter('');onStockFilterChange('');setSortBy('profit-desc')}}>검색·필터 초기화</button>}
      </div>
      {filteredProducts.length
        ? <div className="table-wrap product-table-wrap">
          <table className="product-list-table">
            <thead><tr><th>상품명</th><th>원가</th><th>판매 가격</th><th>예상 순이익</th><th>수익률</th><th>누적 판매</th><th>현재 재고</th><th><span className="visually-hidden">관리</span></th></tr></thead>
            <tbody>{filteredProducts.map(product=>{
              return <tr key={product.id}>
              <td><div className="table-product">
                <ProductImage product={product} className="product-table-image"/>
                <div><strong>{product.name}</strong><small>{product.category}</small>{!product.image&&<small className="photo-source-label">{referenceProductPhoto(product)?'참고용 스톡 이미지':'기본 이미지'}</small>}{product.description&&<small className="product-description">{product.description}</small>}</div>
              </div></td>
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
              <td>{(soldByProduct.get(product.id)??0).toLocaleString('ko-KR')}개</td>
              <td><span className={product.stock===0?'stock-out':product.stock<=product.minStock?'stock-low':'stock-ok'}>{product.stock===0?'품절 · 0개':`${product.stock}개`}</span></td>
              <td><div className="row-actions"><button type="button" onClick={()=>edit(product)}>수정</button><button type="button" className="danger" onClick={()=>onDelete(product.id)}>삭제</button></div></td>
            </tr>
            })}</tbody>
          </table>
          <p className="table-scroll-hint">표를 좌우로 밀어 모든 상품 정보를 확인할 수 있습니다.</p>
        </div>
        : products.length
          ? <EmptyState title="검색 결과가 없습니다" description="검색어나 카테고리 필터를 변경해보세요." actionLabel="필터 초기화" onAction={()=>{setQuery('');setCategoryFilter('')}}/>
          : <EmptyState title="등록된 상품이 없습니다" description="왼쪽에서 첫 상품을 등록하면 이곳에 표시됩니다."/>}
    </section>
  </div>
}

function Sales({sales,totalSales,products,map,dateRangeValid,onAdd,onUpdate,onDelete,onExport}){
  const [form,setForm]=useState(()=>({
    productId:products.find(product=>product.stock>0)?.id??products[0]?.id??'',
    quantity:'1',
    date:today(),
  }))
  const [editingId,setEditingId]=useState(null)
  const editingSale=sales.find(sale=>sale.id===editingId)
  const resetForm=()=>{
    setEditingId(null)
    setForm({
      productId:'',
      quantity:'1',
      date:today(),
    })
  }
  const submit=event=>{
    event.preventDefault()
    const sale={...form,quantity:Number(form.quantity)}
    const saved=editingId?onUpdate({...sale,id:editingId}):onAdd(sale)
    if(saved)resetForm()
  }
  const editSale=sale=>{
    setEditingId(sale.id)
    setForm({productId:sale.productId,quantity:String(sale.quantity),date:sale.date})
  }
  const selectedProduct=products.find(product=>product.id===form.productId)
  const maxQuantity=selectedProduct
    ? selectedProduct.stock+(editingSale?.productId===selectedProduct.id?editingSale.quantity:0)
    : undefined
  const sortedSales=[...sales].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id))
  const deleteRecord=sale=>{
    if(onDelete(sale)&&editingId===sale.id)resetForm()
  }
  return <div className="workspace-grid sales-grid">
    <section className="panel sale-form-panel">
      <PanelHeader title={editingId?'판매 기록 수정':'판매 기록 등록'} subtitle={editingId?'수량·상품·날짜를 수정하면 재고가 함께 조정됩니다.':'상품과 수량을 입력하면 재고가 자동으로 차감됩니다.'}/>
      <form className="product-form" onSubmit={submit}>
        <label className="field full">
          <span>판매 상품</span>
          <select required value={form.productId} onChange={event=>setForm({...form,productId:event.target.value})}>
            <option value="">상품 선택</option>
            {products.map(product=><option key={product.id} value={product.id}>{product.name} · {product.stock===0?'품절':`재고 ${product.stock}개`}</option>)}
          </select>
        </label>
        <label className="field full">
          <span>판매 수량</span>
          <input required type="number" min="1" max={maxQuantity} step="1" value={form.quantity} onChange={event=>setForm({...form,quantity:event.target.value})}/>
        </label>
        <label className="field full">
          <span>판매 날짜</span>
          <input required type="date" value={form.date} onChange={event=>setForm({...form,date:event.target.value})}/>
        </label>
        <div className="form-actions full">
          {editingId&&<button type="button" className="secondary-button" onClick={resetForm}>취소</button>}
          <button className="primary-button" type="submit">{editingId?'판매 기록 수정':'판매 기록 등록'}</button>
        </div>
      </form>
    </section>
    <section className="panel sales-table-panel">
      <PanelHeader title="판매 기록" subtitle={`조회 ${sales.length}건 · 전체 ${totalSales}건`} action={<button className="secondary-button" onClick={onExport}>CSV 내보내기</button>}/>
      <div className="table-wrap">
        <table className="sales-list-table">
          <thead><tr><th>판매일</th><th>상품</th><th>수량</th><th>매출</th><th>예상 순이익</th><th><span className="visually-hidden">관리</span></th></tr></thead>
          <tbody>{sortedSales.map(sale=>{
            const product=map.get(sale.productId)
            if(!product)return null
            const values=saleValues(sale,product)
            const saleNet=saleProfit(sale,product)*sale.quantity
            return <tr key={sale.id}>
              <td>{sale.date}</td>
              <td><strong>{product.name}</strong></td>
              <td>{sale.quantity.toLocaleString('ko-KR')}개</td>
              <td>{money(values.price*sale.quantity)}</td>
              <td className={saleNet<0?'loss-value':'profit-value'}>{money(saleNet)}</td>
              <td><div className="row-actions"><button type="button" onClick={()=>editSale(sale)}>수정</button><button type="button" className="danger" onClick={()=>deleteRecord(sale)}>삭제</button></div></td>
            </tr>
          })}</tbody>
        </table>
        {!dateRangeValid
          ? <EmptyState title="조회 기간을 확인해주세요" description="시작일과 종료일을 올바르게 선택하세요."/>
          : !sales.length
            ? <EmptyState title="해당 기간의 판매 기록이 없습니다" description="기간을 변경하거나 새 판매 기록을 등록하세요."/>
            : null}
      </div>
    </section>
  </div>
}

function Calculator({products}){
  const [id,setId]=useState(products[0]?.id||''),[target,setTarget]=useState('35')
  const [fixedCost,setFixedCost]=useState('')
  const selectedId=products.some(product=>product.id===id)?id:products[0]?.id||''
  const p=products.find(x=>x.id===selectedId)
  const targetNumber=Number(target)
  const validTarget=target!==''&&Number.isFinite(targetNumber)&&targetNumber>=0&&targetNumber<100
  const targetPrice=p&&validTarget?priceForTargetMargin(p,targetNumber):null
  const currentProfit=p?profit(p):0
  const targetProfit=p&&targetPrice!==null?profit(p,targetPrice):0
  const priceGap=p&&targetPrice!==null?targetPrice-p.price:0
  const profitGap=targetProfit-currentProfit
  const breakEven=fixedCost!==''&&Number.isSafeInteger(Number(fixedCost))&&Number(fixedCost)>=0
    ?calculateBreakEven(p,Number(fixedCost))
    :null
  return <div className="calculator-layout">
    <section className="panel calculator-panel">
      <PanelHeader title="상품 수익 계산" subtitle="판매 과정에서 입력한 비용을 반영한 예상 금액입니다."/>
      <label className="field full calculator-select">
        <span>분석할 상품</span>
        <select value={selectedId} onChange={e=>setId(e.target.value)}>{products.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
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
    <section className="panel breakeven-panel">
      <PanelHeader title="손익분기점 계산" subtitle="초기 고정비를 회수하는 데 필요한 판매 수량"/>
      <div className="breakeven-content">
        <label className="field">
          <span>회수할 초기 고정비</span>
          <MoneyInput min="0" value={fixedCost} onChange={setFixedCost} placeholder="예: 500,000"/>
        </label>
        {p&&fixedCost!==''&&breakEven
          ?breakEven.units===null
            ?<p className="calculation-warning" role="alert">상품 1개당 예상 순이익이 0원 이하라 손익분기 판매량을 계산할 수 없습니다.</p>
            :<div className="breakeven-result"><span>손익분기 판매 수량</span><strong>{breakEven.units.toLocaleString('ko-KR')}개</strong><small>상품 1개당 예상 순이익 {money(breakEven.contribution)} 기준</small></div>
          :<p className="estimate-note">상품을 선택하고 초기 고정비를 입력하면 필요한 판매량을 계산합니다.</p>}
        <p className="estimate-note">고정비는 입력한 초기 비용, 변동비는 상품 원가·배송비·고정 및 비례 판매 수수료로 가정합니다. 실제 정산액이 아닌 등록된 비용을 기준으로 한 예상치입니다.</p>
      </div>
    </section>
  </div>
}

function DataManagement({products,sales,map,goals,inventoryHistory,stockAlertThreshold,onRestore,onNotify}){
  const exportProducts=()=>{
    const rows=[
      ['상품 ID','상품명','카테고리','원가','판매 가격','배송비','고정 수수료','수수료율(%)','재고','최소 재고','예상 순이익','수익률(%)'],
      ...products.map(product=>[
        product.id,product.name,product.category,product.cost,product.price,product.shipping,product.fee,
        product.feeRate??0,product.stock,product.minStock??10,profit(product),margin(product).toFixed(1),
      ]),
    ]
    downloadFile('sellerfit-products.csv',toCsv(rows),'text/csv;charset=utf-8')
  }
  const exportSales=()=>{
    const rows=[['판매 ID','날짜','상품명','수량','매출','예상 순이익'],...sales.flatMap(sale=>{
      const product=map.get(sale.productId)
      if(!product)return []
      const values=saleValues(sale,product)
      return [[sale.id,sale.date,product.name,sale.quantity,values.price*sale.quantity,saleProfit(sale,product)*sale.quantity]]
    })]
    downloadFile('sellerfit-sales.csv',toCsv(rows),'text/csv;charset=utf-8')
  }
  const exportJson=(kind)=>{
    const payload=kind==='products'
      ?{schemaVersion:1,kind,products}
      :kind==='sales'
        ?{schemaVersion:1,kind,sales}
        :{schemaVersion:1,kind:'all',products,sales,goals,inventoryHistory,stockAlertThreshold}
    downloadFile(`sellerfit-${kind}-backup.json`,JSON.stringify(payload,null,2),'application/json;charset=utf-8')
  }
  const importJson=async event=>{
    const input=event.currentTarget
    const file=input.files?.[0]
    if(!file)return
    if(!window.confirm('복원하면 선택한 백업 종류의 현재 데이터가 덮어써집니다. 먼저 기존 데이터를 백업했는지 확인해주세요.')){
      input.value=''
      return
    }
    try{
      const payload=JSON.parse(await file.text())
      onRestore(payload)
    }catch(error){
      onNotify(error instanceof Error?`백업 파일을 읽지 못했습니다: ${error.message}`:'백업 파일을 읽지 못했습니다.','error')
    }finally{
      input.value=''
    }
  }
  const recentHistory=[...inventoryHistory].reverse().slice(0,12)
  return <div className="data-management">
    <section className="panel data-panel">
      <PanelHeader title="CSV 내보내기" subtitle="스프레드시트에서 열 수 있는 UTF-8 CSV 파일로 다운로드합니다."/>
      <div className="data-actions">
        <button type="button" className="secondary-button" onClick={exportProducts}>상품 목록 CSV 다운로드</button>
        <button type="button" className="secondary-button" onClick={exportSales}>전체 판매 기록 CSV 다운로드</button>
      </div>
    </section>
    <section className="panel data-panel">
      <PanelHeader title="JSON 백업 및 복원" subtitle="백업은 이 기기의 브라우저에서 생성되며 외부 서버로 전송되지 않습니다."/>
      <div className="data-actions">
        <button type="button" className="secondary-button" onClick={()=>exportJson('products')}>상품 JSON 백업</button>
        <button type="button" className="secondary-button" onClick={()=>exportJson('sales')}>판매 JSON 백업</button>
        <button type="button" className="primary-button" onClick={()=>exportJson('all')}>전체 데이터 백업</button>
        <label className="secondary-button data-import-button">백업 파일 불러오기<input type="file" accept="application/json,.json" onChange={importJson}/></label>
      </div>
      <p className="estimate-note">복원 전 확인창이 표시되며, 잘못된 형식·금액·날짜·상품 연결이 있는 파일은 적용하지 않습니다.</p>
    </section>
    <section className="panel data-panel inventory-history-panel">
      <PanelHeader title="최근 재고 변경" subtitle={`최근 ${recentHistory.length}건 · 최대 500건 보관`}/>
      {recentHistory.length
        ?<div className="table-wrap">
          <table className="history-table">
            <thead><tr><th>변경 시각</th><th>상품</th><th>작업</th><th>변경 수량</th></tr></thead>
            <tbody>{recentHistory.map(event=><tr key={event.id}>
              <td>{new Date(event.createdAt).toLocaleString('ko-KR')}</td>
              <td>{event.productName}</td>
              <td>{event.action}</td>
              <td className={event.delta<0?'loss-value':'profit-value'}>{event.delta>0?'+':''}{event.delta}개</td>
            </tr>)}</tbody>
          </table>
        </div>
        :<EmptyState title="재고 변경 내역이 없습니다" description="상품을 등록하거나 판매 기록을 추가하면 변경 내역이 저장됩니다."/>}
    </section>
  </div>
}

function PremiumOverview(){
  const freeFeatures=[
    ['상품·재고 관리','상품 비용, 수수료, 최소 재고와 판매에 따른 재고 변동을 관리합니다.'],
    ['판매 기록·기본 통계','판매 날짜별 조회, 월별 실적과 기본 상품별 매출·예상 수익을 확인합니다.'],
    ['수익 계산·SELLERFIT INSIGHT','판매 입력 비용을 바탕으로 예상 수익과 규칙 기반 분석을 제공합니다.'],
    ['목표·백업','월간 매출/순이익 목표를 저장하고 CSV·JSON 데이터 백업을 이용할 수 있습니다.'],
  ]
  const candidates=[
    '고급 기간별·상품별 비교 리포트',
    '수익성과 판매 추세를 결합한 상세 인사이트',
    '목표 성과 분석 및 맞춤형 리포트',
    '대용량 데이터와 다중 기기 동기화 검토',
  ]
  return <div className="premium-overview">
    <section className="panel premium-hero">
      <span className="premium-eyebrow">SELLERFIT PRO · 서비스 확장 안내</span>
      <h2>성장에 필요한 기능을 단계적으로 확장합니다</h2>
      <p>현재는 브라우저 저장 기반의 무료 프로토타입입니다. 아래 안내는 확장 방향을 소개하며, 요금제·결제·기능 잠금은 연결되어 있지 않습니다.</p>
      <span className="premium-status">결제 및 구독 미구현</span>
    </section>
    <section className="panel">
      <PanelHeader title="현재 무료로 제공" subtitle="지금 메뉴에서 사용할 수 있는 기능"/>
      <div className="premium-feature-grid">{freeFeatures.map(([title,description])=><article key={title}>
        <span className="premium-check" aria-hidden="true">✓</span><strong>{title}</strong><p>{description}</p>
      </article>)}</div>
    </section>
    <section className="panel">
      <PanelHeader title="향후 프리미엄 확장 후보" subtitle="아직 유료 기능이 아니며, 현재 기능을 제한하지 않습니다."/>
      <div className="premium-candidate-list">{candidates.map(item=><div key={item}><span>{item}</span><small>검토 후보 · 현재 제공/과금하지 않음</small></div>)}</div>
      <p className="premium-note">이 화면은 서비스 방향 안내용입니다. 실제 구독, 결제, 프리미엄 전용 분석은 구현되어 있지 않습니다.</p>
    </section>
  </div>
}
