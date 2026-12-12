import type { Customer, TelegramConfig, TelegramSendResult } from '../types';

const CUSTOMER_KEY = 'nasiyago_customers';
const TELEGRAM_KEY = 'nasiyago_telegram';

const DEFAULT_TELEGRAM: TelegramConfig = {
  botToken: '7438263506:AAGsZxUoR8Vel5b6pvoE8ClyVv-g0FDJaS0',
  adminChatId: '7931417029',
  notifyAdminOnNewCustomer: true,
  notifyAdminOnTransaction: true,
  defaultMessageTemplate: 'Assalomu alaykum, {ism}!\nHozirgi qarzingiz: {qarz}.\nMuddat: {muddat}.',
  usernameToChatId: {}
};

export const loadCustomers = (): Customer[] => {
  try { return JSON.parse(localStorage.getItem(CUSTOMER_KEY) || '[]') as Customer[]; }
  catch { return []; }
};

export const saveCustomers = (customers: Customer[]) => {
  localStorage.setItem(CUSTOMER_KEY, JSON.stringify(customers));
};

export const loadTelegramConfig = (): TelegramConfig => {
  try {
    const stored = JSON.parse(localStorage.getItem(TELEGRAM_KEY) || 'null') as Partial<TelegramConfig> | null;
    return { ...DEFAULT_TELEGRAM, ...(stored || {}) };
  } catch {
    return { ...DEFAULT_TELEGRAM };
  }
};

export const saveTelegramConfig = (config: TelegramConfig) => {
  localStorage.setItem(TELEGRAM_KEY, JSON.stringify(config));
};

export const formatMoney = (amount: number) => `${Math.round(amount).toLocaleString('uz-UZ').replace(/,/g, ' ')} so'm`;

export const calculateBalance = (customer: Customer) =>
  customer.transactions.reduce((sum, tx) => sum + (tx.type === 'qarz' ? tx.amount : -tx.amount), 0);

export const isOverdue = (customer: Customer) =>
  calculateBalance(customer) > 0 && !!customer.dueDate && new Date(customer.dueDate + 'T23:59:59') < new Date();

export const cleanTelegramUsername = (recipient: string) => recipient.trim().replace(/^@/, '').trim();

export const makeFallbackUrl = (recipient: string, text: string) => {
  const clean = cleanTelegramUsername(recipient);
  return `https://t.me/${encodeURIComponent(clean)}?text=${encodeURIComponent(text)}`;
};

export const sendTelegramMessage = async (
  config: TelegramConfig,
  recipient: string,
  text: string
): Promise<TelegramSendResult> => {
  const fallbackUrl = makeFallbackUrl(recipient, text);
  const trimmed = recipient.trim();
  let chatId = /^-?\d+$/.test(trimmed) ? trimmed : '';

  if (!chatId && trimmed.startsWith('@')) {
    const clean = cleanTelegramUsername(trimmed).toLowerCase();
    const foundKey = Object.keys(config.usernameToChatId).find(k => k.replace(/^@/, '').toLowerCase() === clean);
    if (foundKey) chatId = config.usernameToChatId[foundKey];
  }

  if (!config.botToken) {
    return { ok: false, message: 'Bot token kiritilmagan', fallbackUrl };
  }
  if (!chatId) {
    return { ok: false, message: 'Chat ID topilmadi. @username uchun avval sinxronlash qiling.', fallbackUrl };
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${config.botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text })
    });
    const data = await response.json() as { ok?: boolean; description?: string };
    if (response.ok && data.ok) return { ok: true, message: 'Xabar Telegramga yuborildi', fallbackUrl };
    return { ok: false, message: data.description || `Telegram xatosi (${response.status})`, fallbackUrl };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Tarmoq xatosi', fallbackUrl };
  }
};

export const sendAdminTelegramMessage = async (config: TelegramConfig, text: string): Promise<TelegramSendResult> =>
  sendTelegramMessage(config, config.adminChatId || '7931417029', text);

export const testAdminTelegram = (config: TelegramConfig) =>
  sendAdminTelegramMessage(config, '✅ NasiyaGo test xabari\nTelegram bot ulanishi muvaffaqiyatli ishlayapti.');

export const syncTelegramChatIds = async (botToken: string): Promise<Record<string, string>> => {
  if (!botToken) return {};
  const response = await fetch(`https://api.telegram.org/bot${botToken}/getUpdates`);
  const data = await response.json() as { ok?: boolean; result?: Array<{ message?: { from?: { username?: string }; chat?: { id?: number } }; my_chat_member?: { from?: { username?: string }; chat?: { id?: number } } }> };
  if (!response.ok || !data.ok) return {};
  const map: Record<string, string> = {};
  for (const update of data.result || []) {
    const source = update.message?.from || update.my_chat_member?.from;
    const chat = update.message?.chat || update.my_chat_member?.chat;
    if (source?.username && chat?.id !== undefined) map[`@${source.username}`] = String(chat.id);
  }
  return map;
};
