import { useEffect, useState } from 'react';
import Modal from './Modal';
import type { Customer, TelegramConfig } from '../types';
import { calculateBalance, formatMoney, sendTelegramMessage, syncTelegramChatIds } from '../utils/storage';

export default function TelegramModal({ customer, config, onConfigChange, onClose }: { customer: Customer; config: TelegramConfig; onConfigChange: (c: TelegramConfig) => void; onClose: () => void }) {
  const [recipient, setRecipient] = useState(customer.telegramUsername || customer.telegramChatId || '');
  const [text, setText] = useState(config.defaultMessageTemplate);
  const [result, setResult] = useState<{ok:boolean; message:string; fallbackUrl:string}|null>(null);
  const [syncing, setSyncing] = useState(false);

  const applyTemplate = (template: string) => {
    setText(template
      .replaceAll('{ism}', customer.fullName)
      .replaceAll('{qarz}', formatMoney(calculateBalance(customer)))
      .replaceAll('{muddat}', customer.dueDate ? new Date(customer.dueDate).toLocaleDateString('uz-UZ') : 'ko\'rsatilmagan'));
  };

  useEffect(() => { applyTemplate(config.defaultMessageTemplate); }, [customer, config.defaultMessageTemplate]);

  const sync = async () => {
    setSyncing(true);
    const map = await syncTelegramChatIds(config.botToken);
    if (Object.keys(map).length) onConfigChange({ ...config, usernameToChatId: { ...config.usernameToChatId, ...map } });
    setSyncing(false);
  };

  const send = async () => setResult(await sendTelegramMessage(config, recipient, text));

  return <Modal title="Telegram xabar" onClose={onClose} wide>
    <div className="form-grid">
      <label>Qabul qiluvchi (@username yoki Chat ID)<input value={recipient} onChange={e => setRecipient(e.target.value)} placeholder="@username yoki 123456789" /></label>
      <div className="template-row">
        <button type="button" className="btn soft" onClick={() => applyTemplate('Assalomu alaykum, {ism}! Sizning joriy qarzingiz {qarz}. Iltimos, muddatga qadar to\'lovni amalga oshiring. Muddat: {muddat}.')}>Qarz eslatmasi</button>
        <button type="button" className="btn soft warning-soft" onClick={() => applyTemplate('{ism}, muddatingiz o\'tdi. Qolgan qarz: {qarz}. Iltimos, qarzni yopish uchun bog\'laning.')}>Muddat o'tdi</button>
        <button type="button" className="btn soft success-soft" onClick={() => applyTemplate('Rahmat, {ism}! To\'lovingiz qabul qilindi. Joriy qarz: {qarz}.')}>To'lov uchun rahmat</button>
      </div>
      <label>Xabar matni<textarea rows={7} value={text} onChange={e => setText(e.target.value)} /></label>
    </div>
    {result && <div className={`notice ${result.ok ? 'success' : 'danger'}`}><strong>{result.ok ? 'Muvaffaqiyatli' : 'Xatolik'}</strong> — {result.message}{result.fallbackUrl && <a href={result.fallbackUrl} target="_blank" rel="noreferrer"> Zaxira havola</a>}</div>}
    <div className="modal-actions">
      <button className="btn secondary" onClick={sync} disabled={syncing || !config.botToken}>{syncing ? 'Sinxronlanmoqda...' : 'Chat ID sinxronlash'}</button>
      <button className="btn primary" onClick={send}>Telegramga yuborish</button>
    </div>
  </Modal>;
}
