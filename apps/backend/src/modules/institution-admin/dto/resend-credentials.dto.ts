import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';
import { PASSWORD_POLICY_REGEX } from '../../auth/password-policy';

export class ResendCredentialsDto {
  @ApiProperty({ example: 'StrongPassword123!' })
  @IsString()
  @Matches(PASSWORD_POLICY_REGEX)
  password: string;
}
