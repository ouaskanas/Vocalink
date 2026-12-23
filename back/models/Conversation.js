const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema({
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],
    // Sorted participant ids: guarantees a single private conversation per pair.
    key:          { type: String, required: true, unique: true },
    lastMessage:  { type: mongoose.Schema.Types.ObjectId, ref: 'Message' }
}, { timestamps: true });

conversationSchema.index({ participants: 1 });

conversationSchema.statics.keyFor = (idA, idB) => [String(idA), String(idB)].sort().join(':');

// Returns null unless the user takes part in the conversation.
conversationSchema.statics.findForUser = async function (conversationId, userId) {
    if (typeof conversationId !== 'string' || !mongoose.isValidObjectId(conversationId)) return null;
    return this.findOne({ _id: conversationId, participants: userId });
};

module.exports = mongoose.model('Conversation', conversationSchema);
