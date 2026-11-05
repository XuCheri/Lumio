import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  Equals,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from "class-validator";

export const PUBLICATION_KINDS = ["artist", "merchant"] as const;
export const PUBLICATION_STATUSES = [
  "draft",
  "pending",
  "approved",
  "published",
  "rejected",
  "withdrawn",
] as const;
export const PUBLICATION_COVERS = ["tide", "moon", "bloom"] as const;
export type PublicationKind = (typeof PUBLICATION_KINDS)[number];
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];
export type PublicationCover = (typeof PUBLICATION_COVERS)[number];
const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
const supplied = (_object: unknown, value: unknown) => value !== undefined;
// Keep newlines/tabs, reject unsupported PostgreSQL NUL and other control bytes.
export const PUBLIC_PUBLISHER_PHONE =
  /^(?:|(?=(?:\D*\d){7,20}\D*$)\+?\d[\d ()-]{5,28}\d)$/;
const TEXT = /^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/u;

export class PublicationFieldsDto {
  @ApiProperty({ enum: PUBLICATION_KINDS })
  @IsIn(PUBLICATION_KINDS)
  kind!: PublicationKind;

  @ApiProperty({ minLength: 1, maxLength: 80 })
  @Transform(trim)
  @IsString()
  @Length(1, 80)
  @Matches(TEXT)
  displayName!: string;

  @ApiProperty({ minLength: 1, maxLength: 120 })
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  @Matches(TEXT)
  title!: string;

  @ApiProperty({ minLength: 1, maxLength: 240 })
  @Transform(trim)
  @IsString()
  @Length(1, 240)
  @Matches(TEXT)
  summary!: string;

  @ApiProperty({
    minLength: 1,
    maxLength: 12000,
    description: "纯文本内容，不支持 HTML",
  })
  @Transform(trim)
  @IsString()
  @Length(1, 12000)
  @Matches(TEXT)
  body!: string;

  @ApiProperty({ maxLength: 80 })
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  @Matches(TEXT)
  city!: string;

  @ApiProperty({
    maxLength: 200,
    description: "审核通过后对所有访客公开，请勿填写私人敏感信息",
  })
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  @Matches(TEXT)
  contactText!: string;

  @ApiPropertyOptional({
    maxLength: 80,
    description: "自愿向所有访客公开的发布人姓名；提交审核时必填",
  })
  @ValidateIf(supplied)
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  @Matches(TEXT)
  publisherName?: string;

  @ApiPropertyOptional({
    maxLength: 30,
    description: "自愿公开的联系电话，支持手机号或含区号的固定电话；提交时必填",
  })
  @ValidateIf(supplied)
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  @Matches(PUBLIC_PUBLISHER_PHONE)
  publisherPhone?: string;

  @ApiProperty({
    enum: PUBLICATION_COVERS,
    description: "平台品牌插画，不代表发布者作品",
  })
  @IsIn(PUBLICATION_COVERS)
  coverStyle!: PublicationCover;
}

export class CreatePublicationDto extends PublicationFieldsDto {
  @ApiPropertyOptional({
    format: "uuid",
    description: "可选的客户端稳定 ID，供创建请求失败后安全重试",
  })
  @ValidateIf(supplied)
  @IsUUID()
  id?: string;
}

export class PublicationRevisionDto {
  @ApiProperty({ type: "integer", minimum: 1, maximum: 2147483646 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  revision!: number;
}

export class SubmitPublicationDto extends PublicationRevisionDto {
  @ApiProperty({
    type: Boolean,
    enum: [true],
    description: "明确同意姓名、联系电话和信息向未登录访客公开",
  })
  @Equals(true, { message: "请确认同意公开发布人姓名、电话和信息" })
  publicContactConsent!: true;
}

export class UpdatePublicationDto extends PublicationRevisionDto {
  @ApiPropertyOptional({ enum: PUBLICATION_KINDS })
  @ValidateIf(supplied)
  @IsIn(PUBLICATION_KINDS)
  kind?: PublicationKind;
  @ApiPropertyOptional({ minLength: 1, maxLength: 80 })
  @ValidateIf(supplied)
  @Transform(trim)
  @IsString()
  @Length(1, 80)
  @Matches(TEXT)
  displayName?: string;
  @ApiPropertyOptional({ minLength: 1, maxLength: 120 })
  @ValidateIf(supplied)
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  @Matches(TEXT)
  title?: string;
  @ApiPropertyOptional({ minLength: 1, maxLength: 240 })
  @ValidateIf(supplied)
  @Transform(trim)
  @IsString()
  @Length(1, 240)
  @Matches(TEXT)
  summary?: string;
  @ApiPropertyOptional({ minLength: 1, maxLength: 12000 })
  @ValidateIf(supplied)
  @Transform(trim)
  @IsString()
  @Length(1, 12000)
  @Matches(TEXT)
  body?: string;
  @ApiPropertyOptional({ maxLength: 80 })
  @ValidateIf(supplied)
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  @Matches(TEXT)
  city?: string;
  @ApiPropertyOptional({ maxLength: 200 })
  @ValidateIf(supplied)
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  @Matches(TEXT)
  contactText?: string;
  @ApiPropertyOptional({
    maxLength: 80,
    description: "自愿向所有访客公开的发布人姓名；提交审核时必填",
  })
  @ValidateIf(supplied)
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  @Matches(TEXT)
  publisherName?: string;

  @ApiPropertyOptional({
    maxLength: 30,
    description: "自愿公开的联系电话，支持手机号或含区号的固定电话；提交时必填",
  })
  @ValidateIf(supplied)
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  @Matches(PUBLIC_PUBLISHER_PHONE)
  publisherPhone?: string;

  @ApiPropertyOptional({ enum: PUBLICATION_COVERS })
  @ValidateIf(supplied)
  @IsIn(PUBLICATION_COVERS)
  coverStyle?: PublicationCover;
}

export class ReviewPublicationDto extends PublicationRevisionDto {
  @ApiProperty({ enum: ["approve", "reject", "unpublish"] })
  @IsIn(["approve", "reject", "unpublish"])
  decision!: "approve" | "reject" | "unpublish";
  @ApiPropertyOptional({
    maxLength: 1000,
    description: "驳回、下架必须提供原因",
  })
  @ValidateIf(supplied)
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  @Matches(TEXT)
  reason?: string;
}

export class PublicPublicationQueryDto {
  @ApiPropertyOptional({ enum: PUBLICATION_KINDS })
  @ValidateIf(supplied)
  @IsIn(PUBLICATION_KINDS)
  kind?: PublicationKind;
  @ApiPropertyOptional({ maxLength: 80 })
  @ValidateIf(supplied)
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  @Matches(TEXT)
  q?: string;
  @ApiPropertyOptional({
    type: "integer",
    default: 1,
    minimum: 1,
    maximum: 10000,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page: number = 1;
  @ApiPropertyOptional({
    type: "integer",
    default: 12,
    minimum: 1,
    maximum: 50,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize: number = 12;
}

export class PrivatePublicationQueryDto extends PublicPublicationQueryDto {
  @ApiPropertyOptional({ enum: PUBLICATION_STATUSES })
  @ValidateIf(supplied)
  @IsIn(PUBLICATION_STATUSES)
  status?: PublicationStatus;
}

export class PublicPublicationDto extends PublicationFieldsDto {
  @ApiProperty({ type: Boolean }) isDemo!: boolean;
  @ApiProperty({ maxLength: 80 }) declare publisherName: string;
  @ApiProperty({ maxLength: 30 }) declare publisherPhone: string;
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ format: "date-time" }) updatedAt!: string;
  @ApiProperty({ type: String, format: "date-time", nullable: true })
  publishedAt!: string | null;
}

export class OwnedPublicationDto extends PublicPublicationDto {
  @ApiProperty({ type: String, format: "date-time", nullable: true })
  publicationFeePaidAt!: string | null;
  @ApiProperty() feeWaiverReason!: string;
  @ApiProperty({ type: String, format: "date-time", nullable: true })
  contactConsentAt!: string | null;
  @ApiProperty({ enum: PUBLICATION_STATUSES }) status!: PublicationStatus;
  @ApiProperty({ type: "integer", minimum: 1 }) revision!: number;
  @ApiProperty() reason!: string;
  @ApiProperty({ type: String, format: "date-time", nullable: true })
  submittedAt!: string | null;
  @ApiProperty({ type: String, format: "date-time", nullable: true })
  reviewedAt!: string | null;
}

export class PublicationEventDto {
  @ApiProperty() action!: string;
  @ApiProperty({ type: "integer", minimum: 1 }) revision!: number;
  @ApiProperty({ enum: PUBLICATION_STATUSES, nullable: true })
  fromStatus!: PublicationStatus | null;
  @ApiProperty({ enum: PUBLICATION_STATUSES }) toStatus!: PublicationStatus;
  @ApiProperty() reason!: string;
  @ApiProperty({ enum: ["user", "admin"] }) actorType!: string;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
}

export class OwnedPublicationDetailDto extends OwnedPublicationDto {
  @ApiProperty({ type: PublicationEventDto, isArray: true })
  history!: PublicationEventDto[];
}
export class PublicationAuthorDto {
  @ApiProperty() id!: string;
  @ApiProperty() nickname!: string;
  @ApiProperty() deleted!: boolean;
}
export class AdminPublicationDto extends OwnedPublicationDto {
  @ApiProperty({ type: PublicationAuthorDto }) author!: PublicationAuthorDto;
}
export class AdminPublicationDetailDto extends AdminPublicationDto {
  @ApiProperty({ type: PublicationEventDto, isArray: true })
  history!: PublicationEventDto[];
}
class PublicationPageDto {
  @ApiProperty({ type: "integer", minimum: 0 }) total!: number;
  @ApiProperty({ type: "integer", minimum: 1, maximum: 10000 }) page!: number;
  @ApiProperty({ type: "integer", minimum: 1, maximum: 50 }) pageSize!: number;
}
export class PublicPublicationPageDto extends PublicationPageDto {
  @ApiProperty({ type: PublicPublicationDto, isArray: true })
  items!: PublicPublicationDto[];
}
export class OwnedPublicationPageDto extends PublicationPageDto {
  @ApiProperty({ type: OwnedPublicationDto, isArray: true })
  items!: OwnedPublicationDto[];
}
export class AdminPublicationPageDto extends PublicationPageDto {
  @ApiProperty({ type: AdminPublicationDto, isArray: true })
  items!: AdminPublicationDto[];
}
