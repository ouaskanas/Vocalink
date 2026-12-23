const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true, trim: true },
    email:    { type: String, required: true, unique: true, trim: true, lowercase: true },
    // bcrypt hash of a key derived from the password in the browser: the password itself never gets here.
    authHash: { type: String, required: true },
    publicKey: { type: String, required: true },
    // Encrypted in the browser with another key derived from the password, unknown to the server.
    encryptedPrivateKey: { type: String, required: true }
});

userSchema.statics.hashAuthKey = (authKey) => bcrypt.hash(authKey, 10);

userSchema.methods.checkAuthKey = function (authKey) {
    return bcrypt.compare(authKey, this.authHash);
};

module.exports = mongoose.model('User', userSchema);
