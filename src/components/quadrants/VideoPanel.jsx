/**
 * VideoPanel.jsx — YouTube Lesson Video Player
 *
 * Displays a playlist of lesson videos using react-player.
 * Clicking a lesson in the list starts playing it and updates
 * the currentLesson in AppContext (so the rating meter shows the right lesson).
 *
 * Features:
 *  - YouTube thumbnail previews in the lesson list
 *  - Live playback timer (elapsed / total)
 *  - "Now playing" indicator with animated dot
 *  - Autoplay when switching lessons
 */
import React, { useState } from 'react';
import ReactPlayer from 'react-player/youtube';
import { useApp } from '../../context/AppContext';
import './VideoPanel.css';

/** Lesson playlist — each entry maps to a YouTube video */
const LESSONS = [
  { id: 1, unit: 'Unit 1', title: 'What is HurshBin?',          duration: '5:32',  videoId: 'LXb3EKWsInQ' },
  { id: 2, unit: 'Unit 1', title: 'Basic Shapes – Introduction', duration: '12:10', videoId: 'dQw4w9WgXcQ' },
  { id: 3, unit: 'Unit 2', title: 'Circles & Curves',            duration: '8:45',  videoId: 'ScMzIvxBSi4' },
  { id: 4, unit: 'Unit 2', title: 'Angles & Lines',              duration: '10:20', videoId: '3JZ_D3ELwOQ' },
  { id: 5, unit: 'Unit 3', title: 'Advanced Shapes',             duration: '14:00', videoId: 'uelHwf8o7_U' },
  { id: 6, unit: 'Unit 3', title: 'Real World Applications',     duration: '9:50',  videoId: 'kJQP7kiw5Fk' },
];

/**
 * VideoPanel — YouTube video player with lesson playlist.
 *
 * Reads setCurrentLesson from AppContext to keep the dashboard's
 * active lesson label in sync when the user switches videos.
 */
export default function VideoPanel() {
  const { setCurrentLesson } = useApp();
  const [active, setActive]       = useState(LESSONS[0]); // Currently selected lesson
  const [isPlaying, setIsPlaying] = useState(false);      // Player play/pause state
  const [played, setPlayed]       = useState(0);           // Fraction played (0.0 – 1.0)
  const [duration, setDuration]   = useState(0);           // Total duration in seconds

  /**
   * handleSelect — Switches to a different lesson video.
   *
   * Updates the active lesson, notifies AppContext so the lesson
   * label updates in the footer, and auto-starts playback.
   *
   * @param {{ id, unit, title, duration, videoId }} lesson - The lesson to play
   */
  const handleSelect = (lesson) => {
    setActive(lesson);
    setCurrentLesson(`${lesson.unit}: ${lesson.title}`);
    setIsPlaying(true);
    setPlayed(0);
  };

  /**
   * formatTime — Converts raw seconds into a "M:SS" display string.
   *
   * @param {number} secs - Time in seconds
   * @returns {string} - Formatted time e.g. "3:07"
   */
  const formatTime = (secs) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const url = `https://www.youtube.com/watch?v=${active.videoId}`;

  return (
    <div className="vp-panel">
      {/* ── YouTube player ── */}
      <div className="vp-player-wrap">
        <ReactPlayer
          url={url}
          playing={isPlaying}
          controls
          width="100%"
          height="100%"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onProgress={({ played }) => setPlayed(played)}   // fraction 0–1
          onDuration={(d) => setDuration(d)}               // total seconds
          config={{
            youtube: {
              playerVars: { rel: 0, modestbranding: 1, showinfo: 0 },
            },
          }}
        />
      </div>

      {/* ── Now Playing bar ── */}
      <div className="vp-now-playing">
        <div className="vp-now-title">▶ {active.title}</div>
        <div className="vp-now-meta">
          {active.unit} · {formatTime(played * duration)} / {formatTime(duration)}
        </div>
      </div>

      {/* ── Lesson list with thumbnails ── */}
      <div className="vp-list">
        {LESSONS.map((lesson) => (
          <button
            key={lesson.id}
            className={`vp-lesson ${active.id === lesson.id ? 'vp-lesson--active' : ''}`}
            onClick={() => handleSelect(lesson)}
          >
            {/* YouTube thumbnail */}
            <div className="vp-thumb">
              <img
                src={`https://img.youtube.com/vi/${lesson.videoId}/mqdefault.jpg`}
                alt={lesson.title}
                className="vp-thumb-img"
              />
              {/* Animated dot shown on the currently playing lesson */}
              {active.id === lesson.id && isPlaying && <div className="vp-playing-dot" />}
            </div>
            <div className="vp-lesson-info">
              <span className="vp-lesson-unit">{lesson.unit}</span>
              <span className="vp-lesson-title">{lesson.title}</span>
              <span className="vp-lesson-dur">⏱ {lesson.duration}</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
