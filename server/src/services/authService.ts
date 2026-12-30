import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Repository } from '../db/repository.js';
import { PublicUser, UserRecord, UserRole } from '../types/index.js';
import { verifyPassword } from './password.js';

export interface TokenPayload {
  sub: string;
  role: UserRole;
  email: string;
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    title: user.title,
  };
}

export class AuthService {
  constructor(private readonly repo: Repository) {}

  async authenticate(email: string, password: string): Promise<{ token: string; user: PublicUser } | null> {
    if (!email || !password) return null;
    const user = await this.repo.findUserByEmail(email.toLowerCase().trim());
    if (!user) return null;
    if (!verifyPassword(password, user.passwordHash)) return null;

    const payload: TokenPayload = {
      sub: user.id,
      role: user.role,
      email: user.email,
    };
    const token = jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] });
    return { token, user: toPublicUser(user) };
  }

  /**
   * Verifies the signed JWT and reloads the user from the database so identity
   * and role always come from trusted server state — never from client input.
   */
  async verifyToken(token: string): Promise<PublicUser | null> {
    try {
      const decoded = jwt.verify(token, env.jwtSecret) as TokenPayload;
      if (!decoded?.sub) return null;
      const user = await this.repo.findUserById(decoded.sub);
      if (!user) return null;
      return toPublicUser(user);
    } catch {
      return null;
    }
  }
}
