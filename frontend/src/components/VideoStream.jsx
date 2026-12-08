import { useEffect, useState } from 'react';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  useTracks,
} from '@livekit/components-react';
import { Track } from 'livekit-client';
import '@livekit/components-styles';
import axios from 'axios';
import './VideoStream.css';

const TeacherCamera = ({ teacherIdentity }) => {
  const cameraTracks = useTracks([Track.Source.Camera], { onlySubscribed: true });
  const teacherTrack = cameraTracks.find(
    (trackRef) => trackRef.participant.identity === String(teacherIdentity || '')
  );

  return (
    <div className="teacher-video-stage">
      {teacherTrack ? (
        <VideoTrack trackRef={teacherTrack} />
      ) : (
        <div className="teacher-video-placeholder">
          <span className="teacher-video-placeholder-icon">▶</span>
          <span>Waiting for the teacher’s video</span>
        </div>
      )}
      <span className="teacher-video-label">Teacher</span>
    </div>
  );
};

const VideoStream = ({ socket, roomId, isTeacher, user, topic = 'Live Class' }) => {
  const [token, setToken] = useState(null);
  const [serverUrl, setServerUrl] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isTeacher && socket) {
      socket.emit('stream-started', {
        classId: roomId,
        teacherId: user?.id,
        teacherName: user?.name,
        topic,
      });
    }

    const fetchToken = async () => {
      try {
        const response = await axios.get(`/api/classes/${roomId}/livekit-token`);
        if (response.data.success) {
          setToken(response.data.token);
          setServerUrl(response.data.serverUrl);
        }
      } catch (err) {
        console.error('Failed to fetch LiveKit token:', err);
        setError('Could not connect to the class video. Please try again.');
      }
    };

    fetchToken();
  }, [roomId, isTeacher, socket, user, topic]);

  if (error) {
    return <div className="video-container glass-panel error-message">{error}</div>;
  }

  if (!token || !serverUrl) {
    return (
      <div className="video-container glass-panel">
        <div className="video-placeholder">
          <div className="spinner" />
          <p>Connecting to class video…</p>
        </div>
      </div>
    );
  }

  const teacherIdentity = isTeacher ? user?.id : user?.teacherId;

  return (
    <div className="video-container glass-panel">
      <LiveKitRoom
        video={isTeacher}
        audio={isTeacher}
        token={token}
        serverUrl={serverUrl}
        data-lk-theme="default"
        style={{ height: '100%' }}
      >
        <TeacherCamera teacherIdentity={teacherIdentity} />
        <RoomAudioRenderer />
      </LiveKitRoom>
    </div>
  );
};

export default VideoStream;
