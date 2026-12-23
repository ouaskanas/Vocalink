const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
    sender:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Encrypted by the sender's browser, unreadable here.
    content:      { type: String, required: true }
}, { timestamps: true });

// Ids grow with time, so they give both the order and the pagination cursor.
messageSchema.index({ conversation: 1, _id: -1 });

messageSchema.methods.toClient = function () {
    return {
        id: this._id,
        conversationId: this.conversation,
        senderId: this.sender,
        content: this.content,
        createdAt: this.createdAt
    };
};

module.exports = mongoose.model('Message', messageSchema);
