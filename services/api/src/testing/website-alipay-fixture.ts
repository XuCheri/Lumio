import { alipayFixture } from "./alipay-signature-fixture";
/** Local-only independent RSA vendor. Never contains live credentials. */
export function websiteAlipayFixture() {
  const fixture = alipayFixture();
  const configuration = {
    WEBSITE_ALIPAY_APP_ID: fixture.configuration.ALIPAY_APP_ID,
    WEBSITE_ALIPAY_SELLER_ID: fixture.configuration.ALIPAY_SELLER_ID,
    WEBSITE_ALIPAY_ENVIRONMENT: fixture.configuration.ALIPAY_ENVIRONMENT,
    WEBSITE_ALIPAY_PRIVATE_KEY: fixture.configuration.ALIPAY_PRIVATE_KEY,
    WEBSITE_ALIPAY_PUBLIC_KEY: fixture.configuration.ALIPAY_PUBLIC_KEY,
    WEBSITE_ALIPAY_ENABLED: "true",
    WEBSITE_PUBLICATION_PRICE_FEN: "2000",
    WEBSITE_ALIPAY_PC_ENABLED: "true",
    WEBSITE_ALIPAY_WAP_ENABLED: "true",
    WEBSITE_ALIPAY_NOTIFY_URL:
      "https://merchant.invalid/api/website/payments/alipay/notify",
    WEBSITE_ALIPAY_RETURN_URL: "https://merchant.invalid/studio.html",
  };
  return { ...fixture, configuration };
}
