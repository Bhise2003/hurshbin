/**
 * LibraryPanel.jsx — Lesson Library, PDF Viewer & Notes
 *
 * ✅ NEW: PDF Sync feature
 *  - Teacher uploads PDF → converted to base64 → broadcast to ALL students
 *  - Teacher changes page → students' page syncs automatically
 *  - Students see the PDF in read-only mode with a Download button
 *  - Late-joining students receive the current PDF immediately on join
 *  - Teacher closes PDF → clears from all student screens too
 */
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/esm/Page/AnnotationLayer.css';
import 'react-pdf/dist/esm/Page/TextLayer.css';
import { useApp } from '../../context/AppContext';
import { getSocket } from '../../services/socket';
import './LibraryPanel.css';

pdfjs.GlobalWorkerOptions.workerSrc =
  `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.js`;

const LESSONS = [
  { id: 1, unit: 'Unit 1', title: 'Basic Shapes',        topics: 'Circles, Squares, Triangles' },
  { id: 2, unit: 'Unit 2', title: 'Angles & Lines',      topics: 'Acute, Obtuse, Right angles' },
  { id: 3, unit: 'Unit 3', title: 'Symmetry',            topics: 'Mirror, Rotational symmetry' },
  { id: 4, unit: 'Unit 4', title: 'Area & Perimeter',    topics: 'Formulas, Real-world problems' },
  { id: 5, unit: 'Unit 5', title: '3D Shapes',           topics: 'Cubes, Cylinders, Cones' },
  { id: 6, unit: 'Unit 6', title: 'Coordinate Geometry', topics: 'X-Y plane, Plotting points' },
];

export default function LibraryPanel() {
  const { setCurrentLesson, userProfile, sessionRoomId } = useApp();
  const role      = userProfile?.role || localStorage.getItem('hurshbin-role') || 'student';
  const isTeacher = role === 'teacher';

  const [tab, setTab]                   = useState('lessons');
  const [activeLesson, setActiveLesson] = useState(LESSONS[0]);
  const [pdfFile, setPdfFile]           = useState(null);   // object URL for react-pdf
  const [pdfBase64, setPdfBase64]       = useState(null);   // base64 string for download
  const [pdfFileName, setPdfFileName]   = useState('document.pdf');
  const [numPages, setNumPages]         = useState(null);
  const [pageNumber, setPageNumber]     = useState(1);
  const [pdfScale, setPdfScale]         = useState(1.0);
  const [pdfLoading, setPdfLoading]     = useState(false);  // uploading indicator
  const [notes, setNotes]               = useState(
    () => localStorage.getItem('hurshbin-note-1') || ''
  );
  const [noteSaved, setNoteSaved] = useState(false);
  const fileInputRef = useRef();

  // ── Socket: receive PDF events (students + teacher late-join) ──
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    // Receive full PDF data — switch to PDF tab automatically
    const onPdfShared = ({ pdfBase64: b64, fileName }) => {
      const blob = base64ToBlob(b64, 'application/pdf');
      const url  = URL.createObjectURL(blob);
      setPdfFile(url);
      setPdfBase64(b64);
      setPdfFileName(fileName || 'document.pdf');
      setPageNumber(1);
      setNumPages(null);
      setTab('pdf');
    };

    // Sync page change from teacher
    const onPdfPage = ({ page }) => {
      if (!isTeacher) setPageNumber(page);
    };

    // Teacher closed the PDF
    const onPdfClosed = () => {
      setPdfFile(null);
      setPdfBase64(null);
      setNumPages(null);
      setPageNumber(1);
    };

    // ✅ FIX: Sync tab switch from teacher to all students
    const onTabSwitch = ({ tab: newTab }) => {
      if (!isTeacher) setTab(newTab);
    };

    // ✅ NEW: Sync notes from teacher to students in real time
    const onNotesSync = ({ notes: remoteNotes, lessonId }) => {
      if (!isTeacher) {
        setActiveLesson(prev => {
          // If the teacher is on a different lesson, switch to it
          const lesson = LESSONS.find(l => l.id === lessonId);
          if (lesson && lesson.id !== prev.id) {
            return lesson;
          }
          return prev;
        });
        setNotes(remoteNotes);
      }
    };

    socket.on('pdf-shared',   onPdfShared);
    socket.on('pdf-page',     onPdfPage);
    socket.on('pdf-closed',   onPdfClosed);
    socket.on('library-tab',  onTabSwitch);
    socket.on('notes-sync',   onNotesSync);

    return () => {
      socket.off('pdf-shared',  onPdfShared);
      socket.off('pdf-page',    onPdfPage);
      socket.off('pdf-closed',  onPdfClosed);
      socket.off('library-tab', onTabSwitch);
      socket.off('notes-sync',  onNotesSync);
    };
  }, [isTeacher]);

  // ── Helpers ──────────────────────────────────────────────
  const base64ToBlob = (b64, mime) => {
    const bytes = atob(b64);
    const arr   = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
    return new Blob([arr], { type: mime });
  };

  const fileToBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload  = () => resolve(reader.result.split(',')[1]); // strip data: prefix
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  // ── Teacher: upload PDF ───────────────────────────────────
  const handlePdfUpload = async (e) => {
    const file = e.target.files[0];
    if (!file || file.type !== 'application/pdf') return;

    setPdfLoading(true);
    try {
      const b64  = await fileToBase64(file);
      const blob = base64ToBlob(b64, 'application/pdf');
      const url  = URL.createObjectURL(blob);

      setPdfFile(url);
      setPdfBase64(b64);
      setPdfFileName(file.name);
      setPageNumber(1);
      setNumPages(null);

      // Broadcast to all students via socket
      const socket = getSocket();
      if (socket?.connected) {
        socket.emit('pdf-share', {
          roomId:    sessionRoomId,
          pdfBase64: b64,
          fileName:  file.name,
        });
      }
    } catch (err) {
      console.error('PDF upload failed:', err);
    } finally {
      setPdfLoading(false);
    }
  };

  // ── Teacher: page navigation (syncs students) ─────────────
  const goToPage = useCallback((newPage) => {
    setPageNumber(newPage);
    if (isTeacher) {
      const socket = getSocket();
      if (socket?.connected) {
        socket.emit('pdf-page', { roomId: sessionRoomId, page: newPage });
      }
    }
  }, [isTeacher, sessionRoomId]);

  // ── Teacher: close PDF (clears students too) ──────────────
  const handleClosePdf = () => {
    setPdfFile(null);
    setPdfBase64(null);
    setNumPages(null);
    setPageNumber(1);
    if (isTeacher) {
      const socket = getSocket();
      if (socket?.connected) {
        socket.emit('pdf-close', { roomId: sessionRoomId });
      }
    }
  };

  // ── Student: download PDF ─────────────────────────────────
  const handleDownload = () => {
    if (!pdfBase64) return;
    const blob = base64ToBlob(pdfBase64, 'application/pdf');
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = pdfFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ── Lesson & Notes handlers ───────────────────────────────
  const handleLessonClick = (lesson) => {
    setActiveLesson(lesson);
    setCurrentLesson(`${lesson.unit}: ${lesson.title}`);
    setNotes(localStorage.getItem(`hurshbin-note-${lesson.id}`) || '');
    setNoteSaved(false);
  };

  const handleSaveNote = () => {
    localStorage.setItem(`hurshbin-note-${activeLesson.id}`, notes);
    setNoteSaved(true);
    setTimeout(() => setNoteSaved(false), 2000);
  };

  const onDocumentLoad = ({ numPages }) => setNumPages(numPages);

  return (
    <div className="lib-panel">
      {/* ── Tab navigation ── */}
      <div className="lib-tabs">
        {['lessons', 'pdf', 'notes'].map((t) => (
          <button
            key={t}
            className={`lib-tab ${tab === t ? 'lib-tab--active' : ''}`}
            onClick={() => {
              setTab(t);
              // ✅ FIX: Broadcast tab switch to all students
              if (isTeacher) {
                const socket = getSocket();
                if (socket?.connected) {
                  socket.emit('library-tab', { roomId: sessionRoomId, tab: t });
                }
              }
            }}
          >
            {t === 'lessons' ? '📚 Lessons' : t === 'pdf' ? '📄 PDF Viewer' : '📝 Notes'}
          </button>
        ))}
      </div>

      {/* ── LESSONS TAB ── */}
      {tab === 'lessons' && (
        <div className="lib-lessons-wrap">
          <div className="lib-topic-label">
            Topic: <strong>{activeLesson.unit}: {activeLesson.title}</strong>
          </div>
          <div className="lib-lessons-list">
            {LESSONS.map((lesson) => (
              <button
                key={lesson.id}
                className={`lib-lesson-item ${activeLesson.id === lesson.id ? 'lib-lesson-item--active' : ''}`}
                onClick={() => handleLessonClick(lesson)}
              >
                <div className="lib-lesson-header">
                  <span className="lib-lesson-unit">{lesson.unit}</span>
                  <span className="lib-lesson-title">{lesson.title}</span>
                </div>
                <div className="lib-lesson-topics">{lesson.topics}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── PDF TAB ── */}
      {tab === 'pdf' && (
        <div className="lib-pdf-wrap">
          <div className="lib-pdf-toolbar">

            {/* Teacher: upload button | Student: download button */}
            {isTeacher ? (
              <>
                <button
                  className="lib-pdf-btn"
                  onClick={() => fileInputRef.current.click()}
                  disabled={pdfLoading}
                >
                  {pdfLoading ? '⏳ Sharing...' : '📂 Upload PDF'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf"
                  style={{ display: 'none' }}
                  onChange={handlePdfUpload}
                />
              </>
            ) : (
              pdfFile && (
                <button className="lib-pdf-btn lib-pdf-btn--download" onClick={handleDownload}>
                  ⬇️ Download PDF
                </button>
              )
            )}

            {pdfFile && (
              <>
                <button className="lib-pdf-btn" disabled={pageNumber <= 1}
                  onClick={() => goToPage(pageNumber - 1)}>◀</button>
                <span className="lib-pdf-pages">Page {pageNumber} / {numPages || '?'}</span>
                <button className="lib-pdf-btn" disabled={pageNumber >= numPages}
                  onClick={() => goToPage(pageNumber + 1)}>▶</button>
                <button className="lib-pdf-btn"
                  onClick={() => setPdfScale((s) => Math.min(s + 0.2, 2.5))}>🔍+</button>
                <button className="lib-pdf-btn"
                  onClick={() => setPdfScale((s) => Math.max(s - 0.2, 0.5))}>🔍−</button>
                {/* Only teacher can close */}
                {isTeacher && (
                  <button className="lib-pdf-btn" onClick={handleClosePdf}>✕</button>
                )}
              </>
            )}
          </div>

          {/* PDF status banner for students */}
          {!isTeacher && pdfFile && (
            <div className="lib-pdf-student-banner">
              📄 <strong>{pdfFileName}</strong> — shared by teacher
            </div>
          )}

          <div className="lib-pdf-viewer">
            {!pdfFile ? (
              <div className="lib-pdf-empty">
                <div className="lib-pdf-empty-icon">📄</div>
                {isTeacher ? (
                  <>
                    <p>Upload a PDF to share it with all students</p>
                    <button className="lib-pdf-upload-btn" onClick={() => fileInputRef.current.click()}>
                      Choose PDF File
                    </button>
                  </>
                ) : (
                  <p>Waiting for teacher to share a PDF...</p>
                )}
              </div>
            ) : (
              <Document
                file={pdfFile}
                onLoadSuccess={onDocumentLoad}
                onLoadError={(err) => console.error('PDF load error:', err)}
                loading={<div className="lib-pdf-loading">Loading PDF...</div>}
              >
                <Page
                  pageNumber={pageNumber}
                  scale={pdfScale}
                  renderAnnotationLayer
                  renderTextLayer
                  loading={<div className="lib-pdf-loading">Loading page...</div>}
                />
              </Document>
            )}
          </div>
        </div>
      )}

      {/* ── NOTES TAB ── */}
      {tab === 'notes' && (
        <div className="lib-notes-wrap">
          <div className="lib-notes-header">
            <span>Notes for: <strong>{activeLesson.unit} — {activeLesson.title}</strong></span>
          </div>
          <textarea
            className="lib-notes-area"
            value={notes}
            onChange={(e) => {
              const newNotes = e.target.value;
              setNotes(newNotes);
              // ✅ NEW: Broadcast notes to all students as teacher types
              if (isTeacher) {
                const socket = getSocket();
                if (socket?.connected) {
                  socket.emit('notes-sync', {
                    roomId:   sessionRoomId,
                    notes:    newNotes,
                    lessonId: activeLesson.id,
                  });
                }
              }
            }}
            placeholder={`Write your notes for ${activeLesson.title} here...`}
          />
          <div className="lib-notes-footer">
            <span className="lib-notes-count">{notes.length} characters</span>
            <button className="lib-notes-save-btn" onClick={handleSaveNote}>
              {noteSaved ? '✓ Saved!' : 'Save Notes'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}