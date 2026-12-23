import { useEffect, useRef, useState } from 'react';
import { ConferenceController } from './conferenceController';

export function useConference({ socket, session, conversations, onNotice }) {
  const [conference, setConference] = useState(null);
  const [invitations, setInvitations] = useState([]);
  const [controller, setController] = useState(null);

  const conversationsRef = useRef(conversations);
  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    if (!socket) return;
    const created = new ConferenceController({
      socket,
      me: session.user,
      identity: session.identity,
      getConversation: (id) => conversationsRef.current.find((c) => c.id === id),
      onChange: setConference,
      onInvitations: setInvitations,
      onNotice,
    });
    setController(created);
    return () => created.destroy();
  }, [socket, session, onNotice]);

  return { conference, invitations, conferenceController: controller };
}
