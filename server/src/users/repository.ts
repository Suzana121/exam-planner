import type { AccountType, User } from '../generated/prisma/client.js';

export type { AccountType, User };

/** A child profile created by a guardian is always a pupil. */
export const CHILD_ACCOUNT_TYPE = 'PUPIL' satisfies AccountType;

/** Data access for users. Routes depend on this interface, so tests can use an in-memory fake. */
export interface UserRepository {
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  /** Returns null when the email is already taken. */
  createAdult(data: {
    email: string;
    passwordHash: string;
    displayName: string;
    accountType: AccountType;
  }): Promise<User | null>;
  /** Always a PUPIL. */
  createChild(data: { parentId: string; passwordHash: string; displayName: string }): Promise<User>;
  /** Adults only. Returns the updated user, or null for a child profile or an unknown id. */
  setAccountType(id: string, accountType: AccountType): Promise<User | null>;
  /** Oldest first, so the profile picker keeps a stable order. */
  listChildren(parentId: string): Promise<User[]>;
  /** The guardian first, then their children oldest first. One query. */
  listFamily(familyId: string): Promise<User[]>;
  /** Deletes only a child of this parent. Returns false when there was no such child. */
  deleteChild(parentId: string, childId: string): Promise<boolean>;
}

/** What the API ever sends about a user. Never includes the password hash. */
export interface PublicUser {
  id: string;
  displayName: string;
  isChild: boolean;
  accountType: AccountType;
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    displayName: user.displayName,
    isChild: isChild(user),
    accountType: user.accountType,
  };
}

/**
 * A child profile is a user with a guardian. `accountType` only shapes what the app shows;
 * who may manage whom always comes from `parentId`.
 */
export function isChild(user: User): boolean {
  return user.parentId !== null;
}

/** The guardian at the head of a user's family: their parent, or themself for an adult. */
export function familyIdOf(user: User): string {
  return user.parentId ?? user.id;
}
