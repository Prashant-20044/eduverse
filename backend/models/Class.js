const mongoose = require('mongoose');

const classSchema = new mongoose.Schema({
  topic: {
    type: String,
    required: true
  },
  description: {
    type: String,
    default: ''
  },
  teacherId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  scheduledAt: {
    type: Date,
    required: true
  },
  status: {
    type: String,
    enum: ['scheduled', 'live', 'ended'],
    default: 'scheduled'
  },
  materials: [{
    url: { type: String }, // Cloudinary URL
    publicId: { type: String },
    filename: { type: String },
    fileType: { type: String }, // e.g., 'image', 'video', 'pdf', 'whiteboard-snapshot', 'whiteboard-notes-pdf'
    textIndexStatus: { type: String, enum: ['pending', 'ready', 'empty'], default: 'pending' },
    textIndexedAt: { type: Date },
    textChunkCount: { type: Number, default: 0 }
  }],
  recordingUrl: {
    type: String, // Path or URL to the finished stream recording
    default: null
  }
}, { timestamps: true });

module.exports = mongoose.model('Class', classSchema);
