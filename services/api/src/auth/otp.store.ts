import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { OtpScene } from "@lumio/shared";
import type { Prisma } from "@prisma/client";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

import { PrismaService } from "../prisma/prisma.service";

export type { OtpScene } from "@lumio/shared";

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_INTERVAL_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const DEV_OTP_SECRET = "lumio-development-otp-secret";

type OtpChallengeRecord = {
  id: string;
  phone: string;
  scene: OtpScene;
  codeHash: string;
  expiresAt: Date;
  sentAt: Date;
  attemptCount: number;
};

type OtpChallengeDelegate = {
  findUnique(args: {
    where: { phone_scene: { phone: string; scene: OtpScene } };
  }): Promise<OtpChallengeRecord | null>;
  upsert(args: {
    where: { phone_scene: { phone: string; scene: OtpScene } };
    create: Omit<OtpChallengeRecord, "id">;
    update: Pick<
      OtpChallengeRecord,
      "codeHash" | "expiresAt" | "sentAt" | "attemptCount"
    >;
  }): Promise<OtpChallengeRecord>;
  update(args: {
    where: { id: string };
    data: { attemptCount: { increment: number } };
  }): Promise<OtpChallengeRecord>;
  deleteMany(args: {
    where: {
      id: string;
      codeHash?: string;
      attemptCount?: { gte: number };
    };
  }): Promise<{ count: number }>;
};

/** PostgreSQL-backed, single-use SMS verification challenges. */
@Injectable()
export class OtpStore {
  private readonly secret: string;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService) config: ConfigService,
  ) {
    const configuredSecret = config.get<string>("OTP_SECRET")?.trim();
    const isProduction = config.get<string>("NODE_ENV") === "production";

    if (!configuredSecret && isProduction) {
      throw new Error("生产环境必须配置 OTP_SECRET");
    }
    this.secret = configuredSecret || DEV_OTP_SECRET;
  }

  private get challenges(): OtpChallengeDelegate {
    // Prisma generates this delegate from OtpChallenge; the narrow interface
    // also keeps the security behavior easy to exercise with an in-memory fake.
    return (this.prisma as unknown as { otpChallenge: OtpChallengeDelegate })
      .otpChallenge;
  }

  private hash(phone: string, scene: OtpScene, code: string): string {
    return createHmac("sha256", this.secret)
      .update(`${phone}:${scene}:${code}`)
      .digest("hex");
  }

  private matchesHash(actualHash: string, expectedHash: string): boolean {
    const actual = Buffer.from(actualHash, "hex");
    const expected = Buffer.from(expectedHash, "hex");
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  }

  async issue(phone: string, scene: OtpScene): Promise<string> {
    const now = new Date();
    const existing = await this.challenges.findUnique({
      where: { phone_scene: { phone, scene } },
    });

    if (
      existing &&
      now.getTime() - existing.sentAt.getTime() < OTP_RESEND_INTERVAL_MS
    ) {
      throw new HttpException(
        "验证码发送过于频繁，请稍后再试",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const challenge = {
      codeHash: this.hash(phone, scene, code),
      expiresAt: new Date(now.getTime() + OTP_TTL_MS),
      sentAt: now,
      attemptCount: 0,
    };

    await this.challenges.upsert({
      where: { phone_scene: { phone, scene } },
      create: { phone, scene, ...challenge },
      update: challenge,
    });

    return code;
  }

  async verify(phone: string, scene: OtpScene, code: string): Promise<boolean> {
    return this.verifyWith(this.challenges, phone, scene, code);
  }

  /** Commit invalid-attempt counters, but roll valid consumption back if the business write fails. */
  async consume<T>(
    phone: string,
    scene: OtpScene,
    code: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<{ valid: false } | { valid: true; value: T }> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await this.verifyWith(tx.otpChallenge, phone, scene, code)))
        return { valid: false } as const;
      return { valid: true, value: await work(tx) } as const;
    });
  }

  private async verifyWith(
    challenges: OtpChallengeDelegate,
    phone: string,
    scene: OtpScene,
    code: string,
  ): Promise<boolean> {
    const challenge = await challenges.findUnique({
      where: { phone_scene: { phone, scene } },
    });
    if (!challenge) return false;

    if (challenge.expiresAt.getTime() <= Date.now()) {
      await challenges.deleteMany({ where: { id: challenge.id } });
      return false;
    }

    const candidateHash = this.hash(phone, scene, code);
    if (this.matchesHash(candidateHash, challenge.codeHash)) {
      // The hash predicate makes consumption atomic: concurrent verifications
      // cannot both report success for the same challenge.
      const consumed = await challenges.deleteMany({
        where: { id: challenge.id, codeHash: challenge.codeHash },
      });
      return consumed.count === 1;
    }

    try {
      const updated = await challenges.update({
        where: { id: challenge.id },
        data: { attemptCount: { increment: 1 } },
      });
      if (updated.attemptCount >= OTP_MAX_ATTEMPTS) {
        await challenges.deleteMany({
          where: {
            id: challenge.id,
            attemptCount: { gte: OTP_MAX_ATTEMPTS },
          },
        });
      }
    } catch (error) {
      // A concurrent verifier may already have consumed/deleted the row.
      if (
        typeof error !== "object" ||
        error === null ||
        !("code" in error) ||
        error.code !== "P2025"
      ) {
        throw error;
      }
    }

    return false;
  }

  /** 短信网关发送失败时撤销刚创建的挑战，避免用户被重发冷却误伤。 */
  async discard(phone: string, scene: OtpScene): Promise<void> {
    const challenge = await this.challenges.findUnique({
      where: { phone_scene: { phone, scene } },
    });
    if (challenge) {
      await this.challenges.deleteMany({ where: { id: challenge.id } });
    }
  }
}
