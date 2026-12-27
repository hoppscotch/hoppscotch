import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import {
  Injectable,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { AccessTokenPayload } from 'src/types/AuthTokens';
import { UserService } from 'src/user/user.service';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import * as O from 'fp-ts/Option';
import * as E from 'fp-ts/Either';
import { pipe } from 'fp-ts/function';
import {
  COOKIES_NOT_FOUND,
  INVALID_ACCESS_TOKEN,
  USER_NOT_FOUND,
} from 'src/errors';

/**
 * Extracts an access token from a cookie in the request.
 *
 * A blank cookie is treated as absent so `extractToken` uses the
 * `Authorization` header. `O.fromNullable` alone keeps `''` as `Some('')`,
 * and a whitespace-only value (`access_token=   `) is non-empty by length,
 * so both would be read in preference to a valid bearer token and reject
 * the request with an unusable credential. A real JWT has no whitespace,
 * so the trim-and-length check drops both.
 *
 * The value may not be a string: `cookie-parser` JSON-decodes `j:`-prefixed
 * cookies into objects, where calling `.trim()` throws before auth fallback.
 *
 * @param request - Express Request object
 * @returns Option<string> containing the token if found
 */
const extractFromCookie = (request: Request): O.Option<string> =>
  pipe(
    O.fromNullable(request.cookies),
    O.chain((cookies) => O.fromNullable(cookies['access_token'])),
    O.filter(
      (token): token is string =>
        typeof token === 'string' && token.trim().length > 0,
    ),
  );

/**
 * Extracts an access token from the Authorization header.
 * Expects the header to be in the format: 'Bearer <token>'.
 *
 * @param request - Express Request object
 * @returns Option<string> containing the token if found
 */
const extractFromAuthHeaders = (request: Request): O.Option<string> =>
  pipe(
    // First try headers.authorization, then fall back to root level authorization
    // see `gql-auth.guard` for more info.
    O.fromNullable(
      request?.headers?.authorization ||
        (request && 'authorization' in request
          ? request['authorization']
          : undefined),
    ),
    O.chain((auth) =>
      typeof auth === 'string' && auth.startsWith('Bearer ')
        ? O.some(auth.slice(7))
        : O.none,
    ),
  );

const hasRefreshTokenCookie = (request: Request): boolean =>
  typeof request?.cookies?.['refresh_token'] === 'string' &&
  request.cookies['refresh_token'].trim().length > 0;

/**
 * Combines cookie and header token extraction strategies.
 * Attempts to extract from cookie first, then falls back to Authorization header.
 *
 * @param request - Express Request object
 * @returns Either<Error, string> containing the token or an error
 */
const extractToken = (request: Request): E.Either<Error, string> =>
  pipe(
    extractFromCookie(request),
    O.alt(() => extractFromAuthHeaders(request)),
    // If a refresh_token cookie is present without an access_token or Authorization header,
    // return 401 Unauthorized so the client can refresh instead of a terminal 403.
    // Otherwise, return `ForbiddenException(COOKIES_NOT_FOUND)` for backwards compatibility.
    E.fromOption(() =>
      hasRefreshTokenCookie(request)
        ? new UnauthorizedException(COOKIES_NOT_FOUND)
        : new ForbiddenException(COOKIES_NOT_FOUND),
    ),
  );

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private usersService: UserService,
    private configService: ConfigService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (request: Request) =>
          pipe(
            extractToken(request),
            E.fold(
              (error) => {
                throw error;
              },
              (token) => {
                return token;
              },
            ),
          ),
      ]),
      secretOrKey: configService.get('INFRA.JWT_SECRET'),
    });
  }

  async validate(payload: AccessTokenPayload) {
    if (!payload) throw new ForbiddenException(INVALID_ACCESS_TOKEN);

    const user = await this.usersService.findUserById(payload.sub);
    if (O.isNone(user)) {
      throw new UnauthorizedException(USER_NOT_FOUND);
    }

    return user.value;
  }
}
