import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { OtpScene } from "@lumio/shared";
import type { Prisma } from "@prisma/client";
import {
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";

import { PrismaService } from "../prisma/prisma.service";

export type { OtpScene } from "@lumio/shared";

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
  updateMany(args: {
    where: ChallengePredicate;
    data: { attemptCount: { increment: number } };
  }): Promise<{ count: number }>;
  deleteMany(args: { where: ChallengePredicate }): Promise<{ count: number }>;
};

type ChallengePredicate = {
  id: string;
  phone?: string;
  scene?: OtpScene;
  codeHash?: string;
  expiresAt?: { gt: Date };
  attemptCount?: { gte: number } | { lt: number };
};

export type OtpDispatch = { code: string; generation: string };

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
    return (await this.issueDispatch(phone, scene)).code;
  }

  /** The row ID is a fresh dispatch generation, even when random codes repeat. */
  async issueDispatch(phone: string, scene: OtpScene): Promise<OtpDispatch> {
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const generation = randomUUID();
    const codeHash = this.hash(phone, scene, code);
    // One statement arbitrates both first issuance and resends across API processes.
    // PostgreSQL's clock avoids replica clock skew; no SMS I/O holds a row lock.
    // Prisma DateTime columns are timestamp without time zone: persist UTC
    // explicitly, independent of the database connection's TimeZone setting.
    const issued = await this.prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO "OtpChallenge" (id, phone, scene, "codeHash", "expiresAt", "sentAt", "attemptCount")
      VALUES (${generation}, ${phone}, ${scene}::"OtpScene", ${codeHash},
        (statement_timestamp() AT TIME ZONE 'UTC') + INTERVAL '5 minutes',
        (statement_timestamp() AT TIME ZONE 'UTC'), 0)
      ON CONFLICT (phone, scene) DO UPDATE SET
        id = EXCLUDED.id,
        "codeHash" = EXCLUDED."codeHash",
        "expiresAt" = EXCLUDED."expiresAt",
        "sentAt" = EXCLUDED."sentAt",
        "attemptCount" = 0
      WHERE "OtpChallenge"."sentAt" <= (statement_timestamp() AT TIME ZONE 'UTC') - INTERVAL '60 seconds'
      RETURNING id`;
    if (!issued.length) {
      throw new HttpException(
        "验证码发送过于频繁，请稍后再试",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return { code, generation };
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
    const usable = {
      id: challenge.id,
      expiresAt: { gt: new Date() },
      attemptCount: { lt: OTP_MAX_ATTEMPTS },
    };
    if (this.matchesHash(candidateHash, challenge.codeHash)) {
      // Generation, validity, and attempt budget are checked at the atomic delete,
      // so a delayed read cannot consume a resend or an already exhausted code.
      const consumed = await challenges.deleteMany({
        where: { ...usable, codeHash: challenge.codeHash },
      });
      return consumed.count === 1;
    }

    await challenges.updateMany({
      where: usable,
      data: { attemptCount: { increment: 1 } },
    });
    await challenges.deleteMany({
      where: {
        id: challenge.id,
        attemptCount: { gte: OTP_MAX_ATTEMPTS },
      },
    });

    return false;
  }

  /** A delayed gateway failure may revoke only the dispatch it attempted to send. */
  async discard(
    phone: string,
    scene: OtpScene,
    generation: string,
  ): Promise<void> {
    await this.challenges.deleteMany({
      where: { id: generation, phone, scene },
    });
  }
}
