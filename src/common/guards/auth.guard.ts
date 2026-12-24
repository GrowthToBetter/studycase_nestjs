import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'crypto';
import { AuthRepository } from '../../auth/auth.repository';
import { AuthenticatedRequest } from '../decorators/auth.decorators';

interface JwtPayload {
  sub: string;
  role: string;
  type?: string;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly authRepository: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Unauthorized');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedException('Unauthorized');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Unauthorized');
    }

    if (payload.type !== 'access') {
      throw new UnauthorizedException('Unauthorized');
    }

    const accessTokenHash = hashToken(token);
    const user = await this.authRepository.findSafeBySessionAccessToken(
      payload.sub,
      accessTokenHash,
    );

    if (!user) {
      throw new UnauthorizedException('Unauthorized');
    }

    request.user = user;
    request.accessTokenHash = accessTokenHash;
    return true;
  }
}
