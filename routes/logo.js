const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// ==================== CONFIGURATION ====================
// Determine the upload directory
const uploadDir = path.join(__dirname, '../public/uploads/logo');

// Ensure the directory exists
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
    console.log('✅ Created logo upload directory:', uploadDir);
}

// Configure multer
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        // Keep the original extension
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
            cb(new Error('Only image files are allowed (JPG, PNG, WebP, GIF, SVG)'), false);
        }
    }
});

// ==================== UPLOAD LOGO ====================
router.post('/upload-logo', upload.single('logo'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ 
                success: false, 
                error: 'No file uploaded. Please select an image file.' 
            });
        }

        // Build the public URL
        const logoUrl = `/uploads/logo/${req.file.filename}`;
        
        // Save logo info to a JSON file for persistence
        const configPath = path.join(__dirname, '../logo-config.json');
        const config = {
            logoUrl: logoUrl,
            filename: req.file.filename,
            updatedAt: new Date().toISOString(),
            size: req.file.size,
            mimetype: req.file.mimetype
        };
        fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

        console.log('✅ Logo uploaded successfully:', logoUrl);

        res.json({ 
            success: true, 
            message: 'Logo uploaded successfully!',
            logoUrl: logoUrl,
            config: config
        });

    } catch (error) {
        console.error('Logo upload error:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Failed to upload logo: ' + error.message 
        });
    }
});

// ==================== GET LOGO ====================
router.get('/get-logo', async (req, res) => {
    try {
        const configPath = path.join(__dirname, '../logo-config.json');
        
        if (fs.existsSync(configPath)) {
            const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
            
            // Check if the actual file exists
            const filePath = path.join(__dirname, '..', config.logoUrl);
            if (fs.existsSync(filePath)) {
                console.log('✅ Logo found:', config.logoUrl);
                return res.json({ 
                    success: true, 
                    logoUrl: config.logoUrl,
                    updatedAt: config.updatedAt
                });
            } else {
                console.log('⚠️ Logo file missing, but config exists');
            }
        }
        
        // No logo found
        res.json({ 
            success: true, 
            logoUrl: null,
            message: 'No custom logo uploaded'
        });

    } catch (error) {
        console.error('Get logo error:', error);
        res.json({ success: false, logoUrl: null });
    }
});

// ==================== DELETE LOGO ====================
router.delete('/delete-logo', async (req, res) => {
    try {
        const configPath = path.join(__dirname, '../logo-config.json');
        let deleted = false;
        
        if (fs.existsSync(configPath)) {
            const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
            
            // Delete the actual file
            const filePath = path.join(__dirname, '..', config.logoUrl);
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
                deleted = true;
                console.log('🗑️ Logo file deleted');
            }
            
            // Delete config
            fs.unlinkSync(configPath);
            console.log('🗑️ Logo config deleted');
        }

        res.json({ 
            success: true, 
            message: 'Logo deleted successfully',
            deleted: deleted
        });

    } catch (error) {
        console.error('Delete logo error:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Failed to delete logo: ' + error.message 
        });
    }
});

// ==================== SERVE LOGO STATICALLY ====================
// This is important - serve the uploads folder as static files
// Add this to your server.js:
// app.use('/uploads', express.static(path.join(__dirname, 'public/uploads')));

module.exports = router;