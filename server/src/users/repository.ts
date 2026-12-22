import type { User } from '../generated/prisma/client.js';

export type { User };

/** Data access for users. Routes depend on this interface, so tests can use an in-memory fake. */
export interface UserRepository {
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  /** Returns null when the email is already taken. */
  createAdult(data: {
    email: string;
    passwordHash: string;
    displayName: string;
  }): Promise<User | null>;
  createChild(data: { parentId: string; passwordHash: string; displayName: string }): Promise<User>;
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
}

export function toPublicUser(user: User): PublicUser {
  return { id: user.id, displayName: user.displayName, isChild: isChild(user) };
}

/** A child profile is a user with a guardian; there is no separate role column. */
export function isChild(user: User): boolean {
  return user.parentId !== null;
}

/** The guardian at the head of a user's family: their parent, or themself for an adult. */
export function familyIdOf(user: User): string {
  return user.parentId ?? user.id;
}
