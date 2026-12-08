const mongoose = require('mongoose');

const noteChunkSchema = new mongoose.Schema({
  classId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Class',
    required: true,
    index: true,
  },
  materialId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
  },
  filename: {
    type: String,
    required: true,
  },
  pageNumber: {
    type: Number,
    required: true,
  },
  chunkIndex: {
    type: Number,
    required: true,
  },
  text: {
    type: String,
    required: true,
  },
}, { timestamps: true });

noteChunkSchema.index({ classId: 1, materialId: 1, chunkIndex: 1 }, { unique: true });

module.exports = mongoose.model('NoteChunk', noteChunkSchema);
