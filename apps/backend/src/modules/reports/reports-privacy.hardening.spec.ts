import { readFileSync } from 'fs';
import { join } from 'path';
import { ReportsService } from './reports.service';

/**
 * Source-level regression guard for a configuration/data-shape boundary that
 * is not reachable without a live PostgreSQL instance. It complements the
 * full Jest suite and the Flutter report-screen tests.
 */
describe('Cohort report privacy hardening', () => {
  const source = readFileSync(
    join(process.cwd(), 'src/modules/reports/reports.service.ts'),
    'utf8',
  );

  it('uses pseudonymous labels instead of student identifiers in report rows', () => {
    const rowStart = source.indexOf("studentLabel: 'طالب'");
    const rowEnd = source.indexOf('// 7. Assemble Authoritative Snapshot Data');
    expect(rowStart).toBeGreaterThan(-1);
    expect(rowEnd).toBeGreaterThan(rowStart);
    const reportRow = source.slice(rowStart, rowEnd);
    expect(reportRow).not.toContain('accountCode:');
    expect(reportRow).not.toContain('name: student');
    expect(reportRow).not.toContain('studentId: student.id');
  });

  it('keeps the best-student entry free of personal identity', () => {
    expect(source).toContain("studentLabel: 'الطالب الأعلى تحصيلاً'");
    expect(source).not.toContain('name: studentAverages[0].name');
  });
});

describe('Cohort report AI output sanitization', () => {
  const gatewayResponse = (content: string) =>
    new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  let service: ReportsService;

  beforeEach(() => {
    process.env.OMNIROUTE_MODEL_REPORTS = 'test/reports-model';
    service = new ReportsService({} as any);
  });

  afterEach(() => {
    delete process.env.OMNIROUTE_MODEL_REPORTS;
    jest.restoreAllMocks();
  });

  const invoke = (payload: Record<string, unknown>) => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(gatewayResponse(JSON.stringify(payload)));
    return (service as any).callOmniRouteGemini({});
  };

  const validPayload = () => ({
    executiveSummary: '  ملخص تنفيذي  ',
    strengths: ['قوة صحيحة'],
    weaknesses: ['ضعف صحيح'],
    academicAnalysis: 'تحليل أكاديمي',
    attendanceAnalysis: 'تحليل حضور',
    facultyLoadAnalysis: 'تحليل عبء',
    recommendations: ['توصية صحيحة'],
  });

  it('trims text and drops non-string or empty list entries', async () => {
    const result = await invoke({
      ...validPayload(),
      strengths: ['  قوة  ', { injected: 'object' }, '', 42],
      recommendations: ['توصية', null, '  '],
    });
    expect(result.isAvailable).toBe(true);
    expect(result.executiveSummary).toBe('ملخص تنفيذي');
    expect(result.strengths).toEqual(['قوة']);
    expect(result.recommendations).toEqual(['توصية']);
  });

  it('falls back to isAvailable:false when a required field is oversized', async () => {
    const result = await invoke({
      ...validPayload(),
      executiveSummary: 'x'.repeat(4_001),
    });
    expect(result.isAvailable).toBe(false);
    expect(result.executiveSummary).not.toContain('xxxxxxxxxx');
  });

  it('falls back to isAvailable:false when a required field is not a string', async () => {
    const result = await invoke({
      ...validPayload(),
      academicAnalysis: { nested: 'object' },
    });
    expect(result.isAvailable).toBe(false);
  });
});
