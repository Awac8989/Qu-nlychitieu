import type {ColumnSchema} from '@nozbe/watermelondb';
import {TIMESTAMP_COLUMNS} from './v5Tables';

interface TableDefinition {
  name: string;
  columns: ColumnSchema[];
}

/**
 * Schema v6 table: recurring expense/income templates evaluated locally with
 * explicit user confirmation (no silent background writes).
 */
export const V6_TABLES: readonly TableDefinition[] = [
  {
    name: 'recurring_rules',
    columns: [
      {name: 'user_id', type: 'string', isIndexed: true},
      {name: 'kind', type: 'string'},
      {name: 'title', type: 'string'},
      {name: 'amount', type: 'number'},
      {name: 'category_id', type: 'string', isIndexed: true},
      {name: 'frequency', type: 'string'},
      {name: 'day_of_period', type: 'number'},
      {name: 'next_due_date', type: 'string', isIndexed: true},
      {name: 'is_active', type: 'boolean', isIndexed: true},
      ...TIMESTAMP_COLUMNS,
    ],
  },
];
