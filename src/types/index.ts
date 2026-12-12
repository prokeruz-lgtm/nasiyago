export type Transaction = {
  id: string;
  customerId: string;
  type: 'qarz' | 'tolov';
  amount: number;
  note: string;
  date: string;
};

export type Customer = {
  id: string;
  fullName: string;
  phone: string;
  telegramUsername: string;
  telegramChatId?: string;
  addressNote: string;
  dueDate: string;
  transactions: Transaction[];
  createdAt: string;
};

export type TelegramConfig = {
  botToken: string;
  adminChatId: string;
  notifyAdminOnNewCustomer: boolean;
  notifyAdminOnTransaction: boolean;
  defaultMessageTemplate: string;
  usernameToChatId: Record<string, string>;
};

export type TelegramSendResult = {
  ok: boolean;
  message: string;
  fallbackUrl: string;
};
