import { OAuth2Client } from 'google-auth-library';
import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { GoogleIdentityService } from './google-identity.service.js';

describe('GoogleIdentityService', () => {
  let service: GoogleIdentityService;
  let verifyIdToken: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'test-google-client-id');
    service = new GoogleIdentityService();
    verifyIdToken = vi.spyOn(OAuth2Client.prototype, 'verifyIdToken');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('verifies the token audience and returns the Google identity', async () => {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-123',
        email: ' PERSON@EXAMPLE.COM ',
        email_verified: true,
        name: 'Person Example',
        iss: 'https://accounts.google.com',
      }),
    } as never);

    await expect(service.verifyIdToken('valid-id-token')).resolves.toEqual({
      googleId: 'google-sub-123',
      email: 'person@example.com',
      emailTrusted: false,
      displayName: 'Person Example',
    });

    expect(verifyIdToken).toHaveBeenCalledWith({
      idToken: 'valid-id-token',
      audience: 'test-google-client-id',
    });
  });

  it('rejects an ID token with an unverified email', async () => {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-123',
        email: 'person@example.com',
        email_verified: false,
        iss: 'https://accounts.google.com',
      }),
    } as never);

    await expect(
      service.verifyIdToken('unverified-email-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a token from an unexpected issuer', async () => {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-123',
        email: 'person@example.com',
        email_verified: true,
        iss: 'https://attacker.example.com',
      }),
    } as never);

    await expect(
      service.verifyIdToken('unexpected-issuer-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('reports when Google sign-in is not configured', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', '');

    await expect(service.verifyIdToken('some-id-token')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it('works in production when the client id is set', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('GOOGLE_CLIENT_ID', 'prod-client-id');
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-1',
        email: 'person@gmail.com',
        email_verified: true,
        iss: 'accounts.google.com',
      }),
    });

    await expect(service.verifyIdToken('some-id-token')).resolves.toMatchObject(
      { googleId: 'google-sub-1', email: 'person@gmail.com' },
    );
    expect(verifyIdToken).toHaveBeenCalledWith({
      idToken: 'some-id-token',
      audience: 'prod-client-id',
    });
  });

  it('exposes the client id only when it is set', () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', '  client-id  ');
    expect(service.getClientId()).toBe('client-id');

    vi.stubEnv('GOOGLE_CLIENT_ID', ' ');
    expect(service.getClientId()).toBeNull();
  });
});
