import {
  registerDecorator,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isIP } from 'node:net';

/**
 * Rejects non-HTTPS URLs, embedded credentials, loopback/private/link-local
 * literal hosts, and (when configured) hosts outside an explicit allowlist.
 *
 * `UPLOAD_URL_ALLOWED_HOSTS` is an optional comma-separated list of approved
 * host suffixes such as `r2.example.edu,storage.example.org`. When it is set,
 * only those hosts (or their subdomains) are accepted. It is intentionally
 * optional so existing deployments are not broken without an owner decision.
 */
function isDisallowedIpv4(host: string): boolean {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) {
    return false;
  }
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

function isDisallowedHost(hostname: string): boolean {
  const host = hostname
    .toLowerCase()
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .replace(/\.$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local')
  ) {
    return true;
  }
  const ipVersion = isIP(host);
  if (ipVersion === 4) return isDisallowedIpv4(host);
  if (ipVersion === 6) {
    return (
      host === '::1' ||
      host === '::' ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('::ffff:0:') ||
      (host.startsWith('::ffff:') && isDisallowedIpv4(host.slice(7)))
    );
  }
  return false;
}

@ValidatorConstraint({ name: 'isSafeHttpsUrl', async: false })
export class IsSafeHttpsUrlConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string' || !value.trim()) return false;
    let parsed: URL;
    try {
      parsed = new URL(value.trim());
    } catch {
      return false;
    }
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (isDisallowedHost(parsed.hostname)) return false;

    const allowlist = (process.env.UPLOAD_URL_ALLOWED_HOSTS ?? '')
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean);
    if (allowlist.length === 0) return true;
    const host = parsed.hostname.toLowerCase();
    return allowlist.some(
      (approved) => host === approved || host.endsWith(`.${approved}`),
    );
  }

  defaultMessage(): string {
    return 'يجب أن يكون الرابط HTTPS عاماً وصالحاً دون بيانات اعتماد أو عنوان خاص.';
  }
}

export function IsSafeHttpsUrl(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: IsSafeHttpsUrlConstraint,
    });
  };
}
