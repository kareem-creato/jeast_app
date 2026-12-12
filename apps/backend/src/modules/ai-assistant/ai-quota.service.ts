import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../core/database/prisma.service';
import { AiQuotaPolicyDto } from './dto/ai-quota.dto';

const logger = new Logger('AiQuotaService');
const CAIRO = 'Africa/Cairo';
type Usage = { inputTokens?: number; outputTokens?: number };

function envNumber(name: string, fallback?: number): number {
  const raw = process.env[name];
  if (raw == null || raw.trim() === '') {
    if (fallback !== undefined) return fallback;
    throw new Error(`${name} is required for AI quota accounting.`);
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0)
    throw new Error(`${name} must be a non-negative number.`);
  return value;
}
function config() {
  return {
    inputPrice: envNumber('AI_INPUT_TOKEN_PRICE_USD_PER_MILLION', 0.1),
    outputPrice: envNumber('AI_OUTPUT_TOKEN_PRICE_USD_PER_MILLION', 0.4),
    avgInput: envNumber('AI_AVG_INPUT_TOKENS_PER_QUESTION', 2000),
    avgOutput: envNumber('AI_AVG_OUTPUT_TOKENS_PER_QUESTION', 1000),
    maxStudent: envNumber('PLATFORM_MAX_STUDENT_QUOTA', 10),
    maxFaculty: envNumber('PLATFORM_MAX_FACULTY_QUOTA', 30),
  };
}
function questionCost(input: number, output: number, c = config()) {
  return (input * c.inputPrice + output * c.outputPrice) / 1_000_000;
}
function cairoParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CAIRO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}
function cairoDayStart(now = new Date()) {
  const p = cairoParts(now);
  const approx = new Date(`${p.year}-${p.month}-${p.day}T00:00:00Z`);
  const local = new Intl.DateTimeFormat('en-US', {
    timeZone: CAIRO,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(approx);
  const h = Number(local.find((x) => x.type === 'hour')?.value ?? 0);
  const m = Number(local.find((x) => x.type === 'minute')?.value ?? 0);
  const s = Number(local.find((x) => x.type === 'second')?.value ?? 0);
  return new Date(approx.getTime() - ((h * 60 + m) * 60 + s) * 1000);
}
function nextCairoDay(now = new Date()) {
  const start = cairoDayStart(now);
  const p = cairoParts(new Date(start.getTime() + 36 * 60 * 60 * 1000));
  const approx = new Date(`${p.year}-${p.month}-${p.day}T00:00:00Z`);
  const local = new Intl.DateTimeFormat('en-US', {
    timeZone: CAIRO,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(approx);
  const elapsed = ['hour', 'minute', 'second'].map((t) =>
    Number(local.find((x) => x.type === t)?.value ?? 0),
  );
  return new Date(
    approx.getTime() -
      (elapsed[0] * 3600 + elapsed[1] * 60 + elapsed[2]) * 1000,
  );
}
function cairoMonthStart(now = new Date()) {
  const p = cairoParts(now);
  return cairoDayStart(new Date(`${p.year}-${p.month}-01T12:00:00Z`));
}
function values(dto: AiQuotaPolicyDto) {
  return {
    studentDailyQuota: dto.studentDailyQuota,
    facultyDailyQuota: dto.facultyDailyQuota,
    schoolDaysPerYear: dto.schoolDaysPerYear,
    expectedUsagePercent: dto.expectedUsagePercent,
    monthlyBudgetCap: dto.monthlyBudgetCap ?? null,
  };
}

@Injectable()
export class AiQuotaService {
  constructor(private readonly prisma: PrismaService) {}

  private validate(dto: AiQuotaPolicyDto) {
    const c = config();
    if (dto.studentDailyQuota > c.maxStudent)
      throw new BadRequestException(
        `حصة الطالب تتجاوز الحد الأقصى للمنصة (${c.maxStudent}).`,
      );
    if (dto.facultyDailyQuota > c.maxFaculty)
      throw new BadRequestException(
        `حصة عضو هيئة التدريس تتجاوز الحد الأقصى للمنصة (${c.maxFaculty}).`,
      );
    if (
      dto.monthlyBudgetCap != null &&
      (!Number.isFinite(dto.monthlyBudgetCap) || dto.monthlyBudgetCap <= 0)
    )
      throw new BadRequestException(
        'الميزانية الشهرية يجب أن تكون رقماً أكبر من صفر.',
      );
    return c;
  }

  async preview(institutionId: string, dto: AiQuotaPolicyDto) {
    const c = this.validate(dto);
    const [students, faculty] = await Promise.all([
      this.prisma.user.count({
        where: { institutionId, role: Role.STUDENT, status: 'ACTIVE' },
      }),
      this.prisma.user.count({
        where: { institutionId, role: Role.FACULTY, status: 'ACTIVE' },
      }),
    ]);
    const qCost = questionCost(c.avgInput, c.avgOutput, c);
    const expectedDaily =
      ((students * dto.studentDailyQuota + faculty * dto.facultyDailyQuota) *
        dto.expectedUsagePercent) /
      100;
    const maxDaily =
      students * dto.studentDailyQuota + faculty * dto.facultyDailyQuota;
    const expectedMonthly =
      ((expectedDaily * dto.schoolDaysPerYear) / 12) * qCost;
    const expectedAnnual = expectedDaily * dto.schoolDaysPerYear * qCost;
    const maxMonthly = ((maxDaily * dto.schoolDaysPerYear) / 12) * qCost;
    const maxAnnual = maxDaily * dto.schoolDaysPerYear * qCost;
    return {
      users: { students, faculty },
      expectedMonthlyCostUsd: Number(expectedMonthly.toFixed(6)),
      expectedAnnualCostUsd: Number(expectedAnnual.toFixed(6)),
      maximumMonthlyCostUsd: Number(maxMonthly.toFixed(6)),
      maximumAnnualCostUsd: Number(maxAnnual.toFixed(6)),
      expectedStudentAnnualCostUsd: Number(
        (
          ((dto.studentDailyQuota * dto.expectedUsagePercent) / 100) *
          dto.schoolDaysPerYear *
          qCost
        ).toFixed(6),
      ),
      maximumStudentAnnualCostUsd: Number(
        (dto.studentDailyQuota * dto.schoolDaysPerYear * qCost).toFixed(6),
      ),
      monthlyBudgetCapUsd: dto.monthlyBudgetCap ?? null,
      budgetWarning:
        dto.monthlyBudgetCap != null && expectedMonthly > dto.monthlyBudgetCap,
      pricing: {
        inputUsdPerMillion: c.inputPrice,
        outputUsdPerMillion: c.outputPrice,
        averageInputTokens: c.avgInput,
        averageOutputTokens: c.avgOutput,
      },
    };
  }

  async complete(
    institutionId: string,
    actorId: string,
    dto: AiQuotaPolicyDto,
  ) {
    this.validate(dto);
    const v = values(dto);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${institutionId}), hashtext('ai-quota-policy'))::text AS locked`;
      const old = await tx.aiQuotaPolicy.findFirst({
        where: { institutionId },
        orderBy: { version: 'desc' },
      });
      const policy = await tx.aiQuotaPolicy.create({
        data: {
          ...v,
          institutionId,
          version: (old?.version ?? 0) + 1,
          effectiveFrom: new Date(),
          approvedBy: actorId,
        },
      });
      await tx.aiQuotaPolicyHistory.create({
        data: {
          institutionId,
          policyId: policy.id,
          version: policy.version,
          oldValues: old
            ? {
                ...values(old as any),
                monthlyBudgetCap:
                  old.monthlyBudgetCap == null
                    ? null
                    : Number(old.monthlyBudgetCap),
              }
            : undefined,
          newValues: v,
          changedBy: actorId,
        },
      });
      return policy;
    });
  }

  async latest(institutionId: string) {
    const policy = await this.prisma.aiQuotaPolicy.findFirst({
      where: { institutionId, effectiveFrom: { lte: new Date() } },
      orderBy: [{ version: 'desc' }],
    });
    if (!policy)
      throw new NotFoundException('لم تضبط المؤسسة حصة المساعد الذكي بعد.');
    return policy;
  }

  async reserve(
    institutionId: string,
    userId: string,
    role: Role,
    model: string,
  ) {
    const c = config();
    const dayStart = cairoDayStart();
    const monthStart = cairoMonthStart();
    const now = new Date();
    const reservationCost = questionCost(c.avgInput, c.avgOutput, c);
    const id = randomUUID();
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${institutionId}), hashtext('ai-usage-budget'))::text AS locked`;
      await tx.aiUsageRecord.updateMany({
        where: {
          institutionId,
          state: 'reserved',
          createdAt: { lt: new Date(now.getTime() - 10 * 60 * 1000) },
        },
        data: { state: 'failed', reservedCostUsd: 0 },
      });
      const policy = await tx.aiQuotaPolicy.findFirst({
        where: { institutionId, effectiveFrom: { lte: now } },
        orderBy: { version: 'desc' },
      });
      if (!policy)
        throw new HttpException(
          'لم تضبط المؤسسة حصة المساعد الذكي بعد. تواصل مع مسؤول المؤسسة.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      const dailyQuota =
        role === Role.FACULTY
          ? policy.facultyDailyQuota
          : policy.studentDailyQuota;
      // Failed gateway calls are not billable questions and must not consume
      // a student's daily allowance. Reservations are still counted so
      // concurrent in-flight requests cannot exceed the quota.
      const used = await tx.aiUsageRecord.count({
        where: {
          institutionId,
          userId,
          createdAt: { gte: dayStart },
          state: { in: ['complete', 'reserved'] },
        },
      });
      if (used >= dailyQuota) {
        const remaining = Math.max(
          0,
          Math.ceil((nextCairoDay().getTime() - Date.now()) / 60000),
        );
        throw new HttpException(
          `انتهت حصتك اليومية (${dailyQuota} سؤال). تتجدد بعد ${remaining} دقيقة بتوقيت القاهرة.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (policy.monthlyBudgetCap != null) {
        const total = await tx.aiUsageRecord.aggregate({
          where: { institutionId, createdAt: { gte: monthStart } },
          _sum: { costUsd: true, reservedCostUsd: true },
        });
        const spent =
          Number(total._sum.costUsd ?? 0) +
          Number(total._sum.reservedCostUsd ?? 0);
        if (spent + reservationCost > Number(policy.monthlyBudgetCap))
          throw new HttpException(
            'بلغت المؤسسة سقف الإنفاق الشهري للمساعد الذكي. حاول لاحقاً أو تواصل مع المسؤول.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
      }
      const record = await tx.aiUsageRecord.create({
        data: {
          id,
          institutionId,
          userId,
          role,
          model,
          reservedCostUsd: reservationCost,
        },
      });
      return record.id;
    });
  }

  async settle(recordId: string, usage: Usage) {
    const c = config();
    const hasUsage =
      Number.isFinite(usage.inputTokens) && Number.isFinite(usage.outputTokens);
    const input = hasUsage ? usage.inputTokens! : c.avgInput;
    const output = hasUsage ? usage.outputTokens! : c.avgOutput;
    const cost = questionCost(input, output, c);
    const reservation = await this.prisma.aiUsageRecord.findFirst({
      where: { id: recordId, state: 'reserved' },
      select: { institutionId: true },
    });
    if (!reservation)
      throw new Error('AI usage reservation is not active for settlement');
    const transition = await this.prisma.aiUsageRecord.updateMany({
      where: { id: recordId, state: 'reserved' },
      data: {
        inputTokens: hasUsage ? input : null,
        outputTokens: hasUsage ? output : null,
        costUsd: cost,
        reservedCostUsd: 0,
        isEstimated: !hasUsage,
        state: 'complete',
      },
    });
    if (transition.count !== 1)
      throw new Error('AI usage reservation was already settled');
    const updated = { institutionId: reservation.institutionId };
    const policy = await this.prisma.aiQuotaPolicy.findFirst({
      where: { institutionId: updated.institutionId },
      orderBy: { version: 'desc' },
    });
    if (policy?.monthlyBudgetCap != null) {
      const sums = await this.prisma.aiUsageRecord.aggregate({
        where: {
          institutionId: updated.institutionId,
          createdAt: { gte: cairoMonthStart() },
        },
        _sum: { costUsd: true, reservedCostUsd: true },
      });
      const amount =
        Number(sums._sum.costUsd ?? 0) + Number(sums._sum.reservedCostUsd ?? 0);
      if (amount >= Number(policy.monthlyBudgetCap) * 0.8)
        logger.warn(
          `AI monthly budget reached 80% institution=${updated.institutionId} spend_usd=${amount.toFixed(6)} cap_usd=${policy.monthlyBudgetCap}`,
        );
    }
  }

  async fail(recordId: string) {
    // A late failure callback must never overwrite an already completed usage
    // row; only an active reservation may transition to failed.
    await this.prisma.aiUsageRecord.updateMany({
      where: { id: recordId, state: 'reserved' },
      data: { reservedCostUsd: 0, state: 'failed' },
    });
  }

  async remaining(institutionId: string, userId: string, role: Role) {
    const policy = await this.latest(institutionId);
    const quota =
      role === Role.FACULTY
        ? policy.facultyDailyQuota
        : policy.studentDailyQuota;
    const used = await this.prisma.aiUsageRecord.count({
      where: {
        institutionId,
        userId,
        createdAt: { gte: cairoDayStart() },
        state: { in: ['complete', 'reserved'] },
      },
    });
    return {
      quota,
      used,
      remaining: Math.max(quota - used, 0),
      resetsAt: nextCairoDay().toISOString(),
      timeZone: CAIRO,
    };
  }

  async institutionUsage(institutionId: string) {
    const monthStart = cairoMonthStart();
    const [users, records] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          institutionId,
          role: { in: [Role.STUDENT, Role.FACULTY] },
          status: 'ACTIVE',
        },
        select: { id: true, name: true, username: true, role: true },
      }),
      this.prisma.aiUsageRecord.findMany({
        where: { institutionId, createdAt: { gte: monthStart } },
        select: {
          userId: true,
          role: true,
          inputTokens: true,
          outputTokens: true,
          costUsd: true,
          createdAt: true,
        },
      }),
    ]);
    const map = new Map<string, any>();
    for (const user of users)
      map.set(user.id, {
        ...user,
        dailyQuota: 0,
        questionsThisMonth: 0,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
      });
    const policy = await this.prisma.aiQuotaPolicy.findFirst({
      where: { institutionId },
      orderBy: { version: 'desc' },
    });
    for (const item of map.values())
      item.dailyQuota =
        item.role === Role.FACULTY
          ? (policy?.facultyDailyQuota ?? 0)
          : (policy?.studentDailyQuota ?? 0);
    for (const record of records) {
      const item = map.get(record.userId);
      if (!item) continue;
      item.questionsThisMonth++;
      item.inputTokens += record.inputTokens ?? 0;
      item.outputTokens += record.outputTokens ?? 0;
      item.costUsd += Number(record.costUsd);
    }
    return {
      monthStartsAt: monthStart.toISOString(),
      byRole: Object.values(Role)
        .filter((role) => role !== Role.ADMIN)
        .map((role) => ({
          role,
          users: users.filter((u) => u.role === role).length,
          questions: records.filter((r) => r.role === role).length,
          inputTokens: records
            .filter((r) => r.role === role)
            .reduce((n, r) => n + (r.inputTokens ?? 0), 0),
          outputTokens: records
            .filter((r) => r.role === role)
            .reduce((n, r) => n + (r.outputTokens ?? 0), 0),
          costUsd: Number(
            records
              .filter((r) => r.role === role)
              .reduce((n, r) => n + Number(r.costUsd), 0)
              .toFixed(8),
          ),
        })),
      users: [...map.values()],
    };
  }

  async history(institutionId: string) {
    return this.prisma.aiQuotaPolicyHistory.findMany({
      where: { institutionId },
      orderBy: { version: 'desc' },
      take: 100,
      select: {
        version: true,
        oldValues: true,
        newValues: true,
        changedBy: true,
        createdAt: true,
      },
    });
  }
}
