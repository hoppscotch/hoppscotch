import { getTransportOption, SMTPAuthType } from './helper';

const customConfigEnv = (overrides: Record<string, unknown> = {}) => ({
  INFRA: {
    MAILER_USE_CUSTOM_CONFIGS: 'true',
    MAILER_SMTP_HOST: 'smtp.example.com',
    MAILER_SMTP_PORT: '587',
    MAILER_SMTP_AUTH_TYPE: SMTPAuthType.LOGIN,
    MAILER_SMTP_USER: 'smtp-user',
    MAILER_SMTP_PASSWORD: '  s3cret  ',
    MAILER_SMTP_SECURE: 'false',
    MAILER_SMTP_IGNORE_TLS: 'false',
    MAILER_TLS_REJECT_UNAUTHORIZED: 'false',
    ...overrides,
  },
});

describe('getTransportOption', () => {
  it('keeps leading and trailing spaces in the SMTP password', () => {
    const transport = getTransportOption(customConfigEnv()) as any;

    expect(transport.auth).toEqual({
      type: SMTPAuthType.LOGIN,
      user: 'smtp-user',
      pass: '  s3cret  ',
    });
  });

  it('keeps an internal space when the password is otherwise valid', () => {
    const transport = getTransportOption(
      customConfigEnv({ MAILER_SMTP_PASSWORD: '  correct horse  ' }),
    ) as any;

    expect(transport.auth.pass).toBe('  correct horse  ');
  });

  it.each([
    ['CRLF', 'pw\r\n'],
    ['LF', 'pw\n'],
    ['tab', '\tpw'],
  ])('preserves a %s suffix/prefix exactly', (_label, password) => {
    const transport = getTransportOption(
      customConfigEnv({ MAILER_SMTP_PASSWORD: password }),
    ) as any;

    expect(transport.auth.pass).toBe(password);
  });

  it('throws the mismatch error for a non-empty user and a whitespace-only password', () => {
    expect(() =>
      getTransportOption(customConfigEnv({ MAILER_SMTP_PASSWORD: '   ' })),
    ).toThrow(/requires both MAILER_SMTP_USER/);
  });

  it('keeps unauthenticated relay for an empty user and a whitespace-only password', () => {
    const transport = getTransportOption(
      customConfigEnv({
        MAILER_SMTP_USER: '',
        MAILER_SMTP_PASSWORD: '   ',
      }),
    ) as any;

    expect(transport.auth).toBeUndefined();
  });

  it('still treats a missing password as missing', () => {
    expect(() =>
      getTransportOption(customConfigEnv({ MAILER_SMTP_PASSWORD: undefined })),
    ).toThrow(/requires both MAILER_SMTP_USER/);
  });

  it('keeps unauthenticated relay when neither user nor password is set', () => {
    const transport = getTransportOption(
      customConfigEnv({
        MAILER_SMTP_USER: undefined,
        MAILER_SMTP_PASSWORD: undefined,
      }),
    ) as any;

    expect(transport.auth).toBeUndefined();
  });
});
