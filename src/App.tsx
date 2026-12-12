import { useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import type { Customer, TelegramConfig, Transaction } from './types';
import { calculateBalance, formatMoney, isOverdue, loadCustomers, loadTelegramConfig, saveCustomers, saveTelegramConfig, sendAdminTelegramMessage, syncTelegramChatIds, testAdminTelegram } from './utils/storage';
import Modal from './components/Modal';
import TelegramModal from './components/TelegramModal';

const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
const today = () => new Date().toISOString().slice(0, 10);

type Page = 'dashboard' | 'customers' | 'transactions' | 'telegram';

function App() {
  const [customers, setCustomers] = useState<Customer[]>(() => loadCustomers());
  const [telegram, setTelegram] = useState<TelegramConfig>(() => loadTelegramConfig());
  const [page, setPage] = useState<Page>('dashboard');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => (localStorage.getItem('nasiyago_theme') as 'dark') || 'light');
  const [drawer, setDrawer] = useState(false);
  const [customerModal, setCustomerModal] = useState<Customer | 'new' | null>(null);
  const [txModal, setTxModal] = useState<{ customer: Customer; type: 'qarz' | 'tolov' } | null>(null);
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);
  const [telegramCustomer, setTelegramCustomer] = useState<Customer | null>(null);
  const [toast, setToast] = useState('');

  useEffect(() => saveCustomers(customers), [customers]);
  useEffect(() => saveTelegramConfig(telegram), [telegram]);
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('nasiyago_theme', theme); }, [theme]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2600); return () => clearTimeout(t); }, [toast]);

  const totalDebt = customers.reduce((s, c) => s + Math.max(0, calculateBalance(c)), 0);
  const totalPaid = customers.reduce((s, c) => s + c.transactions.filter(t => t.type === 'tolov').reduce((n, t) => n + t.amount, 0), 0);
  const debtors = customers.filter(c => calculateBalance(c) > 0);
  const overdue = customers.filter(isOverdue);
  const overdueAmount = overdue.reduce((s, c) => s + calculateBalance(c), 0);

  const notify = (message: string) => setToast(message);
  const updateCustomer = (customer: Customer) => {
    setCustomers(prev => prev.some(c => c.id === customer.id) ? prev.map(c => c.id === customer.id ? customer : c) : [...prev, customer]);
  };

  const deleteCustomer = (customer: Customer) => {
    if (confirm(`${customer.fullName} mijozini o‘chirmoqchimisiz?`)) {
      setCustomers(prev => prev.filter(c => c.id !== customer.id));
      notify('Mijoz o‘chirildi');
    }
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ customers, telegram }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `nasiyago-${today()}.json`; a.click(); URL.revokeObjectURL(url);
  };

  const importRef = useRef<HTMLInputElement>(null);
  const importJson = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (!Array.isArray(data.customers)) throw new Error('Fayl formati noto‘g‘ri');
        setCustomers(data.customers); if (data.telegram) setTelegram(data.telegram); notify('Ma’lumotlar import qilindi');
      } catch (error) { notify(error instanceof Error ? error.message : 'Import xatosi'); }
    }; reader.readAsText(file);
  };

  const navItems: { id: Page; label: string; icon: string }[] = [
    { id: 'dashboard', label: 'Boshqaruv paneli', icon: '▦' }, { id: 'customers', label: 'Mijozlar va Qarzlar', icon: '◉' },
    { id: 'transactions', label: 'Tranzaksiyalar', icon: '⇄' }, { id: 'telegram', label: 'Telegram Bot', icon: '✈' }
  ];
  const pageTitle = navItems.find(n => n.id === page)?.label || '';

  return <div className="app-shell">
    {drawer && <div className="drawer-backdrop" onClick={() => setDrawer(false)} />}
    <aside className={`sidebar ${drawer ? 'open' : ''}`}>
      <div className="brand"><img className="brand-mark" src="/pwa-192x192.png" alt="NasiyaGo" /><div><strong>NasiyaGo</strong><span>Admin Panel</span></div></div>
      <nav>{navItems.map(item => <button key={item.id} className={page === item.id ? 'active' : ''} onClick={() => { setPage(item.id); setDrawer(false); }}><span className="nav-icon">{item.icon}</span>{item.label}</button>)}</nav>
      <div className="sidebar-foot"><span className="status-dot" /> Tizim faol</div>
    </aside>

    <main className="main">
      <header className="topbar">
        <div className="topbar-left"><button className="menu-button" onClick={() => setDrawer(true)}>☰</button><img className="topbar-logo" src="/pwa-192x192.png" alt="" /><h1>{pageTitle}</h1></div>
        <div className="topbar-actions">
          <button className="btn primary top-new" onClick={() => setCustomerModal('new')}>＋ Yangi mijoz</button>
          <button className="btn secondary desktop-action" onClick={exportJson}>↓ JSON Eksport</button>
          <button className="btn secondary desktop-action" onClick={() => importRef.current?.click()}>↑ JSON Import</button>
          <input ref={importRef} type="file" accept="application/json" hidden onChange={e => importJson(e.target.files?.[0])} />
          <button className="icon-button theme-button" onClick={() => setTheme(t => t === 'light' ? 'dark' : 'light')} title="Temani almashtirish">{theme === 'light' ? '☾' : '☀'}</button>
        </div>
      </header>

      <div className="content">
        {page === 'dashboard' && <Dashboard customers={customers} totalDebt={totalDebt} totalPaid={totalPaid} debtors={debtors.length} overdue={overdue} overdueAmount={overdueAmount} onPay={c => setTxModal({ customer: c, type: 'tolov' })} onTelegram={setTelegramCustomer} onAddSample={() => {
          const now = new Date().toISOString();
          const samples: Customer[] = [
            { id: uid(), fullName: 'Aziza Karimova', phone: '+998 90 123 45 67', telegramUsername: '@aziza', addressNote: 'Chilonzor, 15-dvigatel', dueDate: today(), transactions: [{ id: uid(), customerId: '', type: 'qarz' as const, amount: 850000, note: 'Birinchi xarid', date: now }], createdAt: now },
            { id: uid(), fullName: 'Sardor Rahimov', phone: '+998 93 555 10 20', telegramUsername: '@sardor', addressNote: 'Yakkasaroy, 3-uy', dueDate: '2026-12-20', transactions: [{ id: uid(), customerId: '', type: 'qarz' as const, amount: 1250000, note: 'Nasiyaga mahsulot', date: now }], createdAt: now }
          ].map(c => ({ ...c, transactions: c.transactions.map(t => ({ ...t, customerId: c.id })) }));
          setCustomers(prev => [...prev, ...samples]); notify('Namuna mijozlar qo‘shildi');
        }} />}
        {page === 'customers' && <CustomersPage customers={customers} onNew={() => setCustomerModal('new')} onEdit={setCustomerModal} onDelete={deleteCustomer} onTx={setTxModal} onHistory={setHistoryCustomer} onTelegram={setTelegramCustomer} />}
        {page === 'transactions' && <TransactionsPage customers={customers} />}
        {page === 'telegram' && <TelegramSettings config={telegram} onChange={setTelegram} customers={customers} onCustomer={setTelegramCustomer} />}
      </div>
    </main>

    <nav className="bottom-nav" aria-label="Mobil menyu">
      <button className={page === 'dashboard' ? 'active' : ''} onClick={() => setPage('dashboard')}><span>▦</span><small>Boshqaruv</small></button>
      <button className={page === 'customers' ? 'active' : ''} onClick={() => setPage('customers')}><span>◉</span><small>Mijozlar</small></button>
      <button className="bottom-add" onClick={() => setCustomerModal('new')}><span>＋</span><small>Qo'shish</small></button>
      <button className={page === 'transactions' ? 'active' : ''} onClick={() => setPage('transactions')}><span>⇄</span><small>Tranzaksiyalar</small></button>
      <button className={page === 'telegram' ? 'active' : ''} onClick={() => setPage('telegram')}><span>✈</span><small>Telegram</small></button>
    </nav>

    {customerModal && <CustomerModal customer={customerModal === 'new' ? null : customerModal} onClose={() => setCustomerModal(null)} onSave={customer => {
      const isNew = customerModal === 'new';
      updateCustomer(customer); setCustomerModal(null); notify(isNew ? 'Yangi mijoz qo‘shildi' : 'Mijoz ma’lumotlari yangilandi');
      if (isNew && telegram.notifyAdminOnNewCustomer) {
        const initialDebt = customer.transactions.reduce((s,t) => s + (t.type === 'qarz' ? t.amount : -t.amount), 0);
        void sendAdminTelegramMessage(telegram, `🆕 Yangi mijoz qo'shildi!\n👤 Ism: ${customer.fullName}\n📞 Tel: ${customer.phone || '—'}\n📱 Telegram: ${customer.telegramUsername || '—'}\n💰 Boshlang'ich qarz: ${initialDebt} so'm\n📅 Muddat: ${customer.dueDate || '—'}\n📝 Izoh: ${customer.addressNote || '—'}`);
      }
    }} />}
    {txModal && <TransactionModal customer={txModal.customer} type={txModal.type} onClose={() => setTxModal(null)} onSave={(tx) => {
      const updated = { ...txModal.customer, transactions: [...txModal.customer.transactions, tx] };
      setCustomers(prev => prev.map(c => c.id === txModal.customer.id ? updated : c)); setTxModal(null);
      notify(tx.type === 'qarz' ? 'Yangi qarz qo‘shildi' : 'To‘lov qabul qilindi');
      if (telegram.notifyAdminOnTransaction) {
        const title = tx.type === 'qarz' ? '➕ Yangi qarz yozildi' : '✅ To‘lov qabul qilindi';
        void sendAdminTelegramMessage(telegram, `${title}\n👤 Mijoz: ${txModal.customer.fullName}\n💵 Summa: ${formatMoney(tx.amount)}\n💰 Qolgan balans: ${formatMoney(calculateBalance(updated))}\n📝 Izoh: ${tx.note || '—'}`);
      }
    }} />}
    {historyCustomer && <HistoryModal customer={historyCustomer} onClose={() => setHistoryCustomer(null)} onDelete={txId => { setCustomers(prev => prev.map(c => c.id === historyCustomer.id ? { ...c, transactions: c.transactions.filter(t => t.id !== txId) } : c)); setHistoryCustomer({ ...historyCustomer, transactions: historyCustomer.transactions.filter(t => t.id !== txId) }); }} />}
    {telegramCustomer && <TelegramModal customer={telegramCustomer} config={telegram} onConfigChange={setTelegram} onClose={() => setTelegramCustomer(null)} />}
    {toast && <div className="toast">{toast}</div>}
  </div>;
}

function Dashboard({ customers, totalDebt, totalPaid, debtors, overdue, overdueAmount, onPay, onTelegram, onAddSample }: { customers: Customer[]; totalDebt: number; totalPaid: number; debtors: number; overdue: Customer[]; overdueAmount: number; onPay: (c: Customer) => void; onTelegram: (c: Customer) => void; onAddSample: () => void }) {
  const top = [...customers].filter(c => calculateBalance(c) > 0).sort((a, b) => calculateBalance(b) - calculateBalance(a)).slice(0, 5);
  const near = [...overdue].sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')).slice(0, 5);
  return <>
    {!customers.length && <div className="empty-dashboard"><div className="empty-icon">▦</div><h2>Hali mijozlar yo‘q</h2><p>Boshqaruvni boshlash uchun mijoz qo‘shing yoki namuna ma’lumotlardan foydalaning.</p><div><button className="btn primary" onClick={onAddSample}>Namuna mijozlar qo‘shish</button></div></div>}
    <div className="kpi-grid">
      <Kpi title="Jami qolgan qarz" value={formatMoney(totalDebt)} icon="₽" tone="purple" />
      <Kpi title="Jami to‘langan" value={formatMoney(totalPaid)} icon="✓" tone="green" />
      <Kpi title="Faol qarzdorlar" value={String(debtors)} icon="◉" tone="blue" />
      <Kpi title="Muddati o'tganlar" value={String(overdue.length)} sub={formatMoney(overdueAmount)} icon="!" tone="red" />
    </div>
    <div className="dashboard-grid">
      <section className="card"><div className="card-head"><div><h2>Eng ko‘p qarzlar</h2><p>TOP mijozlar</p></div></div><MiniTable customers={top} onPay={onPay} onTelegram={onTelegram} /></section>
      <section className="card"><div className="card-head"><div><h2>Muddati o‘tganlar</h2><p>Shoshilinch qarzdorlar</p></div></div><MiniTable customers={near} onPay={onPay} onTelegram={onTelegram} /></section>
    </div>
  </>;
}

function Kpi({ title, value, sub, icon, tone }: { title: string; value: string; sub?: string; icon: string; tone: string }) {
  return <div className="kpi-card"><div className={`kpi-icon ${tone}`}>{icon}</div><div><p>{title}</p><strong>{value}</strong>{sub && <small>{sub}</small>}</div></div>;
}

function MiniTable({ customers, onPay, onTelegram }: { customers: Customer[]; onPay: (c: Customer) => void; onTelegram: (c: Customer) => void }) {
  if (!customers.length) return <div className="empty">Ma’lumot yo‘q</div>;
  return <div className="mini-list">{customers.map(c => <div className="mini-row" key={c.id}><div className="avatar">{c.fullName.charAt(0)}</div><div className="mini-name"><strong>{c.fullName}</strong><span>{c.phone}</span></div><strong className="mini-money">{formatMoney(calculateBalance(c))}</strong><button className="icon-action pay-action" title="To‘lov" onClick={() => onPay(c)}>−</button><button className="icon-action tg-action" title="Telegram" onClick={() => onTelegram(c)}>✈</button></div>)}</div>;
}

function CustomersPage({ customers, onNew, onEdit, onDelete, onTx, onHistory, onTelegram }: { customers: Customer[]; onNew: () => void; onEdit: (c: Customer) => void; onDelete: (c: Customer) => void; onTx: (v: {customer: Customer; type:'qarz'|'tolov'}) => void; onHistory: (c: Customer) => void; onTelegram: (c: Customer) => void }) {
  const [search, setSearch] = useState(''); const [filter, setFilter] = useState<'all'|'debt'|'overdue'|'paid'>('all');
  const filtered = useMemo(() => customers.filter(c => {
    const balance = calculateBalance(c); const q = search.toLowerCase();
    const matches = `${c.fullName} ${c.phone} ${c.telegramUsername}`.toLowerCase().includes(q);
    const status = filter === 'all' || (filter === 'debt' && balance > 0) || (filter === 'overdue' && isOverdue(c)) || (filter === 'paid' && balance <= 0);
    return matches && status;
  }), [customers, search, filter]);

  return <section className="card table-card"><div className="card-head"><div><h2>Mijozlar ro‘yxati</h2><p>{filtered.length} ta mijoz</p></div><button className="btn primary mobile-new" onClick={onNew}>＋ Yangi mijoz</button></div>
    <div className="toolbar"><label className="search-box">⌕<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Ism, telefon yoki @username qidirish..." /></label><div className="filters"><button className={filter==='all'?'active':''} onClick={() => setFilter('all')}>Barchasi</button><button className={filter==='debt'?'active':''} onClick={() => setFilter('debt')}>Qarzdorlar</button><button className={filter==='overdue'?'active':''} onClick={() => setFilter('overdue')}>Muddati o‘tganlar</button><button className={filter==='paid'?'active':''} onClick={() => setFilter('paid')}>To‘langanlar</button></div></div>
    <div className="mobile-customer-list">{filtered.map(c => {const balance=calculateBalance(c);const overdue=isOverdue(c);return <article className="customer-mobile-card" key={c.id}><div className="customer-mobile-head"><div className="person"><div className="avatar">{c.fullName.charAt(0)}</div><div><strong>{c.fullName}</strong><span>{c.phone}</span></div></div><span className={`badge ${overdue?'danger':balance<=0?'success':'warning'}`}>{overdue?'Muddati o‘tgan':balance<=0?'Yopilgan':'Faol qarz'}</span></div><div className="customer-mobile-grid"><span><small>Telegram</small><strong>{c.telegramUsername||'—'}</strong></span><span><small>Muddati</small><strong>{c.dueDate?new Date(c.dueDate).toLocaleDateString('uz-UZ'):'—'}</strong></span><span><small>Qolgan qarz</small><strong className={balance>0?'debt-money':'paid-money'}>{formatMoney(balance)}</strong></span></div><div className="mobile-card-actions"><button className="btn mini purple" onClick={()=>onTx({customer:c,type:'qarz'})}>＋ Qarz</button><button className="btn mini green" onClick={()=>onTx({customer:c,type:'tolov'})}>− To‘lov</button><button className="btn mini" onClick={()=>onHistory(c)}>Tarix</button><button className="btn mini blue" onClick={()=>onTelegram(c)}>Telegram</button><button className="icon-action" onClick={()=>onEdit(c)}>✎</button><button className="icon-action delete" onClick={()=>onDelete(c)}>⌫</button></div></article>})}{!filtered.length&&<div className="empty">Mijoz topilmadi</div>}</div>
    <div className="table-wrap"><table><thead><tr><th>Mijoz</th><th>Bog‘lanish</th><th>Manzil</th><th>Muddati</th><th>Holat</th><th>Qarz</th><th>Amallar</th></tr></thead><tbody>{filtered.map(c => { const balance = calculateBalance(c); const overdue = isOverdue(c); return <tr key={c.id}><td><div className="person"><div className="avatar">{c.fullName.charAt(0)}</div><strong>{c.fullName}</strong></div></td><td><div className="cell-stack"><span>{c.phone}</span><small>{c.telegramUsername}</small></div></td><td>{c.addressNote || '—'}</td><td>{c.dueDate ? new Date(c.dueDate).toLocaleDateString('uz-UZ') : '—'}</td><td><span className={`badge ${overdue?'danger':balance<=0?'success':'warning'}`}>{overdue?'Muddati o‘tgan':balance<=0?'Yopilgan':'Faol qarz'}</span></td><td><strong className={balance>0?'debt-money':'paid-money'}>{formatMoney(balance)}</strong></td><td><div className="row-actions"><button className="btn mini purple" onClick={() => onTx({customer:c,type:'qarz'})}>＋ Qarz</button><button className="btn mini green" onClick={() => onTx({customer:c,type:'tolov'})}>− To‘lov</button><button className="btn mini" onClick={() => onHistory(c)}>Tarix</button><button className="btn mini blue" onClick={() => onTelegram(c)}>Telegram</button><button className="icon-action" title="Tahrirlash" onClick={() => onEdit(c)}>✎</button><button className="icon-action delete" title="O‘chirish" onClick={() => onDelete(c)}>⌫</button></div></td></tr>; })}{!filtered.length && <tr><td colSpan={7}><div className="empty">Mijoz topilmadi</div></td></tr>}</tbody></table></div>
  </section>;
}

function TransactionsPage({ customers }: { customers: Customer[] }) {
  const [type, setType] = useState<'all'|'qarz'|'tolov'>('all'); const [search, setSearch] = useState('');
  const rows = customers.flatMap(c => c.transactions.map(t => ({ tx: t, customer: c }))).sort((a,b) => b.tx.date.localeCompare(a.tx.date));
  const filtered = rows.filter(r => (type==='all'||r.tx.type===type) && `${r.customer.fullName} ${r.tx.note} ${r.tx.amount}`.toLowerCase().includes(search.toLowerCase()));
  return <section className="card table-card"><div className="card-head"><div><h2>Barcha tranzaksiyalar</h2><p>{filtered.length} ta operatsiya</p></div></div><div className="toolbar"><label className="search-box">⌕<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Mijoz yoki izoh bo‘yicha qidirish..." /></label><div className="filters"><button className={type==='all'?'active':''} onClick={()=>setType('all')}>Barchasi</button><button className={type==='qarz'?'active':''} onClick={()=>setType('qarz')}>Qarzlar</button><button className={type==='tolov'?'active':''} onClick={()=>setType('tolov')}>To‘lovlar</button></div></div><div className="table-wrap"><table><thead><tr><th>Sana</th><th>Mijoz</th><th>Tur</th><th>Izoh</th><th>Summa</th></tr></thead><tbody>{filtered.map(({tx,customer})=><tr key={tx.id}><td>{new Date(tx.date).toLocaleString('uz-UZ',{dateStyle:'medium',timeStyle:'short'})}</td><td><strong>{customer.fullName}</strong></td><td><span className={`badge ${tx.type==='qarz'?'warning':'success'}`}>{tx.type==='qarz'?'Qarz':'To‘lov'}</span></td><td>{tx.note||'—'}</td><td><strong className={tx.type==='qarz'?'debt-money':'paid-money'}>{tx.type==='qarz'?'+':'−'} {formatMoney(tx.amount)}</strong></td></tr>)}{!filtered.length&&<tr><td colSpan={5}><div className="empty">Tranzaksiyalar yo‘q</div></td></tr>}</tbody></table></div></section>;
}

function CustomerModal({ customer, onClose, onSave }: { customer: Customer|null; onClose:()=>void; onSave:(c:Customer)=>void }) {
  const [form,setForm]=useState<Customer>(customer||{id:uid(),fullName:'',phone:'',telegramUsername:'',telegramChatId:'',addressNote:'',dueDate:'',transactions:[],createdAt:new Date().toISOString()});
  const [initialDebt,setInitialDebt]=useState('');
  const set=(k:keyof Customer,v:string)=>setForm(f=>({...f,[k]:v}));
  const submit=(e:React.FormEvent)=>{e.preventDefault(); if(!form.fullName.trim())return; let saved={...form,telegramUsername:form.telegramUsername.trim().startsWith('@')?form.telegramUsername.trim():form.telegramUsername.trim()?`@${form.telegramUsername.trim().replace(/^@/, '')}`:''};const amount=Number(initialDebt);if(!customer&&amount>0){saved={...saved,transactions:[{id:uid(),customerId:saved.id,type:'qarz',amount,note:'Boshlang‘ich qarz',date:new Date().toISOString()}]};}onSave(saved);};
  return <Modal title={customer?'Mijozni tahrirlash':'Yangi mijoz'} onClose={onClose}><form onSubmit={submit} className="form-grid"><label>To‘liq ism *<input required value={form.fullName} onChange={e=>set('fullName',e.target.value)} /></label><label>Telefon<input value={form.phone} onChange={e=>set('phone',e.target.value)} placeholder="+998..." /></label><label>Telegram @username<input value={form.telegramUsername} onChange={e=>set('telegramUsername',e.target.value)} placeholder="@username" /></label><label>Telegram Chat ID (ixtiyoriy)<input value={form.telegramChatId||''} onChange={e=>set('telegramChatId',e.target.value)} /></label><label>Manzil / izoh<input value={form.addressNote} onChange={e=>set('addressNote',e.target.value)} /></label><label>Qaytarish muddati<input type="date" value={form.dueDate} onChange={e=>set('dueDate',e.target.value)} /></label>{!customer&&<label>Boshlang‘ich qarz (so‘m)<input type="number" min="0" value={initialDebt} onChange={e=>setInitialDebt(e.target.value)} placeholder="0" /></label>}<div className="modal-actions"><button type="button" className="btn secondary" onClick={onClose}>Bekor qilish</button><button className="btn primary">Saqlash</button></div></form></Modal>;
}

function TransactionModal({ customer, type, onClose, onSave }: { customer:Customer; type:'qarz'|'tolov'; onClose:()=>void; onSave:(t:Transaction)=>void }) {
  const [amount,setAmount]=useState(''); const [note,setNote]=useState('');
  const submit=(e:React.FormEvent)=>{e.preventDefault();const n=Number(amount); if(n<=0)return; onSave({id:uid(),customerId:customer.id,type,amount:n,note,date:new Date().toISOString()});};
  return <Modal title={type==='qarz'?'Yangi qarz qo‘shish':'To‘lov qabul qilish'} onClose={onClose}><form onSubmit={submit} className="form-grid"><div className="selected-person"><div className="avatar">{customer.fullName.charAt(0)}</div><div><strong>{customer.fullName}</strong><span>Joriy qarz: {formatMoney(calculateBalance(customer))}</span></div></div><label>Summa (so‘m)<input autoFocus required type="number" min="1" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0" /></label><label>Izoh<textarea rows={3} value={note} onChange={e=>setNote(e.target.value)} /></label><div className="modal-actions"><button type="button" className="btn secondary" onClick={onClose}>Bekor qilish</button><button className={`btn ${type==='qarz'?'primary':'green'}`}>{type==='qarz'?'Qarz qo‘shish':'To‘lovni saqlash'}</button></div></form></Modal>;
}

function HistoryModal({ customer, onClose, onDelete }: { customer:Customer; onClose:()=>void; onDelete:(id:string)=>void }) {
  return <Modal title={`${customer.fullName} — tranzaksiyalar tarixi`} onClose={onClose} wide><div className="history-list">{[...customer.transactions].reverse().map(tx=><div className="history-row" key={tx.id}><div className={`history-type ${tx.type}`}>{tx.type==='qarz'?'+':'−'}</div><div className="history-info"><strong>{tx.note||'Izohsiz operatsiya'}</strong><span>{new Date(tx.date).toLocaleString('uz-UZ')}</span></div><strong className={tx.type==='qarz'?'debt-money':'paid-money'}>{formatMoney(tx.amount)}</strong><button className="icon-action delete" title="Yozuvni o‘chirish" onClick={()=>confirm('Bu tranzaksiyani o‘chirmoqchimisiz?')&&onDelete(tx.id)}>⌫</button></div>)}{!customer.transactions.length&&<div className="empty">Tarix bo‘sh</div>}</div></Modal>;
}

function TelegramSettings({ config, onChange, customers, onCustomer }: { config:TelegramConfig; onChange:(c:TelegramConfig)=>void; customers:Customer[]; onCustomer:(c:Customer)=>void }) {
  const [result,setResult]=useState(''); const [syncing,setSyncing]=useState(false);
  const test=async()=>{const r=await testAdminTelegram(config);setResult(r.ok?'Test xabari muvaffaqiyatli yuborildi':`Xatolik: ${r.message}`)};
  const sync=async()=>{setSyncing(true);const map=await syncTelegramChatIds(config.botToken);onChange({...config,usernameToChatId:{...config.usernameToChatId,...map}});setResult(Object.keys(map).length?`${Object.keys(map).length} ta chat ID topildi`:'Chat ID topilmadi. Botga avval /start yoki xabar yuboring.');setSyncing(false)};
  return <div className="settings-grid"><section className="card settings-card"><div className="card-head"><div><h2>Telegram Bot sozlamalari</h2><p>Bot token va administrator</p></div></div><div className="form-grid"><label>Bot Token<input type="password" value={config.botToken} onChange={e=>onChange({...config,botToken:e.target.value})} /></label><label>Admin Chat ID<input value={config.adminChatId} onChange={e=>onChange({...config,adminChatId:e.target.value})} /></label><label className="switch-row"><input type="checkbox" checked={config.notifyAdminOnNewCustomer} onChange={e=>onChange({...config,notifyAdminOnNewCustomer:e.target.checked})}/>Yangi mijoz haqida bildirish</label><label className="switch-row"><input type="checkbox" checked={config.notifyAdminOnTransaction} onChange={e=>onChange({...config,notifyAdminOnTransaction:e.target.checked})}/>Qarz va to‘lov haqida bildirish</label><label>Standart xabar shabloni<textarea rows={5} value={config.defaultMessageTemplate} onChange={e=>onChange({...config,defaultMessageTemplate:e.target.value})} /></label><p className="hint">O‘zgaruvchilar: <code>{'{ism}'}</code> <code>{'{qarz}'}</code> <code>{'{muddat}'}</code></p><div className="modal-actions"><button className="btn secondary" onClick={sync} disabled={syncing}>{syncing?'Sinxronlanmoqda...':'Chat ID sinxronlash'}</button><button className="btn primary" onClick={test}>Test xabar yuborish</button></div>{result&&<div className="telegram-result">{result}</div>}</div></section><section className="card settings-card"><div className="card-head"><div><h2>Mijozlarga xabar</h2><p>Mijozni tanlang</p></div></div><div className="mini-list">{customers.map(c=><div className="mini-row" key={c.id}><div className="avatar">{c.fullName.charAt(0)}</div><div className="mini-name"><strong>{c.fullName}</strong><span>{c.telegramUsername||'Username yo‘q'}</span></div><button className="icon-action tg-action" onClick={()=>onCustomer(c)}>✈</button></div>)}{!customers.length&&<div className="empty">Mijozlar yo‘q</div>}</div></section></div>;
}

export default App;
