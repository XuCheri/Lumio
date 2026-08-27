import type { LedgerEntryDto, WalletDto } from "./dto";

export type WalletRecord = {
  userId: string;
  diamonds: number;
  gachaTickets: number;
  updatedAt: Date;
};

export type LedgerRecord = {
  id: string;
  kind: string;
  title: string;
  diamonds: number;
  tickets: number;
  createdAt: Date;
};

export function mapWallet(wallet: WalletRecord): WalletDto {
  return {
    userId: wallet.userId,
    diamonds: Math.max(0, wallet.diamonds),
    gachaTickets: Math.max(0, wallet.gachaTickets),
    balanceCny: 0,
    updatedAt: wallet.updatedAt.toISOString(),
  };
}

export function mapLedgerEntry(entry: LedgerRecord): LedgerEntryDto {
  return {
    id: entry.id,
    kind: entry.kind as LedgerEntryDto["kind"],
    title: entry.title,
    diamonds: entry.diamonds,
    tickets: entry.tickets,
    createdAt: entry.createdAt.toISOString(),
  };
}
