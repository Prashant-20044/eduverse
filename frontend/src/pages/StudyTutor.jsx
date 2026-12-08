import { useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import { AuthContext } from '../context/AuthContext';
import './StudyTutor.css';

const supportedNoteTypes = ['pdf', 'whiteboard-notes-pdf', 'image', 'whiteboard-snapshot'];

const StudyTutor = () => {
  const { classId } = useParams();
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const [classItem, setClassItem] = useState(null);
  const [selectedNoteIds, setSelectedNoteIds] = useState([]);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [pageError, setPageError] = useState('');
  const [sendError, setSendError] = useState('');
  const [privacyAcknowledged, setPrivacyAcknowledged] = useState(false);

  useEffect(() => {
    if (!user) {
      navigate('/', { replace: true });
      return undefined;
    }
    if (user.role !== 'student') {
      navigate('/teacher', { replace: true });
      return undefined;
    }

    let active = true;
    axios.get(`/api/classes/${classId}`)
      .then((response) => {
        if (!active) return;
        const loadedClass = response.data.class;
        const availableNotes = (loadedClass.materials || []).filter((material) =>
          supportedNoteTypes.includes(material.fileType)
        );
        setClassItem(loadedClass);
        setSelectedNoteIds(availableNotes.slice(0, 3).map((material) => material._id));
      })
      .catch((error) => {
        if (active) {
          setPageError(error.response?.data?.message || 'Could not load this class and its notes.');
        }
      });

    return () => { active = false; };
  }, [classId, user, navigate]);

  const availableNotes = useMemo(
    () => (classItem?.materials || []).filter((material) => supportedNoteTypes.includes(material.fileType)),
    [classItem]
  );

  const toggleNote = (noteId) => {
    setSelectedNoteIds((current) => {
      if (current.includes(noteId)) return current.filter((id) => id !== noteId);
      if (current.length >= 3) return current;
      return [...current, noteId];
    });
  };

  const sendQuestion = async (event) => {
    event.preventDefault();
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || loading) return;
    if (!privacyAcknowledged) {
      setSendError('Please review and acknowledge the AI data notice before using the tutor.');
      return;
    }
    if (!selectedNoteIds.length) {
      setSendError('Choose at least one PDF or image note for context.');
      return;
    }

    const nextHistory = [...messages, { role: 'user', content: trimmedQuestion }].slice(-8);
    setMessages(nextHistory);
    setQuestion('');
    setSendError('');
    setLoading(true);

    try {
      const response = await axios.post('/api/ai/tutor', {
        classId,
        materialIds: selectedNoteIds,
        messages: nextHistory,
      });
      setMessages((current) => [...current, { role: 'assistant', content: response.data.answer }]);
    } catch (error) {
      setSendError(error.response?.data?.message || 'The tutor could not respond. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const setSuggestedQuestion = (text) => setQuestion(text);

  return (
    <div className="study-tutor-page">
      <header className="study-tutor-header">
        <button className="study-tutor-back" type="button" onClick={() => navigate('/student')}>
          ← Back to dashboard
        </button>
        <div>
          <p className="study-tutor-eyebrow">EduVerse Study Buddy</p>
          <h1>{classItem?.topic || 'Study tutor'}</h1>
          <p className="study-tutor-subtitle">Ask a question and learn from your class notes.</p>
        </div>
      </header>

      {pageError && <div className="study-tutor-error" role="alert">{pageError}</div>}

      {!pageError && !classItem && <div className="study-tutor-panel">Loading class notes…</div>}

      {classItem && (
        <main className="study-tutor-layout">
          <aside className="study-tutor-panel study-tutor-notes">
            <div>
              <p className="study-tutor-eyebrow">Your notes</p>
              <h2>Choose context</h2>
              <p className="study-tutor-muted">Select up to 3 PDFs or images from this class.</p>
            </div>

            {availableNotes.length === 0 ? (
              <div className="study-tutor-empty-notes">
                No supported PDF or image notes are uploaded for this class yet.
              </div>
            ) : (
              <div className="study-tutor-note-list">
                {availableNotes.map((note) => {
                  const selected = selectedNoteIds.includes(note._id);
                  const limitReached = !selected && selectedNoteIds.length >= 3;
                  return (
                    <label key={note._id} className={`study-tutor-note ${selected ? 'selected' : ''}`}>
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={limitReached}
                        onChange={() => toggleNote(note._id)}
                      />
                      <span className="study-tutor-note-icon">
                        {['pdf', 'whiteboard-notes-pdf'].includes(note.fileType) ? 'PDF' : 'IMG'}
                      </span>
                      <span className="study-tutor-note-name">{note.filename || 'Class note'}</span>
                    </label>
                  );
                })}
              </div>
            )}

            <div className="study-tutor-privacy">
              <strong>AI data notice</strong>
              <p>
                Your question, recent messages, retrieved excerpts, and selected image notes are sent to OpenRouter and its selected AI provider. For PDFs, EduVerse extracts text and stores note chunks in MongoDB for retrieval until the note is deleted. EduVerse does not save this chat; the AI provider's data policies apply.
              </p>
              <label className="study-tutor-consent">
                <input
                  type="checkbox"
                  checked={privacyAcknowledged}
                  onChange={(event) => setPrivacyAcknowledged(event.target.checked)}
                />
                <span>I understand how my data is used.</span>
              </label>
            </div>
          </aside>

          <section className="study-tutor-panel study-tutor-chat" aria-label="Study tutor chat">
            {messages.length === 0 ? (
              <div className="study-tutor-welcome">
                <div className="study-tutor-mark" aria-hidden="true">✦</div>
                <p className="study-tutor-eyebrow">Let’s learn this together</p>
                <h2>What are you stuck on?</h2>
                <p className="study-tutor-muted">I’ll explain the idea, use examples, and help you check your understanding.</p>
                <div className="study-tutor-suggestions">
                  <button type="button" onClick={() => setSuggestedQuestion('Can you explain the main idea in simpler words?')}>
                    Explain the main idea
                  </button>
                  <button type="button" onClick={() => setSuggestedQuestion('Can you give me a small practice example from these notes?')}>
                    Give me a practice example
                  </button>
                </div>
              </div>
            ) : (
              <div className="study-tutor-transcript" aria-live="polite">
                {messages.map((message, index) => (
                  <article key={`${message.role}-${index}`} className={`study-tutor-message ${message.role}`}>
                    <span>{message.role === 'user' ? 'You' : 'Study Buddy'}</span>
                    <p>{message.content}</p>
                  </article>
                ))}
                {loading && <div className="study-tutor-thinking">Study Buddy is thinking…</div>}
              </div>
            )}

            {sendError && <div className="study-tutor-error" role="alert">{sendError}</div>}

            <form className="study-tutor-compose" onSubmit={sendQuestion}>
              <label className="sr-only" htmlFor="study-tutor-question">Your question</label>
              <textarea
                id="study-tutor-question"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Ask about a concept in your notes…"
                maxLength={2000}
                rows={3}
                disabled={!availableNotes.length || loading}
              />
              <button
                type="submit"
                className="study-tutor-send"
                disabled={!question.trim() || !availableNotes.length || loading}
              >
                {loading ? 'Thinking…' : 'Ask Study Buddy'}
              </button>
            </form>
            <p className="study-tutor-footer">For studying and practice. For active tests, Study Buddy can explain concepts but won’t give answers.</p>
          </section>
        </main>
      )}
    </div>
  );
};

export default StudyTutor;
