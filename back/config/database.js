const mongoose = require('mongoose');

exports.connectDatabase = async (uri) => {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    console.log('MongoDB connected');
};
