import {
  IsOptional,
  IsString,
  IsNumber,
  IsEnum,
  IsNotEmpty,
  IsDateString,
  Matches,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  LectureType,
  RecordingProvider,
} from '@prisma/client';
import { IsSafeHttpsUrl } from '../../../core/validation/safe-https-url.validator';

/**
 * Check-in request contract (mobile must follow this order):
 *   1. POST /lectures/:id/check-in-challenge  -> { challenge, bucket, expiresAt }
 *   2. POST /lectures/:id/check-in            -> {
 *        challenge: <returned challenge>,
 *        qrToken?: <scanned QR_LECTURE token>,
 *        passcode?: <6-digit passcode>,        // one of qrToken/passcode is required
 *        wifiSsid?: string,
 *        deviceIp?: string,
 *      }
 * The challenge is HMAC-bound to the authenticated student, lecture,
 * institution and time bucket. It is stateless; no secret is returned.
 */
export class CheckInDto {
  @ApiProperty({
    example:
      'CHK_LECTURE:lecture-1:948576:9f0c1a2b3d4e5f607182',
    description:
      'Short-lived student-bound challenge from POST /lectures/:id/check-in-challenge',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^CHK_LECTURE:[^:]+:\d{1,12}:[a-f0-9]{20}$/)
  challenge: string;

  @ApiProperty({
    example: 'QR_LECTURE:lecture-1:948576:a1b2c3d4e5',
    description: 'Scanned 60s dynamic QR code token',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Matches(/^QR_LECTURE:[^:]+:\d{1,12}:[a-f0-9]{10}$/)
  qrToken?: string;

  @ApiProperty({
    example: '489201',
    description: '6-digit OTP passcode for Web/Desktop manual fallback',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/)
  passcode?: string;

  @ApiProperty({
    example: 'JEASR_CAMPUS_WIFI_5G',
    description: 'Device connected Wi-Fi SSID name',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  wifiSsid?: string;

  @ApiProperty({
    example: '192.168.1.45',
    description: 'Client IP address',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  deviceIp?: string;
}

export class HeartbeatDto {
  @ApiProperty({ example: 60, description: 'Active stay duration in seconds' })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(3600)
  durationSeconds: number;
}

export class CreateLectureDto {
  @ApiProperty({
    example: 'محاضرة الخوارزميات المتقدمة',
    description: 'عنوان المحاضرة',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ example: 'c1', description: 'معرف المادة الدراسية' })
  @IsString()
  @IsNotEmpty()
  courseId: string;

  @ApiProperty({
    enum: LectureType,
    example: 'IN_PERSON',
    description: 'نوع المحاضرة (IN_PERSON, ONLINE)',
  })
  @IsEnum(LectureType)
  type: LectureType;

  @ApiProperty({
    example: '2026-08-14T09:00:00.000Z',
    description: 'وقت بداية المحاضرة',
  })
  @IsString()
  @IsNotEmpty()
  @IsDateString()
  startTime: string;

  @ApiProperty({
    example: '2026-08-14T10:30:00.000Z',
    description: 'وقت نهاية المحاضرة',
  })
  @IsString()
  @IsNotEmpty()
  @IsDateString()
  endTime: string;

  @ApiProperty({
    example: 'قاعة 401 - مبنى الحاسبات',
    description: 'اسم القاعة أو المكان',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  locationName?: string;

  @ApiProperty({
    example: 'https://r2.jeasr.edu/recordings/lect_101.mp4',
    description: 'رابط البث الأونلاين أو التسجيل',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  @IsSafeHttpsUrl()
  meetingUrl?: string;

  @ApiProperty({
    description: 'Actual AcademicYear.id (not a display label); optional. Tenant-validated; persisted.',
    required: false,
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  academicYearId?: string;

  @ApiProperty({
    description:
      'Assigned lecturer `User.id` for this course (must have `FacultyCourse` for the course + institution). ' +
      'Defaults to the creating user; an ADMIN is NOT implicitly the lecturer.',
    required: false,
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  facultyId?: string;
}

export class UploadRecordingDto {
  @ApiProperty({
    example: 'https://r2.cloudflare.com/jeasr-bucket/cs301_lecture_1.mp4',
    description: 'رابط تخزين التسجيل السحابي (Cloudflare R2 / AWS S3)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  @IsSafeHttpsUrl()
  recordingUrl: string;

  @ApiProperty({
    enum: RecordingProvider,
    example: RecordingProvider.CUSTOM,
    required: false,
  })
  @IsOptional()
  @IsEnum(RecordingProvider)
  recordingProvider?: RecordingProvider;
}
