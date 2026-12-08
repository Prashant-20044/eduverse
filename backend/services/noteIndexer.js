const mongoose = require('mongoose');
const NoteChunk = require('../models/NoteChunk');
const Class = require('../models/Class');

const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_PDF_PAGES = 100;
const MAX_CHUNKS_PER_MATERIAL = 80;
const CHUNK_SIZE = 1100;
const CHUNK_OVERLAP = 160;
const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'but', 'by', 'can', 'do',
  'for', 'from', 'how', 'i', 'in', 'is', 'it', 'of', 'on', 'or', 'that', 'the',
  'this', 'to', 'was', 'what', 'when', 'where', 'which', 'with', 'you', 'your',
]);

const tokenize = (value = '') => value.toLowerCase()
  .match(/[a-z0-9]+/g)?.filter((term) => term.length > 1 && !STOP_WORDS.has(term)) || [];

const fetchPdf = async (url) => {
  const parsedUrl = new URL(url);
  if (parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== 'res.cloudinary.com') {
    throw new Error('Only HTTPS Cloudinary PDFs can be indexed.');
  }

  const response = await fetch(parsedUrl, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Could not download class note (HTTP ${response.status}).`);

  const length = Number(response.headers.get('content-length') || 0);
  if (length > MAX_PDF_BYTES) throw new Error('PDF is too large to index.');

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_PDF_BYTES) throw new Error('PDF is too large to index.');
  return buffer;
};

const splitText = (text) => {
  const chunks = [];
  let start = 0;
  while (start < text.length && chunks.length < MAX_CHUNKS_PER_MATERIAL) {
    const end = Math.min(start + CHUNK_SIZE, text.length);
    const value = text.slice(start, end).trim();
    if (value) chunks.push(value);
    if (end === text.length) break;
    start = end - CHUNK_OVERLAP;
  }
  return chunks;
};

const extractPdfPages = async (buffer) => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    useSystemFonts: true,
  });

  try {
    const pdf = await loadingTask.promise;
    const pageCount = Math.min(pdf.numPages, MAX_PDF_PAGES);
    const pages = [];

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => typeof item.str === 'string' ? item.str : '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) pages.push({ pageNumber, text });
      page.cleanup();
    }

    return pages;
  } finally {
    await loadingTask.destroy();
  }
};

const indexPdfMaterial = async ({ classId, materialId, filename, url }) => {
  if (!mongoose.isValidObjectId(classId) || !mongoose.isValidObjectId(materialId)) {
    throw new Error('Invalid class note identifiers.');
  }

  const buffer = await fetchPdf(url);
  const pages = await extractPdfPages(buffer);
  const documents = [];

  for (const page of pages) {
    for (const text of splitText(page.text)) {
      if (documents.length >= MAX_CHUNKS_PER_MATERIAL) break;
      documents.push({
        classId,
        materialId,
        filename: (filename || 'class-note.pdf').slice(0, 240),
        pageNumber: page.pageNumber,
        chunkIndex: documents.length,
        text,
      });
    }
    if (documents.length >= MAX_CHUNKS_PER_MATERIAL) break;
  }

  await NoteChunk.deleteMany({ classId, materialId });
  if (documents.length) await NoteChunk.insertMany(documents, { ordered: true });
  await Class.updateOne(
    { _id: classId, 'materials._id': materialId },
    { $set: {
      'materials.$.textIndexStatus': documents.length ? 'ready' : 'empty',
      'materials.$.textIndexedAt': new Date(),
      'materials.$.textChunkCount': documents.length,
    } }
  );
  return { chunks: documents.length, pages: pages.length };
};

const removeMaterialChunks = (classId, materialId) =>
  NoteChunk.deleteMany({ classId, materialId });

const retrieveRelevantChunks = async ({ classId, materialIds, query, limit = 6 }) => {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length || !materialIds.length) return [];

  const chunks = await NoteChunk.find({
    classId,
    materialId: { $in: materialIds },
  })
    .select('materialId filename pageNumber chunkIndex text')
    .limit(1200)
    .lean();

  if (!chunks.length) return [];

  const tokenized = chunks.map((chunk) => tokenize(chunk.text));
  const documentFrequency = new Map();
  for (const tokens of tokenized) {
    for (const term of new Set(tokens)) {
      documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
    }
  }

  const averageLength = tokenized.reduce((total, tokens) => total + tokens.length, 0) / tokenized.length || 1;
  const k1 = 1.2;
  const b = 0.75;

  const ranked = chunks.map((chunk, index) => {
    const tokens = tokenized[index];
    const frequencies = new Map();
    for (const token of tokens) frequencies.set(token, (frequencies.get(token) || 0) + 1);

    let score = 0;
    for (const term of terms) {
      const frequency = frequencies.get(term) || 0;
      if (!frequency) continue;
      const df = documentFrequency.get(term) || 0;
      const inverseDocumentFrequency = Math.log(1 + (chunks.length - df + 0.5) / (df + 0.5));
      const denominator = frequency + k1 * (1 - b + b * tokens.length / averageLength);
      score += inverseDocumentFrequency * (frequency * (k1 + 1)) / denominator;
    }
    return { ...chunk, score };
  });

  return ranked
    .filter((chunk) => chunk.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
};

module.exports = { indexPdfMaterial, removeMaterialChunks, retrieveRelevantChunks };
