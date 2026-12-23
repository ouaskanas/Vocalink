require('dotenv').config();

const { connectDatabase } = require('./config/database');
const { createServer } = require('./app');

const { PORT = 3000, MONGODB_URI, JWT_SECRET, CLIENT_ORIGIN = 'http://localhost:5173' } = process.env;

async function start() {
    if (!MONGODB_URI || !JWT_SECRET) {
        throw new Error('MONGODB_URI and JWT_SECRET are required, see .env.example');
    }
    await connectDatabase(MONGODB_URI);

    const origins = CLIENT_ORIGIN.split(',').map((origin) => origin.trim());
    const { server } = createServer({ origins });
    server.listen(PORT, () => console.log(`Server is running on port ${PORT}`));
}

start().catch((error) => {
    console.error('Startup failed:', error.message);
    process.exit(1);
});
