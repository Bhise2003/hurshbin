import React, { useEffect, useRef, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import { getSocket } from '../../services/socket';
import './ReactionBar.css';

const REACTIONS = [
  { type: 'balloon',  emoji: '🎈' },
  { type: 'heart',    emoji: '❤️' },
  { type: 'star',     emoji: '⭐' },
  { type: 'fire',     emoji: '🔥' },
  { type: 'clap',     emoji: '👏' },
  { type: 'thumbsup', emoji: '👍' },
];

const EMOJI_MAP = Object.fromEntries(REACTIONS.map(r => [r.type, r.emoji]));

export default function ReactionBar() {
  const { sessionRoomId } = useApp();
  const layerRef = useRef(null);

  const spawnEmoji = useCallback((type) => {
    const layer = layerRef.current;
    if (!layer) return;
    const el = document.createElement('div');
    el.className = 'reaction-float';
    el.innerText = EMOJI_MAP[type] || '⭐';
    el.style.left = (Math.random() * 85 + 5) + 'vw';
    layer.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }, []);

  // Listen for reactions from OTHER users (sent by server)
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onReaction = ({ type }) => spawnEmoji(type);
    socket.on('reaction', onReaction);
    return () => socket.off('reaction', onReaction);
  }, [spawnEmoji]);

  const handleClick = useCallback((type) => {
    // ✅ Show on YOUR screen immediately (guaranteed, no server needed)
    spawnEmoji(type);

    // ✅ Server broadcasts to everyone ELSE in the room
    const socket = getSocket();
    if (socket?.connected && sessionRoomId) {
      socket.emit('reaction-broadcast', { roomId: sessionRoomId, type });
    }
  }, [spawnEmoji, sessionRoomId]);

  return (
    <>
      <div className="reaction-layer" ref={layerRef} />
      <div className="reaction-bar">
        {REACTIONS.map(({ type, emoji }) => (
          <button
            key={type}
            className="reaction-btn"
            onClick={() => handleClick(type)}
            title={`Send ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>
    </>
  );
}