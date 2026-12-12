import { IsEmail, IsNotEmpty, IsString, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { PASSWORD_POLICY_REGEX } from '../../auth/password-policy';

export class UpdateAccountEmailDto {
  @ApiProperty()
  @IsEmail()
  email: string;

  @ApiProperty({
    description: 'New temporary password sent to the corrected email.',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(PASSWORD_POLICY_REGEX)
  password: string;
}
