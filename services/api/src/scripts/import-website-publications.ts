/** Trusted operator import: explicit consent, existing owner, immutable IDs, no synthetic accounts/payments. */
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { PrismaClient, type Prisma } from "@prisma/client";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { CreatePublicationDto } from "../website-publications/website-publication.dto";
import { ownedPublication } from "../website-publications/website-publication.service";

const MAX_BYTES = 256 * 1024;
async function main() {
  const { values } = parseArgs({
    options: {
      file: { type: "string" },
      "owner-phone": { type: "string" },
      apply: { type: "boolean", default: false },
      "confirm-public-consent": { type: "boolean", default: false },
    },
  });
  if (
    !values.file ||
    !values["owner-phone"] ||
    !/^1[3-9]\d{9}$/.test(values["owner-phone"])
  )
    throw new Error("需要 --file 和现有账号 --owner-phone；默认只预览");
  const bytes = await readFile(values.file);
  if (bytes.length > MAX_BYTES) throw new Error("导入文件过大");
  const input: unknown = JSON.parse(bytes.toString("utf8"));
  if (!Array.isArray(input) || input.length < 1 || input.length > 50)
    throw new Error("每批须为 1–50 条完整信息");
  const ids = new Set<string>();
  const rows = input.map((raw) => {
    const dto = plainToInstance(CreatePublicationDto, raw);
    if (
      validateSync(dto, { whitelist: true, forbidNonWhitelisted: true })
        .length ||
      !dto.id ||
      !dto.publisherName?.trim() ||
      !dto.publisherPhone?.trim() ||
      ids.has(dto.id)
    )
      throw new Error("内容字段、公开联系人或稳定ID无效；禁止重复ID及私有字段");
    ids.add(dto.id);
    return dto as CreatePublicationDto & { id: string };
  });
  if (values.apply && !values["confirm-public-consent"])
    throw new Error("正式导入必须确认所有联系人及内容已获公开授权");
  const prisma = new PrismaClient();
  try {
    const owner = await prisma.user.findUnique({
      where: { phone: values["owner-phone"] },
    });
    const admins = await prisma.adminAccount.findMany({
      where: { role: "owner", disabledAt: null },
    });
    if (!owner || owner.deletedAt || admins.length !== 1)
      throw new Error(
        "须有现存有效发布账号及唯一平台owner，不会代建或认证账号",
      );
    const result = await prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<
          { deletedAt: Date | null }[]
        >`SELECT "deletedAt" FROM "User" WHERE id=${owner.id} FOR UPDATE`;
        if (!locked[0] || locked[0].deletedAt)
          throw new Error("发布账号已注销，拒绝公开");
        let existing = 0,
          inserted = 0;
        for (const row of rows) {
          const found = await tx.websitePublication.findUnique({
            where: { id: row.id },
          });
          if (found) {
            if (
              found.authorId !== owner.id ||
              Object.entries(row).some(
                ([key, val]) =>
                  (found as unknown as Record<string, unknown>)[key] !== val,
              )
            )
              throw new Error("稳定ID已被修改或归属不同，拒绝覆盖");
            existing++;
            continue;
          }
          if (!values.apply) {
            inserted++;
            continue;
          }
          const now = new Date();
          const item = await tx.websitePublication.create({
            data: {
              ...row,
              authorId: owner.id,
              isDemo: false,
              feeWaiverReason: "平台首批内容邀请发布，免收信息发布费",
              status: "published",
              revision: 1,
              contactConsentAt: now,
              submittedAt: now,
              reviewedAt: now,
              publishedAt: now,
              reviewedBy: admins[0]!.id,
            },
          });
          const snapshot = ownedPublication(item) as Prisma.InputJsonValue;
          await tx.websitePublicationEvent.create({
            data: {
              publicationId: item.id,
              actorId: admins[0]!.id,
              actorType: "admin",
              action: "import",
              revision: 1,
              fromStatus: null,
              toStatus: "published",
              reason:
                "用户提供联系人及公开授权；平台代维护资料，未代建独立注册账号",
              snapshot,
            },
          });
          await tx.adminAuditLog.create({
            data: {
              actorId: admins[0]!.id,
              targetId: item.id,
              action: "website-publication.import",
              details: {
                after: snapshot,
                source: "user-authorized editorial content",
                feeWaived: true,
              },
            },
          });
          inserted++;
        }
        return {
          mode: values.apply ? "applied" : "preview",
          newItems: inserted,
          existingItems: existing,
          publisherProfiles: new Set(
            rows.map((r) => `${r.publisherName}\n${r.publisherPhone}`),
          ).size,
          managedAccounts: 1,
          createdAccounts: 0,
          chargedPayments: 0,
        };
      },
      { timeout: 30000 },
    );
    console.log(JSON.stringify(result));
  } finally {
    await prisma.$disconnect();
  }
}
void main().catch((e: unknown) => {
  // Do not print raw database errors or contact data.
  console.error(
    e instanceof Error && !e.message.includes("prisma")
      ? e.message
      : "资料导入失败",
  );
  process.exitCode = 1;
});
