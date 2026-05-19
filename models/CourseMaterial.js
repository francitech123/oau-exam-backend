const mongoose = require('mongoose');

const courseMaterialSchema = new mongoose.Schema({
    courseCode: { type: String, required: true, uppercase: true, index: true },
    title: { type: String, required: true },
    type: { 
        type: String, 
        required: true,
        enum: ['slides', 'pastquestion', 'textbook', 'media']
    },
    faculty: { type: String, required: true },
    level: { type: String, default: '100' },
    semester: { type: String, enum: ['first', 'second'], default: 'first' },
    fileData: { type: String, default: '' },
    fileName: { type: String, default: 'file' },
    youtubeLink: { type: String, default: '' },
    fileSize: { type: Number, default: 0 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    downloads: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now }
});

courseMaterialSchema.index({ faculty: 1, level: 1, type: 1 });
courseMaterialSchema.index({ courseCode: 1 });

module.exports = mongoose.model('CourseMaterial', courseMaterialSchema);
