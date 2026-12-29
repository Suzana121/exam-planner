# Account types (stage 7b)

- **Schema:** `enum AccountType` and `User.accountType`, no DB default (every create names a
  type; `createChild` always sets `PUPIL`). Migration `20261225140000_account_type` backfilled
  `PUPIL` for child profiles, `PARENT` for adults with children, else `STUDENT`. The server's
  one list of types is Prisma's generated `AccountType` object (`z.enum(AccountType, …)`).
- **API:** `POST /api/auth/register` requires `accountType` (message: "בחרו סוג חשבון: …",
  which lists no labels). `PublicUser` (session `user` and `profiles`, `/api/children`) carries
  `accountType`. `PATCH /api/auth/me { accountType }` returns the session; a child profile
  gets a 403, checked in the route. `UserRepository.setAccountType` updates adults only
  (`parentId: null`) and returns null for a child or an unknown id, in both implementations
  (in-memory twin tested in `test/services.test.ts`).
- **Prisma errors:** `db/prismaErrors.ts` has the codes (`UNIQUE_VIOLATION`,
  `FOREIGN_KEY_VIOLATION`, `RECORD_NOT_FOUND`), `isPrismaError` and `nullOn(code, query)`;
  the exams, users and study repositories use it.
- **Client:** labels, tile copy, `icon` and `ownListTitle` per type in `lib/accountTypes.ts`
  (a teacher's Home list is "החומרים שלי"). Register shows "מי אתם?" as native radios in a
  `fieldset.choice-group.type-tiles` (tiles built on `.choice`), nothing preselected, no
  `required`: the form's `onSubmit` checks for a type before sending, stops the submit (what was
  typed stays) and shows its own message on the group; server errors go to the form's
  `FormError`. `shell/nav.ts`: `roleOf` is the account type or `child` (by `isChild`);
  `showsChildren` (a PARENT, or any adult with child profiles) adds "הילדים", and Home uses it
  too: a PARENT without children gets the family section as an invitation to add a profile.
  `accountMenu(session)` (`changeType`, `addChild`) is computed once per shell render and
  passed to both account areas. Since 7c every role also has "הכיתות שלי".
  "סוג החשבון" is a plain controlled `.field` select in the shell's account area (sidebar and
  the phone's "החשבון" popover), disabled while saving, hidden for child profiles.
