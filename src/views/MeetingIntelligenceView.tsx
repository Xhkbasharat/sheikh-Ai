import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Mic2,
  UploadCloud,
  CheckSquare,
  BookOpen,
  Download,
  Trash2,
  RotateCcw,
  ShieldCheck,
  Square,
  Circle,
} from 'lucide-react';
import type { KnowledgeDoc, MeetingRecord, TaskItem } from '../types/database';
import { osModulesApi } from '../services/osModulesApi';
import { audioService } from '../services/audio';

interface MeetingIntelligenceViewProps {
  onAddTask?: (task: TaskItem) => void;
  onSaveLocalKnowledgeDoc?: (doc: KnowledgeDoc) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

export const MeetingIntelligenceView: React.FC<MeetingIntelligenceViewProps> = ({
  onAddTask,
  onSaveLocalKnowledgeDoc,
  onNotify,
}) => {
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [activeMeeting, setActiveMeeting] = useState<MeetingRecord | null>(null);
  const [title, setTitle] = useState('Executive Operations Sync');
  const [participantsText, setParticipantsText] = useState('');
  const [transcriptText, setTranscriptText] = useState('');
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [recordingBlob, setRecordingBlob] = useState<Blob | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const loadMeetings = () => {
    osModulesApi
      .listMeetings()
      .then((res) => {
        const list = res.meetings || [];
        setMeetings(list);
        if (!activeMeeting && list.length > 0) setActiveMeeting(list[0]);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadMeetings();
  }, []);

  const toggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        setRecordingBlob(blob);
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setIsRecording(true);
      audioService.playActivate();
    } catch (err: any) {
      setError(err?.message || 'Microphone access denied or unavailable in this browser.');
    }
  };

  const handleProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentConfirmed) {
      setError('Participant recording/transcription consent must be explicitly confirmed before processing.');
      return;
    }
    if (!transcriptText.trim() && !audioFile && !recordingBlob) {
      setError('Provide a meeting transcript, upload an audio file, or record audio first.');
      return;
    }
    setProcessing(true);
    setError(null);
    audioService.playActivate();

    try {
      const res = await osModulesApi.processMeeting({
        title: title.trim() || 'Untitled Meeting',
        consentConfirmed,
        transcriptText: transcriptText.trim() || undefined,
        participants: participantsText
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean),
        audioBlob: audioFile || recordingBlob || undefined,
        audioFileName: audioFile?.name || (recordingBlob ? 'live-meeting.webm' : undefined),
      });
      setMeetings((prev) => [res.meeting, ...prev]);
      setActiveMeeting(res.meeting);
      setTranscriptText('');
      setAudioFile(null);
      setRecordingBlob(null);
      audioService.playSuccess();
      onNotify?.('Meeting Processed', `Extracted ${res.meeting.actionItems.length} action items.`, 'success');
    } catch (err: any) {
      setError(err?.message || 'Meeting intelligence processing failed.');
      audioService.playAlert();
    } finally {
      setProcessing(false);
    }
  };

  const handleCreateTaskFromAction = (actionText: string, meetingTitle: string) => {
    if (!onAddTask) return;
    const item: TaskItem = {
      id: `tsk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: actionText.slice(0, 120),
      description: `Follow-up action item from meeting "${meetingTitle}".`,
      priority: 'high',
      status: 'backlog',
      dueDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      category: 'Meeting Action',
      createdAt: new Date().toISOString(),
    };
    onAddTask(item);
    audioService.playSuccess();
    onNotify?.('Task Created', `"${item.title}" added to Tasks board.`, 'success');
  };

  const handleSaveToVault = (meeting: MeetingRecord) => {
    if (!onSaveLocalKnowledgeDoc) return;
    onSaveLocalKnowledgeDoc({
      id: `kb_meet_${meeting.id}`,
      title: `Meeting Notes: ${meeting.title}`,
      category: 'Operations',
      snippet: meeting.summaryMarkdown.slice(0, 140),
      content: `${meeting.summaryMarkdown}\n\n## Decisions\n${meeting.decisions.map((d) => `- ${d}`).join('\n')}\n\n## Action Items\n${meeting.actionItems.map((a) => `- [ ] ${a}`).join('\n')}\n\n## Transcript\n${meeting.transcriptText}`,
      tags: ['meeting', ...meeting.participants.slice(0, 3)],
      updatedAt: new Date().toISOString().split('T')[0],
      fileSize: `${Math.max(1, Math.round(meeting.transcriptText.length / 1024))} KB`,
    });
    audioService.playSuccess();
    onNotify?.('Archived to Knowledge Vault', `Saved "${meeting.title}" notes.`, 'success');
  };

  const handleDownloadMd = (meeting: MeetingRecord) => {
    const md = `# ${meeting.title}\n\nDate: ${meeting.createdAt}\nParticipants: ${meeting.participants.join(', ') || 'Unspecified'}\n\n## Summary\n${meeting.summaryMarkdown}\n\n## Decisions\n${meeting.decisions.map((d) => `- ${d}`).join('\n')}\n\n## Action Items\n${meeting.actionItems.map((a) => `- [ ] ${a}`).join('\n')}\n\n## Transcript\n${meeting.transcriptText}\n`;
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meeting_${meeting.id}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (id: number) => {
    await osModulesApi.deleteMeeting(id).catch(() => {});
    setMeetings((prev) => prev.filter((m) => m.id !== id));
    if (activeMeeting?.id === id) setActiveMeeting(null);
  };

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      <div className="titanium-panel p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)] shrink-0">
            <Mic2 size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-[var(--sheikh-text-strong)]">Meeting Intelligence & Decision Extractor</h2>
            <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
              Consent-enforced audio recording, Gemini transcription, structured summaries, decisions, and 1-click task export.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Intake Form */}
        <form onSubmit={handleProcess} className="titanium-panel p-5 rounded-2xl space-y-4">
          <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)] pb-2 border-b border-[var(--sheikh-border)]">
            01. Record or Upload Meeting
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-mono text-[11px] text-[var(--sheikh-text-muted)] mb-1">Meeting Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-lg p-2.5 text-[var(--sheikh-text-strong)] outline-hidden"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] text-[var(--sheikh-text-muted)] mb-1">
                Participants (comma-separated)
              </label>
              <input
                type="text"
                value={participantsText}
                onChange={(e) => setParticipantsText(e.target.value)}
                placeholder="Sheikh, Sarah, DevOps Lead"
                className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2.5 text-[var(--sheikh-text-strong)] outline-hidden"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={toggleRecording}
                className={`py-2 px-3 rounded-lg border text-xs font-mono flex items-center justify-center gap-1.5 ${
                  isRecording
                    ? 'bg-rose-950/60 border-rose-500 text-rose-300'
                    : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-text)]'
                }`}
              >
                {isRecording ? <Square size={12} /> : <Circle size={12} className="text-rose-400" />}
                <span>{isRecording ? 'Stop Rec' : 'Record Mic'}</span>
              </button>

              <label className="py-2 px-3 rounded-lg border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] bg-[var(--sheikh-surface-solid)] text-xs font-mono text-[var(--sheikh-text)] flex items-center justify-center gap-1.5 cursor-pointer">
                <UploadCloud size={12} />
                <span>Audio File</span>
                <input
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
                  className="hidden"
                  onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            {(audioFile || recordingBlob) && (
              <div className="text-[11px] font-mono text-emerald-400">
                Audio staged: {audioFile ? audioFile.name : 'Microphone recording ready'}
              </div>
            )}

            <div>
              <label className="block font-mono text-[11px] text-[var(--sheikh-text-muted)] mb-1">
                Or Paste Transcript Directly
              </label>
              <textarea
                rows={4}
                value={transcriptText}
                onChange={(e) => setTranscriptText(e.target.value)}
                placeholder="Paste raw meeting notes or transcript here..."
                className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2.5 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
              />
            </div>

            <label className="flex items-start gap-2 p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/30 cursor-pointer">
              <input
                type="checkbox"
                checked={consentConfirmed}
                onChange={(e) => setConsentConfirmed(e.target.checked)}
                className="mt-0.5 accent-cyan-400"
              />
              <span className="text-[11px] text-[var(--sheikh-text)] leading-relaxed">
                <strong className="text-[var(--sheikh-text-strong)] flex items-center gap-1">
                  <ShieldCheck size={12} className="text-emerald-400" /> Explicit Recording Consent
                </strong>
                All meeting participants have consented to transcription and summarization.
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={processing || !consentConfirmed}
            className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] hover:opacity-90 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center justify-center gap-1.5"
          >
            {processing ? <RotateCcw size={13} className="animate-spin" /> : <Mic2 size={13} />}
            <span>{processing ? 'Transcribing & Analyzing...' : 'Process Meeting Intelligence'}</span>
          </button>

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">{error}</div>
          )}

          {/* Meeting History List */}
          <div className="pt-3 border-t border-[var(--sheikh-border)] space-y-2">
            <div className="text-[11px] font-mono uppercase text-[var(--sheikh-text-muted)]">
              Saved Meetings ({meetings.length})
            </div>
            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {meetings.map((m) => (
                <div
                  key={m.id}
                  onClick={() => setActiveMeeting(m)}
                  className={`p-2.5 rounded-lg border cursor-pointer flex items-center justify-between gap-2 text-xs ${
                    activeMeeting?.id === m.id
                      ? 'bg-[var(--sheikh-accent)]/12 border-[var(--sheikh-accent)]/40'
                      : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--sheikh-text-strong)] truncate">{m.title}</div>
                    <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                      {m.actionItems.length} actions · {new Date(m.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(m.id);
                    }}
                    className="text-[var(--sheikh-text-muted)] hover:text-rose-400"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </form>

        {/* Extracted Summary, Decisions & Actions */}
        <div className="lg:col-span-2 titanium-panel p-6 rounded-2xl space-y-5">
          {activeMeeting ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--sheikh-border)]">
                <div>
                  <div className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)]">
                    Consent Verified · {activeMeeting.participants.join(', ') || 'Operator Session'}
                  </div>
                  <h3 className="text-base font-bold text-[var(--sheikh-text-strong)] mt-0.5">{activeMeeting.title}</h3>
                </div>
                <div className="flex items-center gap-2">
                  {onSaveLocalKnowledgeDoc && (
                    <button
                      type="button"
                      onClick={() => handleSaveToVault(activeMeeting)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-xs font-mono text-[var(--sheikh-text)] flex items-center gap-1.5"
                    >
                      <BookOpen size={12} />
                      <span>Save to Vault</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownloadMd(activeMeeting)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs font-mono flex items-center gap-1.5"
                  >
                    <Download size={12} />
                    <span>Export .MD</span>
                  </button>
                </div>
              </div>

              <div className="prose prose-sm dark:prose-invert max-w-none bg-[var(--sheikh-surface-solid)] p-4 rounded-xl border border-[var(--sheikh-border)] text-xs">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{activeMeeting.summaryMarkdown}</ReactMarkdown>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-2">
                  <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">Key Decisions</div>
                  {activeMeeting.decisions.length === 0 ? (
                    <p className="text-xs text-[var(--sheikh-text-muted)]">No formal decisions detected.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-[var(--sheikh-text)] list-disc pl-4">
                      {activeMeeting.decisions.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-2">
                  <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">Action Items</div>
                  {activeMeeting.actionItems.length === 0 ? (
                    <p className="text-xs text-[var(--sheikh-text-muted)]">No action items extracted.</p>
                  ) : (
                    <div className="space-y-2">
                      {activeMeeting.actionItems.map((act, i) => (
                        <div key={i} className="flex items-start justify-between gap-2 text-xs">
                          <span className="text-[var(--sheikh-text)]">{act}</span>
                          {onAddTask && (
                            <button
                              type="button"
                              onClick={() => handleCreateTaskFromAction(act, activeMeeting.title)}
                              className="px-2 py-1 rounded bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[10px] font-mono text-[var(--sheikh-accent)] shrink-0 flex items-center gap-1"
                            >
                              <CheckSquare size={10} />
                              <span>Task</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase text-[var(--sheikh-text-muted)]">Full Transcript</div>
                <pre className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs font-mono text-[var(--sheikh-text)] whitespace-pre-wrap max-h-56 overflow-y-auto">
                  {activeMeeting.transcriptText}
                </pre>
              </div>
            </>
          ) : (
            <div className="py-20 text-center text-xs text-[var(--sheikh-text-muted)]">
              Record live audio, upload a recording, or paste a transcript on the left to extract decisions & action items.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
