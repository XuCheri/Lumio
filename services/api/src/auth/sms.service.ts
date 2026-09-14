import {
  BadGatewayException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import DysmsClient, { SendSmsRequest } from "@alicloud/dysmsapi20170525";
import { $OpenApiUtil } from "@alicloud/openapi-core";
import { RetryOptions, RuntimeOptions } from "@darabonba/typescript";
import {
  SMS_CONFIGURATION_KEYS,
  smsConfiguration,
  type SmsConfiguration,
} from "../config/sms";
import type { OtpScene } from "./otp.store";

export type SmsSendResult = { sent: boolean; devCode?: string };

/** A timeout may occur after acceptance. Keep this challenge and its resend cooldown. */
export class SmsDeliveryUncertainException extends BadGatewayException {
  constructor() {
    super("短信发送结果暂未确认，请稍后再试");
  }
}

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}

  async send(
    phone: string,
    code: string,
    scene: OtpScene,
  ): Promise<SmsSendResult> {
    let settings: SmsConfiguration;
    try {
      settings = smsConfiguration(
        Object.fromEntries(
          SMS_CONFIGURATION_KEYS.map((key) => [key, this.config.get(key)]),
        ),
      );
    } catch {
      throw new ServiceUnavailableException("短信通道未配置完整");
    }
    if (settings.provider === "mock") return { sent: false, devCode: code };
    if (settings.provider === "aliyun")
      return this.sendAliyun(settings, phone, code);
    return this.sendGateway(settings, phone, code, scene);
  }

  private async sendAliyun(
    settings: Extract<SmsConfiguration, { provider: "aliyun" }>,
    phone: string,
    code: string,
  ): Promise<SmsSendResult> {
    const client = new DysmsClient(
      new $OpenApiUtil.Config({
        accessKeyId: settings.accessKeyId,
        accessKeySecret: settings.accessKeySecret,
        securityToken: settings.securityToken,
        endpoint: "dysmsapi.aliyuncs.com",
        protocol: "HTTPS",
        // SendSms has no idempotency key. The current SDK reads Config.retryOptions.
        retryOptions: new RetryOptions({ retryable: false }),
      }),
    );
    let response;
    try {
      response = await client.sendSmsWithOptions(
        new SendSmsRequest({
          phoneNumbers: phone,
          signName: settings.signName,
          templateCode: settings.templateCode,
          templateParam: JSON.stringify({ code }),
        }),
        new RuntimeOptions({
          connectTimeout: settings.timeoutMs,
          readTimeout: settings.timeoutMs,
          ignoreSSL: false,
        }),
      );
    } catch (error) {
      // Never attach SDK errors: they may contain signed URLs, credentials or the OTP.
      const status =
        typeof error === "object" && error !== null && "statusCode" in error
          ? error.statusCode
          : undefined;
      if (typeof status === "number" && status >= 400 && status < 500) {
        this.logger.warn("aliyun_sms_rejected_http");
        throw new BadGatewayException("短信服务暂时不可用，请稍后再试");
      }
      this.logger.warn("aliyun_sms_delivery_uncertain");
      throw new SmsDeliveryUncertainException();
    }
    if (
      response.statusCode !== 200 ||
      typeof response.body?.code !== "string" ||
      !response.body.code
    )
      throw new SmsDeliveryUncertainException();
    if (response.body.code !== "OK") {
      this.logger.warn("aliyun_sms_rejected");
      throw new BadGatewayException("短信服务暂时不可用，请稍后再试");
    }
    // Accepted by Alibaba Cloud; delivery to the handset is a separate receipt.
    return { sent: true };
  }

  private async sendGateway(
    settings: Extract<SmsConfiguration, { provider: "gateway" }>,
    phone: string,
    code: string,
    scene: OtpScene,
  ): Promise<SmsSendResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), settings.timeoutMs);
    timeout.unref?.();
    try {
      const response = await fetch(settings.url, {
        method: "POST",
        redirect: "error",
        headers: {
          authorization: `Bearer ${settings.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ phone, code, scene }),
        signal: controller.signal,
      });
      if (!response.ok) {
        if (response.status >= 500) throw new SmsDeliveryUncertainException();
        throw new BadGatewayException("短信服务暂时不可用，请稍后再试");
      }
      return { sent: true };
    } catch (error) {
      if (error instanceof BadGatewayException) throw error;
      throw new SmsDeliveryUncertainException();
    } finally {
      clearTimeout(timeout);
    }
  }
}
