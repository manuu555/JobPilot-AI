import mammoth from 'mammoth';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export async function extractTextFromResume(buffer: Buffer, mimeType: string, fileName: string): Promise<string> {
  const lowerName = fileName.toLowerCase();

  if (mimeType === 'application/pdf' || lowerName.endsWith('.pdf')) {
    const pdfParse = require('pdf-parse') as (buf: Buffer) => Promise<{ text: string }>;
    const result = await pdfParse(buffer);
    return (result.text || '').replace(/\r\n/g, '\n').trim();
  }

  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerName.endsWith('.docx')
  ) {
    const result = await mammoth.extractRawText({ buffer });
    return (result.value || '').replace(/\r\n/g, '\n').trim();
  }

  if (mimeType === 'text/plain' || lowerName.endsWith('.txt')) {
    return buffer.toString('utf8').replace(/\r\n/g, '\n').trim();
  }

  throw new Error('Unsupported resume format. Please upload a PDF or DOCX file.');
}
