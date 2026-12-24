import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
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

@Injectable()
export class AuthService {
  constructor(
    private readonly authRepository: AuthRepository,
    private readonly jwtService: JwtService,
  ) {}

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

    if (!user || !(await bcrypt.compare(dto.password, user.password))) {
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

    const stored = await this.authRepository.findActiveRefreshToken(
      hashToken(dto.refreshToken),
    );
    if (!stored || stored.userId !== payload.sub) {
      throw new UnauthorizedException('Refresh token is revoked or invalid');
    }

    const user = await this.authRepository.findByIdSafe(payload.sub);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // Strict refresh token rotation: revoke old token before issuing new pair
    await this.authRepository.revokeRefreshToken(stored.id);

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

  async logout(user: AuthenticatedUser) {
    await Promise.all([
      this.authRepository.updateToken(user.id, null),
      this.authRepository.revokeAllUserRefreshTokens(user.id),
    ]);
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

    await Promise.all([
      this.authRepository.updateToken(userId, hashToken(accessToken)),
      this.authRepository.createRefreshToken({
        userId,
        tokenHash: hashToken(refreshToken),
        expiresAt: refreshExpiresAt,
      }),
    ]);

    return {
      token: accessToken,
      accessToken,
      refreshToken,
    };
  }
}
