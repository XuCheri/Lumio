import {
  BadGatewayException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { OtpScene } from "./otp.store";

const DEFAULT_GATEWAY_TIMEOUT_MS = 5_000;

export type SmsSendResult = {
  sent: boolean;
  devCode?: string;
};

/** Thin adapter around the configured SMS HTTP gateway. */
@Injectable()
export class SmsService {
  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  private isProduction(): boolean {
    return this.config.get<string>("NODE_ENV") === "production";
  }

  private timeoutMs(): number {
    const configured = Number(
      this.config.get<string>("SMS_GATEWAY_TIMEOUT_MS") ??
        DEFAULT_GATEWAY_TIMEOUT_MS,
    );
    return Number.isFinite(configured) && configured > 0
      ? configured
      : DEFAULT_GATEWAY_TIMEOUT_MS;
  }

  async send(
    phone: string,
    code: string,
    scene: OtpScene,
  ): Promise<SmsSendResult> {
    const url = this.config.get<string>("SMS_GATEWAY_URL")?.trim();
    const token = this.config.get<string>("SMS_GATEWAY_TOKEN")?.trim();
    const production = this.isProduction();

    if (!url || !token) {
      if (production) {
        throw new ServiceUnavailableException("短信网关未配置");
      }
      return { sent: false, devCode: code };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs());
    timeout.unref?.();

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ phone, code, scene }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new BadGatewayException(`短信网关请求失败 (${response.status})`);
      }

      return production ? { sent: true } : { sent: true, devCode: code };
    } catch (error) {
      if (error instanceof BadGatewayException) throw error;
      throw new BadGatewayException("短信网关请求失败", { cause: error });
    } finally {
      clearTimeout(timeout);
    }
  }
}
