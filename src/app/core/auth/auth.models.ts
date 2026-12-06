/** Mirrors the API's role codes. */
export enum RoleCode {
  ADMIN = 'ADMIN',
  USER = 'USER',
}

export interface AuthUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber: string | null;
  role: RoleCode;
  isActive: boolean;
  isEmailVerified: boolean;
  isLocked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** `data` of POST /auth/login, /auth/refresh and /auth/change-password. */
export interface AuthSession {
  accessToken: string;
  tokenType: 'Bearer';
  /** Seconds. */
  expiresIn: number;
  user: AuthUser;
}

export interface RegisterRequest {
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber?: string;
  password: string;
}

export interface UpdateProfileRequest {
  firstName?: string;
  lastName?: string;
  mobileNumber?: string;
}
