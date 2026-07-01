const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { protect } = require('../middleware/auth');

// Configure multer for logo upload
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const dir = path.join(__dirname, '../public/uploads/logo');
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        cb(null, dir);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname);
        cb(null, 'logo' + ext);
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
    fileFilter: (req, file, cb) => {
        const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];
        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Only image files are allowed'), false);
        }
    }
});

// ==================== UPLOAD LOGO ====================
router.post('/upload-logo', protect, upload.single('logo'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        // Check if user is admin (optional - you can remove this check)
        // const user = await User.findById(req.user._id);
        // if (!user.isAdmin) {
        //     return res.status(403).json({ error: 'Admin access required' });
        // }

        const logoUrl = `/uploads/logo/${req.file.filename}`;
        
        // Save logo path to database or file
        const logoPath = path.join(__dirname, '../public/logo-config.json');
        const config = { logoUrl, updatedAt: new Date().toISOString() };
        fs.writeFileSync(logoPath, JSON.stringify(config, null, 2));

        res.json({ 
            success: true, 
            message: 'Logo uploaded successfully',
            logoUrl: logoUrl
        });

    } catch (error) {
        console.error('Logo upload error:', error);
        res.status(500).json({ error: 'Failed to upload logo' });
    }
});

// ==================== GET LOGO ====================
router.get('/get-logo', async (req, res) => {
    try {
        const logoPath = path.join(__dirname, '../public/logo-config.json');
        
        if (fs.existsSync(logoPath)) {
            const config = JSON.parse(fs.readFileSync(logoPath, 'utf8'));
            // Check if file still exists
            const filePath = path.join(__dirname, '../public', config.logoUrl);
            if (fs.existsSync(filePath)) {
                return res.json({ 
                    success: true, 
                    logoUrl: config.logoUrl,
                    updatedAt: config.updatedAt
                });
            }
        }
        
        // Default logo (text-based fallback)
        res.json({ 
            success: true, 
            logoUrl: null,
            fallback: true,
            message: 'No custom logo uploaded'
        });

    } catch (error) {
        console.error('Get logo error:', error);
        res.json({ success: false, logoUrl: null });
    }
});

// ==================== DELETE LOGO ====================
router.delete('/delete-logo', protect, async (req, res) => {
    try {
        const logoPath = path.join(__dirname, '../public/logo-config.json');
        
        if (fs.existsSync(logoPath)) {
            const config = JSON.parse(fs.readFileSync(logoPath, 'utf8'));
            // Delete the actual file
            const filePath = path.join(__dirname, '../public', config.logoUrl);
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
            // Delete config
            fs.unlinkSync(logoPath);
        }

        res.json({ 
            success: true, 
            message: 'Logo deleted successfully'
        });

    } catch (error) {
        console.error('Delete logo error:', error);
        res.status(500).json({ error: 'Failed to delete logo' });
    }
});

module.exports = router;