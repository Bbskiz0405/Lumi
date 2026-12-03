/** owed_to_me = 別人欠我；i_owe = 我欠別人。 */
export type DebtDirection = 'owed_to_me' | 'i_owe';

/**
 * 欠款是獨立的帳，不算收支；還清時才（選擇性地）補一筆記帳，
 * transaction_id 指向那筆，取消還清時一起刪掉。
 */
export interface Debt {
  id: string;
  entry_id: string | null;
  direction: DebtDirection;
  person: string;
  amount: number;
  note: string;
  created_at: string;
  settled_at: string | null;
  transaction_id: string | null;
}

export interface DebtDraft {
  direction: DebtDirection;
  person: string;
  amount: number;
  note: string;
}

/** 每個人的未還淨額：正數 = 對方欠我，負數 = 我欠對方。 */
export interface DebtBalance {
  person: string;
  net: number;
  count: number;
}

export interface DebtSummary {
  owedToMe: number;
  iOwe: number;
  people: DebtBalance[];
}
