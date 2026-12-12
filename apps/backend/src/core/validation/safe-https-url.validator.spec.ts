import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { IsSafeHttpsUrl } from './safe-https-url.validator';
import { UpdateMeetingDto } from '../../modules/lecture/dto/schedule-generation.dto';
import { CreateLectureDto } from '../../modules/lecture/dto/lecture.dto';

class UrlDto {
  @IsSafeHttpsUrl()
  url: string;
}

const isValid = (url: string) =>
  validateSync(plainToInstance(UrlDto, { url })).length === 0;

describe('IsSafeHttpsUrl', () => {
  const previousAllowlist = process.env.UPLOAD_URL_ALLOWED_HOSTS;

  afterEach(() => {
    if (previousAllowlist === undefined) {
      delete process.env.UPLOAD_URL_ALLOWED_HOSTS;
    } else {
      process.env.UPLOAD_URL_ALLOWED_HOSTS = previousAllowlist;
    }
  });

  it('accepts a public HTTPS URL', () => {
    expect(isValid('https://files.example.edu/lectures/record.mp4')).toBe(true);
  });

  it('rejects non-HTTPS, credentials, and unsafe literal hosts', () => {
    for (const url of [
      'http://files.example.edu/a.mp4',
      'https://user:pass@files.example.edu/a.mp4',
      'https://localhost/a.mp4',
      'https://127.0.0.1/a.mp4',
      'https://10.0.0.8/a.mp4',
      'https://172.16.4.2/a.mp4',
      'https://192.168.1.4/a.mp4',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/a.mp4',
      'https://[fd00::1]/a.mp4',
      'not-a-url',
    ]) {
      expect(isValid(url)).toBe(false);
    }
  });

  it('enforces the optional approved-host allowlist including subdomains', () => {
    process.env.UPLOAD_URL_ALLOWED_HOSTS = 'example.edu,storage.example.org';
    expect(isValid('https://files.example.edu/a.mp4')).toBe(true);
    expect(isValid('https://cdn.storage.example.org/a.mp4')).toBe(true);
    expect(isValid('https://evil.example.net/a.mp4')).toBe(false);
    expect(isValid('https://example.edu.evil.net/a.mp4')).toBe(false);
  });

  it('is wired into the meeting and lecture DTOs', () => {
    const courseId = 'course-1';
    const baseLecture = {
      title: 'محاضرة',
      courseId,
      startTime: '2026-12-06T09:00:00.000Z',
      endTime: '2026-12-06T10:00:00.000Z',
      type: 'IN_PERSON',
    };

    const badMeeting = plainToInstance(UpdateMeetingDto, {
      meetingUrl: 'http://localhost/room',
    });
    expect(validateSync(badMeeting).some((e) => e.property === 'meetingUrl')).toBe(
      true,
    );

    const badLecture = plainToInstance(CreateLectureDto, {
      ...baseLecture,
      meetingUrl: 'http://127.0.0.1/room',
    });
    expect(validateSync(badLecture).some((e) => e.property === 'meetingUrl')).toBe(
      true,
    );

    const goodLecture = plainToInstance(CreateLectureDto, {
      ...baseLecture,
      meetingUrl: 'https://meet.example.edu/room',
    });
    expect(validateSync(goodLecture)).toHaveLength(0);
  });
});
