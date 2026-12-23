import { useEffect, useRef, useState } from 'react';
import API from './api';
import { CallController } from './callController';

const fetchIceServers = async () => (await API.get('/calls/ice-servers')).data.iceServers;

export function useCall({ socket, myId, conversations, onNotice }) {
  const [call, setCall] = useState(null);
  const [controller, setController] = useState(null);

  const conversationsRef = useRef(conversations);
  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    if (!socket) return;
    const created = new CallController({
      socket,
      myId,
      getConversation: (id) => conversationsRef.current.find((c) => c.id === id),
      fetchIceServers,
      onChange: setCall,
      onNotice,
    });
    setController(created);
    return () => created.destroy();
  }, [socket, myId, onNotice]);

  return { call, controller };
}
