import type {ColumnSchema} from '@nozbe/watermelondb';
import {TIMESTAMP_COLUMNS} from './v5Tables';

interface TableDefinition {
  name: string;
  columns: ColumnSchema[];
}

/**
 * Schema v7 table: offline payment/collection reminders tied to a debtor
 * (and optionally linked to a specific debt entry).
 */
export const V7_TABLES: readonly TableDefinition[] = [
  {
    name: 'debt_reminders',
    columns: [
      {name: 'user_id', type: 'string', isIndexed: true},
      {name: 'debtor_id', type: 'string', isIndexed: true},
      {name: 'debt_id', type: 'string', isOptional: true, isIndexed: true},
      {name: 'direction', type: 'string'},
      {name: 'amount', type: 'number'},
      {name: 'note', type: 'string'},
      {name: 'due_date', type: 'string', isIndexed: true},
      {name: 'due_at', type: 'number', isIndexed: true},
      {name: 'status', type: 'string', isIndexed: true},
      ...TIMESTAMP_COLUMNS,
    ],
  },
];
