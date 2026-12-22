export type UserRole = 'USER' | 'MANAGER' | 'ADMIN' | 'WAREHOUSE';

export type UserType = 'INDIVIDUAL' | 'COMPANY';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  phone: string | null;
  role: UserRole;
  userType: UserType;
  companyName: string | null;
  inn: string | null;
  okpo: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RegisterCredentials {
  email: string;
  username: string;
  password: string;
  displayName?: string;
}

export interface LoginCredentials {
  email?: string;
  username?: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  user: AuthUser;
}

export interface RefreshResponse {
  accessToken: string;
  tokenType: 'Bearer';
}

export interface GoogleLoginCredentials {
  idToken: string;
  password?: string;
}

export type GoogleLoginResult =
  | 'success'
  /** An account with this email exists: its password links Google to it. */
  | 'passwordRequired'
  | 'passwordInvalid'
  | 'unauthorized'
  | 'rateLimit'
  | 'network'
  | 'error';
