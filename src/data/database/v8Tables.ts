import type {ColumnSchema} from '@nozbe/watermelondb';
import {TIMESTAMP_COLUMNS} from './v5Tables';

interface TableDefinition {
  name: string;
  columns: ColumnSchema[];
  unsafeSql?: (sql: string) => string;
}

/**
 * Schema v8: composite index for listing/querying a user's wallet transfers by date.
 */
export const ACCOUNT_TRANSFERS_USER_DATE_INDEX_SQL =
  'create index if not exists "account_transfers_user_date_idx" on "account_transfers" ("user_id", "date");';

/**
 * Schema v8 table: internal transfers between two of a user's wallets (e.g. Bank <-> Cash).
 * Kept separate from expenses/incomes so PeriodSummary, budgets, and reports stay untouched.
 */
const accountTransfersTableSchema: TableDefinition = {
  name: 'account_transfers',
  columns: [
    {name: 'user_id', type: 'string', isIndexed: true},
    {name: 'from_account_id', type: 'string', isIndexed: true},
    {name: 'to_account_id', type: 'string', isIndexed: true},
    {name: 'amount', type: 'number'},
    {name: 'date', type: 'string', isIndexed: true},
    {name: 'note', type: 'string'},
    ...TIMESTAMP_COLUMNS,
  ],
  unsafeSql: sql => sql + ACCOUNT_TRANSFERS_USER_DATE_INDEX_SQL,
};

export const V8_TABLES: readonly TableDefinition[] = [accountTransfersTableSchema];

/** Columns added to existing tables in schema v8 (placed at the end to match ALTER TABLE ADD COLUMN). */
export const V8_ADDED_COLUMNS: Readonly<Record<string, readonly ColumnSchema[]>> = {
  debts: [{name: 'account_id', type: 'string', isOptional: true, isIndexed: true}],
  recurring_rules: [{name: 'account_id', type: 'string', isOptional: true, isIndexed: true}],
};
