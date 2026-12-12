import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class AiQuotaPolicyDto {
  @Type(() => Number) @IsInt() @Min(0) studentDailyQuota: number;
  @Type(() => Number) @IsInt() @Min(0) facultyDailyQuota: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(366) schoolDaysPerYear: number;
  @Type(() => Number) @IsInt() @Min(0) @Max(100) expectedUsagePercent: number;
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.000001)
  monthlyBudgetCap?: number;
}
