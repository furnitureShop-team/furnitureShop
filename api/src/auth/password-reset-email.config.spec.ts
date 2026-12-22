import {
  describePasswordResetMailFailure,
  getPasswordResetMailConfig,
} from './password-reset-email.config.js';

const valid = {
  SMTP_HOST: 'localhost',
  SMTP_FROM: 'Shop <no-reply@example.test>',
  SMTP_PORT: '1025',
  SMTP_SECURE: 'false',
};

describe('Recovery SMTP configuration and safe diagnostics', () => {
  it('supports explicitly unconfigured email without a silent failure', () => {
    expect(getPasswordResetMailConfig({})).toBeUndefined();
    expect(
      getPasswordResetMailConfig({ SMTP_PORT: '465', SMTP_SECURE: 'true' }),
    ).toBeUndefined();
  });
  it('validates the configured sandbox and bounds network waits', () => {
    expect(getPasswordResetMailConfig(valid)).toMatchObject({
      transport: {
        host: 'localhost',
        port: 1025,
        secure: false,
        socketTimeout: 15000,
      },
    });
  });
  it.each([
    { SMTP_HOST: '' },
    { SMTP_FROM: '' },
    { SMTP_PORT: '25junk' },
    { SMTP_PORT: '-1' },
    { SMTP_PORT: '65536' },
    { SMTP_SECURE: 'yes' },
    { SMTP_USER: 'user' },
    { SMTP_PASSWORD: 'password' },
  ])('rejects a partial or invalid configuration: %j', (changes) => {
    expect(() =>
      getPasswordResetMailConfig({ ...valid, ...changes }),
    ).toThrow();
  });
  it('logs only allowlisted classifications, never raw transport data', () => {
    const error = {
      code: 'EAUTH',
      responseCode: 535,
      response: 'private@example.test secret',
      message: 'password code token',
      stack: 'credentials',
    };
    expect(describePasswordResetMailFailure(error)).toBe('EAUTH/535');
    expect(
      describePasswordResetMailFailure({
        code: 'secret',
        responseCode: 'private',
      }),
    ).toBe('UNKNOWN');
    expect(describePasswordResetMailFailure(new Error('private'))).toBe(
      'UNKNOWN',
    );
  });
});
