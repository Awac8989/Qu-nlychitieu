import {Model, type Relation} from '@nozbe/watermelondb';
import {date, field, immutableRelation, readonly, text} from '@nozbe/watermelondb/decorators';
import type {User} from './User';

/** Internal money transfer between two accounts/wallets of the same user (schema v8). */
export class AccountTransfer extends Model {
  static table = 'account_transfers';

  static associations = {
    users: {type: 'belongs_to' as const, key: 'user_id'},
  };

  @text('user_id') userId!: string;
  @text('from_account_id') fromAccountId!: string;
  @text('to_account_id') toAccountId!: string;
  @field('amount') amount!: number;
  @text('date') date!: string;
  @text('note') note!: string;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;

  @immutableRelation('users', 'user_id') user!: Relation<User>;
}
