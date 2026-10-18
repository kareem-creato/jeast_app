import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { SemanticSearchDto } from './dto/knowledge-base.dto';
import { inflateSync } from 'zlib';
import {
  getKnowledgeBaseLimits,
  maxUploadMessage,
} from './knowledge-base.limits';

@Injectable()
export class KnowledgeBaseService {
  constructor(private prisma: PrismaService) {}

  private institution(user: any): string {
    if (!user?.institutionId)
      throw new ForbiddenException('حساب المستخدم غير مرتبط بمؤسسة');
    return user.institutionId;
  }

  // Extract text from ordinary text-based PDFs. Image-only/scanned PDFs are rejected
  // so the system never indexes invented placeholder text.
  private extractPdfText(bytes: Buffer): string {
    const streamMarker = Buffer.from('stream');
    const endMarker = Buffer.from('endstream');
    const decodedStreams: string[] = [];
    const maxDecodedBytes = getKnowledgeBaseLimits().maxExtractedChars * 4;
    let decodedByteCount = 0;
    let cursor = 0;
    while (cursor < bytes.length) {
      const markerAt = bytes.indexOf(streamMarker, cursor);
      if (markerAt < 0) break;
      const dictionaryStart = bytes.lastIndexOf(Buffer.from('<<'), markerAt);
      const dictionaryEnd = bytes.lastIndexOf(Buffer.from('>>'), markerAt);
      if (
        dictionaryStart < 0 ||
        dictionaryEnd < dictionaryStart ||
        markerAt - dictionaryStart > 8192
      ) {
        cursor = markerAt + streamMarker.length;
        continue;
      }
      const dictionary = bytes
        .subarray(dictionaryStart, markerAt)
        .toString('latin1');
      let start = markerAt + streamMarker.length;
      if (bytes[start] === 13 && bytes[start + 1] === 10) start += 2;
      else if (bytes[start] === 10 || bytes[start] === 13) start++;
      const end = bytes.indexOf(endMarker, start);
      if (end < 0) break;
      cursor = end + endMarker.length;
      if (/\/Subtype\s*\/Image\b/.test(dictionary)) continue;
      let data = bytes.subarray(start, end);
      while (
        data.length &&
        (data[data.length - 1] === 10 || data[data.length - 1] === 13)
      )
        data = data.subarray(0, data.length - 1);
      const decoded = /\/FlateDecode/.test(dictionary)
        ? this.tryInflate(data, Math.max(1, maxDecodedBytes - decodedByteCount))
        : data;
      decodedByteCount += decoded.length;
      if (decodedByteCount > maxDecodedBytes) {
        throw new BadRequestException(
          'تجاوز محتوى PDF حد المعالجة الآمن؛ قلّل النص أو أزل بيانات PDF غير النصية الزائدة.',
        );
      }
      decodedStreams.push(decoded.toString('latin1'));
    }

    const cmap = new Map<string, string>();
    for (const stream of decodedStreams) {
      for (const [key, value] of this.readUnicodeCMap(stream))
        cmap.set(key, value);
    }
    const pieces: string[] = [];
    const textOps =
      /(\(((?:\\.|[^\\)])*)\)|<([0-9A-Fa-f\s]+)>)\s*\]?\s*(?:Tj|'|"|TJ)/gs;
    let extractedChars = 0;
    for (const decoded of decodedStreams) {
      let match: RegExpExecArray | null;
      textOps.lastIndex = 0;
      while ((match = textOps.exec(decoded)) !== null) {
        let piece: string;
        if (match[2] !== undefined) {
          piece = match[2]
            .replace(/\\([()\\])/g, '$1')
            .replace(/\\n/g, '\n')
            .replace(/\\r/g, '\n')
            .replace(/\\t/g, ' ');
        } else {
          const hex = match[3].replace(/\s/g, '');
          const mapped = this.mapCMapHex(hex, cmap);
          if (mapped !== null) piece = mapped;
          else {
            const bytes = Buffer.from(hex.length % 2 ? `${hex}0` : hex, 'hex');
            if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
              const utf16 = Buffer.from(bytes.subarray(2));
              for (let index = 0; index + 1 < utf16.length; index += 2)
                [utf16[index], utf16[index + 1]] = [
                  utf16[index + 1],
                  utf16[index],
                ];
              piece = utf16.toString('utf16le');
            } else piece = bytes.toString('latin1');
          }
        }
        extractedChars += piece.length;
        if (extractedChars > getKnowledgeBaseLimits().maxExtractedChars) {
          throw new BadRequestException(
            `تجاوز النص المستخرج الحد الأقصى (${getKnowledgeBaseLimits().maxExtractedChars} حرف).`,
          );
        }
        pieces.push(piece);
      }
    }
    return pieces
      .join(' ')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private readUnicodeCMap(source: string): Map<string, string> {
    const cmap = new Map<string, string>();
    const decodeUnicode = (hex: string) => {
      const clean = hex.replace(/\s/g, '');
      const bytes = Buffer.from(clean.length % 2 ? `${clean}0` : clean, 'hex');
      if (bytes.length % 2) return bytes.toString('latin1');
      const utf16 = Buffer.from(bytes);
      for (let i = 0; i + 1 < utf16.length; i += 2)
        [utf16[i], utf16[i + 1]] = [utf16[i + 1], utf16[i]];
      return utf16.toString('utf16le');
    };
    for (const block of source.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const pair of block[1].matchAll(/<([\da-f]+)>\s*<([\da-f]+)>/gi))
        cmap.set(pair[1].toUpperCase(), decodeUnicode(pair[2]));
    }
    for (const block of source.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const range of block[1].matchAll(
        /<([\da-f]+)>\s*<([\da-f]+)>\s*<([\da-f]+)>/gi,
      )) {
        const first = parseInt(range[1], 16),
          last = parseInt(range[2], 16),
          destination = parseInt(range[3], 16);
        for (let code = first; code <= last && code - first < 2048; code++) {
          cmap.set(
            code.toString(16).padStart(range[1].length, '0').toUpperCase(),
            decodeUnicode(
              (destination + code - first)
                .toString(16)
                .padStart(range[3].length, '0'),
            ),
          );
        }
      }
    }
    return cmap;
  }

  private mapCMapHex(hex: string, cmap: Map<string, string>): string | null {
    if (!cmap.size) return null;
    const widths = [...new Set([...cmap.keys()].map((key) => key.length))].sort(
      (a, b) => b - a,
    );
    let offset = 0;
    let result = '';
    while (offset < hex.length) {
      const code = widths.find((width) =>
        cmap.has(hex.slice(offset, offset + width).toUpperCase()),
      );
      if (!code) return null;
      result += cmap.get(hex.slice(offset, offset + code).toUpperCase());
      offset += code;
    }
    return result;
  }

  private tryInflate(data: Buffer, maxOutputLength: number): Buffer {
    try {
      return inflateSync(data, { maxOutputLength });
    } catch (error) {
      if (
        error instanceof Error &&
        /buffer larger than|output length/i.test(error.message)
      ) {
        throw new BadRequestException(
          'تجاوز محتوى PDF حد المعالجة الآمن؛ قلّل النص أو أزل بيانات PDF غير النصية الزائدة.',
        );
      }
      return Buffer.alloc(0);
    }
  }

  private chunkText(text: string, size = 900, overlap = 120): string[] {
    const chunks: string[] = [];
    for (let start = 0; start < text.length;) {
      let end = Math.min(start + size, text.length);
      if (end < text.length) {
        const boundary = text.lastIndexOf(' ', end);
        if (boundary > start + size * 0.65) end = boundary;
      }
      const chunk = text.slice(start, end).trim();
      if (chunk) chunks.push(chunk);
      if (end >= text.length) break;
      start = Math.max(start + 1, end - overlap);
    }
    return chunks;
  }

  async uploadPdf(file: Express.Multer.File, title: string, user: any) {
    const institutionId = this.institution(user);
    if (
      !file ||
      file.mimetype !== 'application/pdf' ||
      !file.originalname.toLowerCase().endsWith('.pdf')
    ) {
      throw new BadRequestException('يسمح برفع ملفات PDF فقط');
    }
    const limits = getKnowledgeBaseLimits();
    if (
      !Buffer.isBuffer(file.buffer) ||
      file.buffer.length === 0 ||
      file.buffer.length > limits.maxUploadBytes ||
      !file.buffer.subarray(0, 1024).toString('latin1').includes('%PDF-')
    ) {
      if (
        Buffer.isBuffer(file.buffer) &&
        file.buffer.length > limits.maxUploadBytes
      ) {
        throw new BadRequestException(maxUploadMessage());
      }
      throw new BadRequestException('ملف PDF غير صالح');
    }
    const rawText = this.extractPdfText(file.buffer);
    if (rawText.length < 40)
      throw new BadRequestException(
        'لم يمكن استخراج نص من PDF. ارفع نسخة نصية قابلة للبحث، فالمستندات الممسوحة ضوئياً غير مدعومة بعد.',
      );
    const chunks = this.chunkText(rawText);
    if (!chunks.length)
      throw new BadRequestException('لا يحتوي الملف على نص قابل للفهرسة');
    if (chunks.length > limits.maxChunks) {
      throw new BadRequestException(
        `يتجاوز المستند الحد الأقصى للمقاطع (${limits.maxChunks} مقطع). قلّل النص المستخرج.`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const doc = await tx.knowledgeDocument.create({
        data: {
          title: title?.trim() || file.originalname.replace(/\.pdf$/i, ''),
          fileName: file.originalname,
          fileType: 'PDF',
          fileSize: file.buffer.length,
          fileData: file.buffer,
          uploadedBy: user.email || user.userId || 'Admin',
          institutionId,
        },
      });
      await tx.documentChunk.createMany({
        data: chunks.map((content, chunkIndex) => ({
          documentId: doc.id,
          chunkIndex,
          content,
          tokenCount: Math.ceil(content.length / 4),
          institutionId,
        })),
      });
      return {
        success: true,
        documentId: doc.id,
        title: doc.title,
        totalChunksCount: chunks.length,
      };
    });
  }

  async getDocuments(user: any) {
    return this.prisma.knowledgeDocument.findMany({
      where: { institutionId: this.institution(user) },
      select: {
        id: true,
        title: true,
        fileName: true,
        fileType: true,
        fileSize: true,
        uploadedBy: true,
        createdAt: true,
        _count: { select: { chunks: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async searchSemantic(dto: SemanticSearchDto, user: any) {
    if (!dto.query?.trim())
      throw new BadRequestException('يرجى تقديم نص الاستعلام');
    const institutionId = this.institution(user);
    const stopWords = new Set([
      'ما',
      'هي',
      'هو',
      'هل',
      'من',
      'في',
      'على',
      'عن',
      'الى',
      'إلى',
      'كم',
      'متى',
      'كيف',
      'و',
      'او',
      'أو',
      'the',
      'what',
      'is',
      'are',
      'of',
      'for',
      'in',
      'to',
    ]);
    const tokenize = (value: string) =>
      this.normalize(value)
        .split(/\s+/)
        .map((word) =>
          word.startsWith('ال') && word.length > 4 ? word.slice(2) : word,
        )
        .filter((word) => word.length > 1 && !stopWords.has(word));
    const words = tokenize(dto.query);
    if (!words.length)
      return { query: dto.query, resultsCount: 0, results: [] };
    const chunks = await this.prisma.documentChunk.findMany({
      where: { institutionId, document: { institutionId } },
      include: {
        document: {
          select: { id: true, title: true, fileType: true, fileName: true },
        },
      },
    });
    const results = chunks
      .map((chunk) => {
        const content = this.normalize(chunk.content);
        const contentWords = new Set(tokenize(chunk.content));
        const matched = words.filter((word) => contentWords.has(word)).length;
        const phraseBonus = content.includes(this.normalize(dto.query))
          ? 0.25
          : 0;
        return {
          chunkId: chunk.id,
          documentId: chunk.documentId,
          documentTitle: chunk.document.title,
          fileName: chunk.document.fileName,
          fileType: chunk.document.fileType,
          chunkIndex: chunk.chunkIndex,
          pageNumber: chunk.pageNumber,
          content: chunk.content,
          similarityScore: Math.round(
            Math.min(1, matched / words.length + phraseBonus) * 100,
          ),
        };
      })
      .filter((item) => item.similarityScore > 0)
      .sort((a, b) => b.similarityScore - a.similarityScore)
      .slice(0, Math.min(Math.max(dto.topK || 5, 1), 10));
    return { query: dto.query, resultsCount: results.length, results };
  }

  async getChunkSource(chunkId: string, user: any) {
    const chunk = await this.prisma.documentChunk.findFirst({
      where: {
        id: chunkId,
        institutionId: this.institution(user),
        document: { institutionId: this.institution(user) },
      },
      include: {
        document: {
          select: { id: true, title: true, fileType: true, fileName: true },
        },
      },
    });
    if (!chunk)
      throw new NotFoundException('المصدر المحدد غير موجود ضمن ملفات مؤسستك');
    return {
      chunkId: chunk.id,
      documentId: chunk.documentId,
      documentTitle: chunk.document.title,
      fileName: chunk.document.fileName,
      fileType: chunk.document.fileType,
      chunkIndex: chunk.chunkIndex,
      pageNumber: chunk.pageNumber,
      content: chunk.content,
      similarityScore: 100,
    };
  }

  private normalize(value: string): string {
    return value
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
}
