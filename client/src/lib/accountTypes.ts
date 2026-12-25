import type { AccountType } from '../api/auth';
import type { IconName } from '../shell/Icon';

export interface AccountTypeOption {
  value: AccountType;
  /** Gender-neutral, as shown under the name and on the sign-up tiles. */
  label: string;
  /** One plain sentence for the sign-up tile. */
  description: string;
  /** The sign-up tile's icon. */
  icon: IconName;
  /** Home's title for the profile's own list. */
  ownListTitle: string;
}

/** In the order the sign-up screen shows them (the order of the Prisma enum). */
export const ACCOUNT_TYPE_OPTIONS: readonly AccountTypeOption[] = [
  {
    value: 'STUDENT',
    label: 'סטודנט/ית',
    description: 'לומדים למבחנים באוניברסיטה או במכללה.',
    icon: 'cap',
    ownListTitle: 'המבחנים שלי',
  },
  {
    value: 'PUPIL',
    label: 'תלמיד/ה',
    description: 'לומדים לבחינות ולמבחנים בבית הספר.',
    icon: 'book',
    ownListTitle: 'המבחנים שלי',
  },
  {
    value: 'PARENT',
    label: 'הורה',
    description: 'עוקבים אחרי הלמידה של הילדים ומכינים להם מבחנים.',
    icon: 'family',
    ownListTitle: 'המבחנים שלי',
  },
  {
    value: 'TEACHER',
    label: 'מורה',
    description: 'פותחים כיתות, משתפים חומר ורואים מי צריך עזרה.',
    icon: 'board',
    // A teacher prepares material here until classrooms (7c).
    ownListTitle: 'החומרים שלי',
  },
];

const OPTION_OF = Object.fromEntries(
  ACCOUNT_TYPE_OPTIONS.map((option) => [option.value, option]),
) as Record<AccountType, AccountTypeOption>;

export const ACCOUNT_TYPE_LABEL = Object.fromEntries(
  ACCOUNT_TYPE_OPTIONS.map((option) => [option.value, option.label]),
) as Record<AccountType, string>;

export function ownListTitle(accountType: AccountType): string {
  return OPTION_OF[accountType].ownListTitle;
}
