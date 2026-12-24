import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthRepository } from '../../auth/auth.repository';
import { AuthenticatedRequest } from '../decorators/auth.decorators';
import { hashToken } from './auth.guard';

interface JwtPayload {
  sub: string;
  role: string;
  type?: string;
}

@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly authRepository: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      return true;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return true;
    }

    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token);
      if (payload.type !== 'access') {
        return true;
      }

      const accessTokenHash = hashToken(token);
      const user = await this.authRepository.findSafeBySessionAccessToken(
        payload.sub,
        accessTokenHash,
      );
      if (user) {
        request.user = user;
        request.accessTokenHash = accessTokenHash;
      }
    } catch {
      // Treat invalid/expired optional bearer token as anonymous for public catalog routes
    }

    return true;
  }
}
