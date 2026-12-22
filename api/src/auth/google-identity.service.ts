import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';

export type GoogleIdentity = {
  googleId: string;
  email: string;
  emailTrusted: boolean;
  displayName: string | null;
};

const GOOGLE_ISSUERS = new Set([
  'accounts.google.com',
  'https://accounts.google.com',
]);

@Injectable()
export class GoogleIdentityService {
  private readonly client = new OAuth2Client();

  /**
   * GOOGLE_CLIENT_ID on the API is the only setting: the storefront asks for
   * it here at runtime, so the button appears exactly when sign-in works.
   */
  getClientId(): string | null {
    return process.env.GOOGLE_CLIENT_ID?.trim() || null;
  }

  async verifyIdToken(idToken: string): Promise<GoogleIdentity> {
    const clientId = this.getClientId();

    if (!clientId) {
      throw new ServiceUnavailableException(
        'Google sign-in is temporarily unavailable',
      );
    }

    let payload;

    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: clientId,
      });

      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Google sign-in failed');
    }

    if (
      !payload?.sub ||
      !payload.email ||
      payload.email_verified !== true ||
      !payload.iss ||
      !GOOGLE_ISSUERS.has(payload.iss)
    ) {
      throw new UnauthorizedException('Google sign-in failed');
    }

    const email = payload.email.trim().toLowerCase();
    const hostedDomain = payload.hd?.trim();

    return {
      googleId: payload.sub,
      email,
      emailTrusted: email.endsWith('@gmail.com') || Boolean(hostedDomain),
      displayName: payload.name?.trim() || null,
    };
  }
}
