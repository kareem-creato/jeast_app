import { ForbiddenException } from '@nestjs/common';
import { DocumentFileType, Role } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DocumentsService } from './documents.service';
import { CreateCourseDocumentDto } from './dto/documents.dto';

describe('course document hardening', () => {
  const institutionId = 'institution-1';

  function createPrismaMock() {
    return {
      course: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'course-1',
          institutionId,
          departmentId: 'department-1',
          academicLevelId: 'level-1',
          academicYearId: 'year-1',
        }),
      },
      facultyCourse: { findFirst: jest.fn().mockResolvedValue(null) },
      courseDocument: { create: jest.fn().mockResolvedValue({ id: 'doc-1' }) },
    };
  }

  const dto: CreateCourseDocumentDto = {
    title: 'محاضرة 1',
    fileUrl: 'https://storage.example.test/doc.pdf',
    courseId: 'course-1',
    fileType: DocumentFileType.PDF,
  };

  it('blocks faculty from uploading to a course they are not assigned to', async () => {
    const prisma = createPrismaMock();
    const service = new DocumentsService(prisma as any);

    await expect(
      service.createCourseDocument(dto, {
        institutionId,
        userId: 'faculty-1',
        role: Role.FACULTY,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.facultyCourse.findFirst).toHaveBeenCalledWith({
      where: {
        courseId: 'course-1',
        facultyId: 'faculty-1',
        institutionId,
      },
      select: { id: true },
    });
    expect(prisma.courseDocument.create).not.toHaveBeenCalled();
  });

  it('lets institution admins upload to a course in their tenant', async () => {
    const prisma = createPrismaMock();
    const service = new DocumentsService(prisma as any);

    await service.createCourseDocument(dto, {
      institutionId,
      userId: 'admin-1',
      role: Role.ADMIN,
    });

    expect(prisma.courseDocument.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          institutionId,
          courseId: 'course-1',
          facultyId: 'admin-1',
        }),
      }),
    );
  });

  it('validates document size bounds', () => {
    const invalid = plainToInstance(CreateCourseDocumentDto, {
      ...dto,
      fileSize: -1,
    });
    expect(validateSync(invalid)).not.toHaveLength(0);
  });
});
