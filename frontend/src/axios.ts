import axios, {
  AxiosError,
  CanceledError,
  InternalAxiosRequestConfig,
} from 'axios';
import { useAuthStore } from '@/store/useAuthStore';
import { redirectToLocalizedLogin } from '@/lib/authRecoveryNavigation';

const axiosApi = axios.create({
  baseURL: '/api',
  withCredentials: true,
});

type Session = {
  accountId: string | null;
  accessToken: string | null;
};

type AccountRequest = InternalAxiosRequestConfig & {
  expectedAccountId?: string;
  sentAccountId?: string | null;
  sentToken?: string | null;
  _retry?: boolean;
};

let activeRefresh: {
  owner: Session;
  promise: Promise<string>;
} | null = null;
let lastRefresh: { owner: Session; accessToken: string } | null = null;

function currentSession(): Session {
  const { user, accessToken } = useAuthStore.getState();
  return { accountId: user?.id ?? null, accessToken };
}

function sameSession(first: Session, second: Session) {
  return (
    first.accountId === second.accountId &&
    first.accessToken === second.accessToken
  );
}

export function isRefreshTokenRotation(
  accountId: string,
  previousToken: string,
  nextToken: string,
) {
  return (
    lastRefresh?.owner.accountId === accountId &&
    lastRefresh.owner.accessToken === previousToken &&
    lastRefresh.accessToken === nextToken
  );
}

async function refreshSession(owner: Session) {
  try {
    const { data } = await axios.post<{
      accessToken: string;
      user?: { id: string };
    }>('/api/auth/refresh', {}, { withCredentials: true });

    if (
      !sameSession(owner, currentSession()) ||
      (data.user && owner.accountId && data.user.id !== owner.accountId)
    ) {
      throw new CanceledError('Authentication session changed');
    }

    lastRefresh = { owner, accessToken: data.accessToken };
    useAuthStore.getState().updateToken(data.accessToken);
    return data.accessToken;
  } catch (error) {
    if (!sameSession(owner, currentSession())) {
      throw new CanceledError('Authentication session changed');
    }
    if (error instanceof CanceledError) throw error;

    await useAuthStore.getState().expireSession();
    if (!currentSession().accountId && !currentSession().accessToken) {
      redirectToLocalizedLogin();
    }
    throw error;
  }
}

function getRefreshedToken(owner: Session): Promise<string> {
  if (activeRefresh) {
    if (!sameSession(activeRefresh.owner, owner)) {
      return Promise.reject(
        new CanceledError('Authentication session changed'),
      );
    }
    return activeRefresh.promise;
  }

  const promise = refreshSession(owner);
  activeRefresh = { owner, promise };
  const clear = () => {
    if (activeRefresh?.promise === promise) activeRefresh = null;
  };
  void promise.then(clear, clear);
  return promise;
}

axiosApi.interceptors.request.use((config: AccountRequest) => {
  const session = currentSession();
  if (
    (config.expectedAccountId &&
      config.expectedAccountId !== session.accountId) ||
    (config._retry && config.sentAccountId !== session.accountId)
  ) {
    throw new CanceledError('Authentication session changed');
  }
  config.sentAccountId = session.accountId;
  config.sentToken = session.accessToken;
  if (session.accessToken && config.headers) {
    config.headers.Authorization = `Bearer ${session.accessToken}`;
  }
  return config;
});

axiosApi.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const request = error.config as AccountRequest | undefined;
    if (
      error.response?.status !== 401 ||
      !request ||
      request._retry ||
      !request.headers.get('Authorization') ||
      request.url?.includes('/auth/')
    ) {
      return Promise.reject(error);
    }

    const owner = currentSession();
    if (
      request.sentAccountId !== owner.accountId ||
      (request.expectedAccountId &&
        request.expectedAccountId !== owner.accountId)
    ) {
      throw new CanceledError('Authentication session changed');
    }

    // Mark the logical request before joining recovery. Every waiter observes
    // the same validated result and can replay at most once.
    request._retry = true;
    const accessToken =
      request.sentToken &&
      owner.accessToken &&
      request.sentToken !== owner.accessToken
        ? owner.accessToken
        : await getRefreshedToken(owner);

    if (
      currentSession().accountId !== owner.accountId ||
      currentSession().accessToken !== accessToken
    ) {
      throw new CanceledError('Authentication session changed');
    }
    if (request.headers) {
      request.headers.Authorization = `Bearer ${accessToken}`;
    }
    return axiosApi(request);
  },
);

export default axiosApi;
