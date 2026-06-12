const mongoose = require('mongoose');

const chatSchema = new mongoose.Schema({
    // User reference (null for guest users)
    user: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        default: null 
    },
    
    // User information
    userName: { 
        type: String, 
        required: true 
    },
    userEmail: { 
        type: String, 
        default: '' 
    },
    
    // Message content
    title: { 
        type: String, 
        default: '' 
    },
    message: { 
        type: String, 
        required: true 
    },
    
    // Reply information
    reply: { 
        type: String, 
        default: '' 
    },
    repliedBy: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Admin' 
    },
    repliedByName: { 
        type: String, 
        default: '' 
    },
    
    // Status tracking
    status: { 
        type: String, 
        enum: ['pending', 'replied', 'closed'], 
        default: 'pending' 
    },
    
    // Category options
    category: { 
        type: String, 
        enum: [
            'general', 
            'complaint', 
            'question', 
            'suggestion', 
            'bug', 
            'technical', 
            'payment', 
            'account', 
            'exam',
            'feature',
            'feedback',
            'ceo_message', 
            'ceo_reply'
        ], 
        default: 'general' 
    },
    
    // Message type (for internal routing)
    type: { 
        type: String, 
        enum: ['general', 'ceo_message', 'ceo_reply', 'guest'], 
        default: 'general' 
    },
    
    // Guest user fields (for unauthenticated users)
    isGuest: { 
        type: Boolean, 
        default: false 
    },
    guestId: { 
        type: String, 
        default: null,
        index: true
    },
    
    // Timestamps
    createdAt: { 
        type: Date, 
        default: Date.now 
    },
    repliedAt: { 
        type: Date 
    },
    updatedAt: { 
        type: Date, 
        default: Date.now 
    }
}, {
    timestamps: true
});

// ==================== INDEXES FOR OPTIMAL QUERY PERFORMANCE ====================
chatSchema.index({ user: 1, status: 1 });
chatSchema.index({ category: 1 });
chatSchema.index({ createdAt: -1 });
chatSchema.index({ guestId: 1 });
chatSchema.index({ isGuest: 1 });
chatSchema.index({ status: 1, createdAt: -1 });
chatSchema.index({ repliedBy: 1 });
chatSchema.index({ userEmail: 1 });

// ==================== VIRTUAL PROPERTIES ====================
chatSchema.virtual('isReplied').get(function() {
    return this.status === 'replied' && this.reply && this.reply.length > 0;
});

chatSchema.virtual('isFromGuest').get(function() {
    return this.isGuest === true || this.user === null;
});

chatSchema.virtual('responseTime').get(function() {
    if (this.repliedAt && this.createdAt) {
        const responseTimeMs = this.repliedAt - this.createdAt;
        const responseTimeHours = Math.floor(responseTimeMs / (1000 * 60 * 60));
        const responseTimeMinutes = Math.floor((responseTimeMs % (1000 * 60 * 60)) / (1000 * 60));
        
        if (responseTimeHours > 0) {
            return `${responseTimeHours} hour${responseTimeHours > 1 ? 's' : ''} ${responseTimeMinutes} minute${responseTimeMinutes !== 1 ? 's' : ''}`;
        }
        return `${responseTimeMinutes} minute${responseTimeMinutes !== 1 ? 's' : ''}`;
    }
    return null;
});

// ==================== STATIC METHODS ====================
chatSchema.statics.getStats = async function() {
    const stats = await this.aggregate([
        {
            $group: {
                _id: '$status',
                count: { $sum: 1 }
            }
        }
    ]);
    
    const categoryStats = await this.aggregate([
        {
            $group: {
                _id: '$category',
                count: { $sum: 1 }
            }
        }
    ]);
    
    const result = {
        pending: 0,
        replied: 0,
        closed: 0,
        total: 0,
        guest: 0,
        registered: 0,
        categories: {}
    };
    
    stats.forEach(stat => {
        result[stat._id] = stat.count;
        result.total += stat.count;
    });
    
    result.guest = await this.countDocuments({ isGuest: true });
    result.registered = result.total - result.guest;
    
    categoryStats.forEach(stat => {
        result.categories[stat._id] = stat.count;
    });
    
    return result;
};

chatSchema.statics.getUserMessages = function(userId) {
    return this.find({ user: userId }).sort({ createdAt: -1 });
};

chatSchema.statics.getGuestMessages = function(guestId) {
    return this.find({ guestId: guestId }).sort({ createdAt: 1 });
};

chatSchema.statics.getPendingMessages = function() {
    return this.find({ status: 'pending' }).sort({ createdAt: 1 });
};

// ==================== INSTANCE METHODS ====================
chatSchema.methods.markAsReplied = async function(adminId, adminName, replyText) {
    this.reply = replyText;
    this.repliedBy = adminId;
    this.repliedByName = adminName;
    this.status = 'replied';
    this.repliedAt = new Date();
    this.updatedAt = new Date();
    return await this.save();
};

chatSchema.methods.markAsClosed = async function() {
    this.status = 'closed';
    this.updatedAt = new Date();
    return await this.save();
};

chatSchema.methods.updateCategory = async function(newCategory) {
    this.category = newCategory;
    this.updatedAt = new Date();
    return await this.save();
};

// ==================== PRE-SAVE MIDDLEWARE ====================
chatSchema.pre('save', function(next) {
    this.updatedAt = new Date();
    
    // Auto-set type based on category
    if (this.category === 'ceo_message' || this.category === 'ceo_reply') {
        this.type = this.category;
    } else if (this.isGuest || !this.user) {
        this.type = 'guest';
    } else {
        this.type = 'general';
    }
    
    next();
});

// ==================== TO JSON TRANSFORM ====================
chatSchema.set('toJSON', {
    virtuals: true,
    transform: function(doc, ret) {
        delete ret.__v;
        return ret;
    }
});

module.exports = mongoose.model('Chat', chatSchema);
