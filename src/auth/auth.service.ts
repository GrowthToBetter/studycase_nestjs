import {
  ConflictException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { hashToken } from '../common/guards/auth.guard';
import { hasPgCode } from '../common/utils/pg-error.util';
import { AuthRepository } from './auth.repository';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';

const REFRESH_TTL_DAYS = 7;
const DEFAULT_REFRESH_PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const DUMMY_PASSWORD_HASH =
  '$2a$10$CwTycUXWue0Thq9StjUM0uJ8l1Q6C1v/8xP5e8bH4g9Q0K5l6Z5yW';

@Injectable()
export class AuthService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuthService.name);
  private pruneTimer?: NodeJS.Timeout;

  constructor(
    private readonly authRepository: AuthRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    const intervalMs = Number(
      this.configService.get<string>('REFRESH_PRUNE_INTERVAL_MS') ??
        DEFAULT_REFRESH_PRUNE_INTERVAL_MS,
    );
    if (intervalMs > 0) {
      this.pruneTimer = setInterval(() => {
        void this.authRepository
          .pruneStaleRefreshTokens()
          .catch((err: unknown) => {
            this.logger.warn(
              err instanceof Error
                ? `Refresh token prune failed: ${err.message}`
                : 'Refresh token prune failed',
            );
          });
      }, intervalMs);
      this.pruneTimer.unref();
    }
  }

  onModuleDestroy(): void {
    if (this.pruneTimer) {
      clearInterval(this.pruneTimer);
    }
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const hashedPassword = await bcrypt.hash(dto.password, 10);

    try {
      return await this.authRepository.create({
        name: dto.name.trim(),
        email,
        password: hashedPassword,
        role: dto.role ?? 'ATTENDEE',
      });
    } catch (err) {
      if (hasPgCode(err, '23505')) {
        throw new ConflictException('User with this email already exists');
      }
      throw err;
    }
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.authRepository.findByEmail(email);

    const passwordValid = await bcrypt.compare(
      dto.password,
      user?.password ?? DUMMY_PASSWORD_HASH,
    );
    if (!user || !passwordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const tokens = await this.issueTokenPair(user.id, user.role);

    return {
      ...tokens,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }

  async refresh(dto: RefreshTokenDto) {
    let payload: { sub: string; role: string; type?: string };
    try {
      payload = await this.jwtService.verifyAsync(dto.refreshToken);
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Invalid refresh token type');
    }

    const consumed = await this.authRepository.consumeRefreshTokenAtomic(
      hashToken(dto.refreshToken),
    );
    if (consumed.status !== 'CONSUMED' || consumed.token.userId !== payload.sub) {
      throw new UnauthorizedException('Refresh token is revoked or invalid');
    }

    const user = await this.authRepository.findByIdSafe(payload.sub);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const tokens = await this.issueTokenPair(user.id, user.role);

    return {
      ...tokens,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }

  async logout(user: AuthenticatedUser, accessTokenHash?: string) {
    if (accessTokenHash) {
      await this.authRepository.revokeSessionByAccessTokenHash(
        user.id,
        accessTokenHash,
      );
    } else {
      await this.authRepository.revokeAllUserRefreshTokens(user.id);
    }
    return { id: user.id, email: user.email };
  }

  private async issueTokenPair(userId: string, role: string) {
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync({
        sub: userId,
        role,
        type: 'access',
        jti: randomUUID(),
      }),
      this.jwtService.signAsync(
        {
          sub: userId,
          role,
          type: 'refresh',
          jti: randomUUID(),
        },
        { expiresIn: `${REFRESH_TTL_DAYS}d` },
      ),
    ]);

    const refreshExpiresAt = new Date(
      Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    await this.authRepository.createRefreshToken({
      userId,
      tokenHash: hashToken(refreshToken),
      accessTokenHash: hashToken(accessToken),
      expiresAt: refreshExpiresAt,
    });

    return {
      token: accessToken,
      accessToken,
      refreshToken,
    };
  }
}
