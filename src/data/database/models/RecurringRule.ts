import {Model} from '@nozbe/watermelondb';
import {date, field, readonly, text} from '@nozbe/watermelondb/decorators';

/** Recurring expense/income template (schema v6). */
export class RecurringRule extends Model {
  static table = 'recurring_rules';

  @text('user_id') userId!: string;
  @text('kind') kind!: string;
  @text('title') title!: string;
  @field('amount') amount!: number;
  @text('category_id') categoryId!: string;
  @text('frequency') frequency!: string;
  @field('day_of_period') dayOfPeriod!: number;
  @text('next_due_date') nextDueDate!: string;
  @field('is_active') isActive!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
  @text('account_id') accountId?: string | null;
}
