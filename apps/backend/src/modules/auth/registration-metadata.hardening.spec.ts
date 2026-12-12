import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * Guards the public registration boundary without starting the HTTP server.
 * The authenticated academic-structure routes remain protected; only this
 * minimal slug-based metadata route is public.
 */
describe('Registration metadata boundary hardening', () => {
  const controller = readFileSync(
    join(process.cwd(), 'src/modules/auth/auth.controller.ts'),
    'utf8',
  );
  const service = readFileSync(
    join(process.cwd(), 'src/modules/auth/auth.service.ts'),
    'utf8',
  );

  it('exposes only an explicit public route for registration metadata', () => {
    expect(controller).toContain("@Get('registration-metadata/:institutionSlug')");
    expect(controller).toContain('@Public()');
  });

  it('returns only institution identity and academic option lists', () => {
    expect(service).toContain('async getRegistrationMetadata(');
    expect(service).toContain('select: { id: true, name: true, slug: true }');
    expect(service).toContain('select: { id: true, name: true, code: true }');
    expect(service).toContain(
      'select: { id: true, name: true, departmentId: true, orderIndex: true }',
    );
  });
});
