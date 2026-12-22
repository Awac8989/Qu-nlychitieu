import {Model} from '@nozbe/watermelondb';
import {date, field, readonly, text} from '@nozbe/watermelondb/decorators';

/** Offline debt payment/collection reminder (schema v7). */
export class DebtReminder extends Model {
  static table = 'debt_reminders';

  @text('user_id') userId!: string;
  @text('debtor_id') debtorId!: string;
  @text('debt_id') debtId!: string | null;
  @text('direction') direction!: string;
  @field('amount') amount!: number;
  @text('note') note!: string;
  @text('due_date') dueDate!: string;
  @field('due_at') dueAt!: number;
  @text('status') status!: string;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
