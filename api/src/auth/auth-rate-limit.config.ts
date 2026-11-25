type AuthEndpoint = 'login' | 'register' | 'forgotPassword' | 'resetPassword';

type AuthRateLimit = {
  limit: number;
  ttl: number;
};

function readPositiveInteger(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
): number {
  const raw = env[name];

  if (raw === undefined) {
    return fallback;
  }

  if (!/^[1-9]\d*$/.test(raw)) {
    throw new Error(`${name} must be a positive safe integer`);
  }

  const value = Number(raw);

  if (!Number.isSafeInteger(value)) {
    throw new Error(`${name} must be a positive safe integer`);
  }

  return value;
}

export function getAuthRateLimits(
  env: NodeJS.ProcessEnv = process.env,
): Record<AuthEndpoint, AuthRateLimit> {
  return {
    login: {
      limit: readPositiveInteger(env, 'AUTH_LOGIN_LIMIT', 5),
      ttl: readPositiveInteger(env, 'AUTH_LOGIN_TTL_MS', 60_000),
    },
    register: {
      limit: readPositiveInteger(env, 'AUTH_REGISTER_LIMIT', 3),
      ttl: readPositiveInteger(env, 'AUTH_REGISTER_TTL_MS', 60_000),
    },
    forgotPassword: {
      limit: readPositiveInteger(env, 'AUTH_FORGOT_PASSWORD_LIMIT', 3),
      ttl: readPositiveInteger(env, 'AUTH_FORGOT_PASSWORD_TTL_MS', 60_000),
    },
    resetPassword: {
      limit: readPositiveInteger(env, 'AUTH_RESET_PASSWORD_LIMIT', 10),
      ttl: readPositiveInteger(env, 'AUTH_RESET_PASSWORD_TTL_MS', 60_000),
    },
  };
}

export function authThrottle(endpoint: AuthEndpoint) {
  return {
    default: {
      limit: () => getAuthRateLimits()[endpoint].limit,
      ttl: () => getAuthRateLimits()[endpoint].ttl,
      blockDuration: () => getAuthRateLimits()[endpoint].ttl,
    },
  };
}
