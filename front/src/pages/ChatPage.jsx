import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { SERVER_URL } from '../service/api';
import { useAuth } from '../service/authContext';

function ChatPage() {
  const { user: session, logout } = useAuth();
  const { token } = session;
  const [connected, setConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState([]);

  useEffect(() => {
    const socket = io(SERVER_URL, { auth: { token } });
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('onlineUsers', setOnlineUsers);
    socket.on('connect_error', (err) => {
      // Expired or invalid token: back to the login page.
      if (err.message === 'Unauthorized') logout();
    });
    return () => socket.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <div className="container py-4">
      <div className="d-flex justify-content-between align-items-center mb-4">
        <h1 className="h3 mb-0">Vocalink</h1>
        <div>
          <span className="me-3">{session.user.username}</span>
          <button className="btn btn-outline-secondary btn-sm" onClick={logout}>Log out</button>
        </div>
      </div>
      <p>{connected ? 'Connected' : 'Connecting…'}</p>
      <h2 className="h5">Online ({onlineUsers.length})</h2>
      <ul className="list-group">
        {onlineUsers.map((u) => (
          <li key={u.id} className="list-group-item">{u.username}</li>
        ))}
      </ul>
    </div>
  );
}

export default ChatPage;
