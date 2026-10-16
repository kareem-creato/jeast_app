import { IsOptional, IsString, IsNumber, IsEnum, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { LectureType } from '@prisma/client';

export class CheckInDto {
  @ApiProperty({ example: 'QR_TOKEN_1002_BUCKET_548', description: 'Scanned 60s dynamic QR code token', required: false })
  @IsOptional()
  @IsString()
  qrToken?: string;

  @ApiProperty({ example: '489201', description: '6-digit OTP passcode for Web/Desktop manual fallback', required: false })
  @IsOptional()
  @IsString()
  passcode?: string;

  @ApiProperty({ example: 'JEASR_CAMPUS_WIFI_5G', description: 'Device connected Wi-Fi SSID name', required: false })
  @IsOptional()
  @IsString()
  wifiSsid?: string;

  @ApiProperty({ example: '192.168.1.45', description: 'Client IP address', required: false })
  @IsOptional()
  @IsString()
  deviceIp?: string;
}

export class HeartbeatDto {
  @ApiProperty({ example: 60, description: 'Active stay duration in seconds' })
  @IsNumber()
  durationSeconds: number;
}

export class CreateLectureDto {
  @ApiProperty({ example: 'محاضرة الخوارزميات المتقدمة', description: 'عنوان المحاضرة' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ example: 'c1', description: 'معرف المادة الدراسية' })
  @IsString()
  @IsNotEmpty()
  courseId: string;

  @ApiProperty({ enum: LectureType, example: 'IN_PERSON', description: 'نوع المحاضرة (IN_PERSON, ONLINE)' })
  @IsEnum(LectureType)
  type: LectureType;

  @ApiProperty({ example: '2026-08-14T09:00:00.000Z', description: 'وقت بداية المحاضرة' })
  @IsString()
  @IsNotEmpty()
  startTime: string;

  @ApiProperty({ example: '2026-08-14T10:30:00.000Z', description: 'وقت نهاية المحاضرة' })
  @IsString()
  @IsNotEmpty()
  endTime: string;

  @ApiProperty({ example: 'قاعة 401 - مبنى الحاسبات', description: 'اسم القاعة أو المكان', required: false })
  @IsOptional()
  @IsString()
  locationName?: string;

  @ApiProperty({ example: 'https://r2.jeasr.edu/recordings/lect_101.mp4', description: 'رابط البث الأونلاين أو التسجيل', required: false })
  @IsOptional()
  @IsString()
  meetingUrl?: string;
}

export class UploadRecordingDto {
  @ApiProperty({ example: 'https://r2.cloudflare.com/jeasr-bucket/cs301_lecture_1.mp4', description: 'رابط تخزين التسجيل السحابي (Cloudflare R2 / AWS S3)' })
  @IsString()
  @IsNotEmpty()
  recordingUrl: string;
}
