// required modules
const express = require('express'); 
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const Message = require('./models/Message');

// required routes 
const authRoutes = require('./routes/auth');
const messageRoutes = require('./routes/messages');

dotenv.config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*', methods: ['GET', 'POST']}});
app.use(cors());
app.use(express.json());
const port = process.env.PORT ;

mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log("MongoDB connected"))
    .catch(err => console.error("MongoDB connection error:", err));

const connectedUsers = new Map();

io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    socket.on('userConnected', (userId) => {
        connectedUsers.set(userId, socket.id);
        console.log(`User ${userId} connected with socket ID: ${socket.id}`);
        io.emit('userConnected', Array.from(connectedUsers.values()));
    });

    socket.on('joinRoom', (room) => {
        socket.join(room);
        console.log(`User ${socket.id} joined room: ${room}`);
    });

    socket.on('chatMessage', async ({ roomId, content, senderId }) => {
    const msg = await Message.create({ sender: senderId, content, room: roomId });
    io.to(roomId).emit('newMessage', {
      _id: msg._id,
      content: msg.content,
      sender: msg.sender,
      createdAt: msg.createdAt
    });
});
    socket.on('disconnect', () => {
    connectedUsers.delete(socket.id);
    io.emit('userDisconnected', Array.from(connectedUsers.values()));
    console.log('User disconnected:', socket.id);
    });
});

app.use('/api/auth', authRoutes);
app.use('/api/messages', messageRoutes);

app.listen(port, () => {
    console.log("Server is running on port "+port);
})