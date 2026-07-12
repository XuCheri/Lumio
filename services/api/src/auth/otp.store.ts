import { Injectable } from "@nestjs/common";

/**
 * 短信验证码存储(M1 mock,内存态)。
 * 上线时替换为 Redis + 阿里云短信;接口不变。
 */
@Injectable()
export class OtpStore {
  private readonly codes = new Map<string, { code: string; expireAt: number }>();

  /** 生成并"发送"验证码;dev 直接返回明文供联调。 */
  issue(phone: string): string {
    // dev mock:固定 6 位;上线改为随机 + 真实短信通道
    const code = "123456";
    this.codes.set(phone, { code, expireAt: Date.now() + 5 * 60 * 1000 });
    return code;
  }

  verify(phone: string, code: string): boolean {
    const rec = this.codes.get(phone);
    if (!rec) return false;
    if (Date.now() > rec.expireAt) {
      this.codes.delete(phone);
      return false;
    }
    const ok = rec.code === code;
    if (ok) this.codes.delete(phone);
    return ok;
  }
}
