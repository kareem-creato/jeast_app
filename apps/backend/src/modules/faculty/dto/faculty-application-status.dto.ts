import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class FacultyApplicationStatusDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  institutionSlug: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  accountCode: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  password: string;
}
