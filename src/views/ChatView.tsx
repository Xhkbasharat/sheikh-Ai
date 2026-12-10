import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Mic,
  Volume2,
  VolumeX,
  Sparkles,
  Bot,
  User,
  Copy,
  Check,
  Trash2,
  Download,
  RefreshCw,
  Database,
  Square,
  RotateCcw,
  Pencil,
  Plus,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  AlertTriangle,
  Paperclip,
  BookOpen,
  X,
  Cpu,
  MessageSquare,
  ShieldCheck,
  BookmarkPlus,
  Globe,
  ExternalLink,
} from 'lucide-react';
import {
  ChatMessage,
  Conversation,
  UserConfig,
  MemoryItem,
  KnowledgeDoc,
  AttachedDocument,
  GeminiModelId,
  ThinkingDepth,
  VaultMemoryItem,
  MasterControlProposal,
} from '../types/database';
import { audioService } from '../services/audio';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { SHEIKH_DEFAULT_GREETING } from '../services/storage';

export type ConversationStreamPhase = 'idle' | 'thinking' | 'streaming' | 'stopped' | 'error';

interface ChatViewProps {
  conversations: Conversation[];
  activeConversationId: string;
  allMessages: Record<string, ChatMessage[]>;
  messages: ChatMessage[];
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onSendMessage: (text: string, options?: { attachedDocs?: AttachedDocument[]; injectMemories?: boolean; useGoogleSearch?: boolean }) => Promise<void>;
  onStopGeneration: () => void;
  onRegenerateMessage: (assistantMessageId: string, options?: { attachedDocs?: AttachedDocument[]; injectMemories?: boolean; useGoogleSearch?: boolean }) => Promise<void>;
  onEditAndResend: (userMessageId: string, newText: string, options?: { attachedDocs?: AttachedDocument[]; injectMemories?: boolean; useGoogleSearch?: boolean }) => Promise<void>;
  onClearMessages: () => void;
  streamPhase: ConversationStreamPhase;
  streamError: string | null;
  onDismissError: () => void;
  onRetryLast: () => void;
  userConfig: UserConfig;
  onUpdateConfig: (updates: Partial<UserConfig>) => void;
  memories: MemoryItem[];
  knowledgeDocs: KnowledgeDoc[];
  isListening: boolean;
  onToggleVoice: () => void;
  isAuthenticated?: boolean;
  vaultMemoryCount?: number;
  pendingMemories?: VaultMemoryItem[];
  onApprovePendingMemory?: (id: number) => Promise<void>;
  onRejectPendingMemory?: (id: number) => Promise<void>;
  onSummarizeConversation?: () => Promise<void>;
  isSummarizing?: boolean;
  onOpenMemoryVault?: () => void;
  pendingProposal?: MasterControlProposal | null;
  onApproveProposal?: (proposalId: string) => Promise<void>;
  onDismissProposal?: () => void;
}

const MODEL_OPTIONS: Array<{ id: GeminiModelId; label: string; badge: string }> = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', badge: 'General · Recommended' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', badge: 'Ultra-Fast' },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon', badge: 'Complex · Paid Key' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', badge: 'Deep Reasoning · Paid Key' },
];

export const ChatView: React.FC<ChatViewProps> = ({
  conversations,
  activeConversationId,
  allMessages,
  messages,
  onSelectConversation,
  onNewConversation,
  onRenameConversation,
  onDeleteConversation,
  onSendMessage,
  onStopGeneration,
  onRegenerateMessage,
  onEditAndResend,
  onClearMessages,
  streamPhase,
  streamError,
  onDismissError,
  onRetryLast,
  userConfig,
  onUpdateConfig,
  memories,
  knowledgeDocs,
  isListening,
  onToggleVoice,
  isAuthenticated = false,
  vaultMemoryCount,
  pendingMemories = [],
  onApprovePendingMemory,
  onRejectPendingMemory,
  onSummarizeConversation,
  isSummarizing = false,
  onOpenMemoryVault,
  pendingProposal = null,
  onApproveProposal,
  onDismissProposal,
}) => {
  const [approvingProposal, setApprovingProposal] = useState(false);
  const [inputText, setInputText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [injectMemories, setInjectMemories] = useState(true);
  const [useGoogleSearch, setUseGoogleSearch] = useState(false);
  const [attachedDocs, setAttachedDocs] = useState<AttachedDocument[]>([]);
  const [showDocPicker, setShowDocPicker] = useState(false);

  // History sidebar & search state
  const [showHistoryRail, setShowHistoryRail] = useState(true);
  const [historySearch, setHistorySearch] = useState('');
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Inline message editing state
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isBusy = streamPhase === 'thinking' || streamPhase === 'streaming';
  const activeConversation = conversations.find((c) => c.id === activeConversationId) || null;

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamPhase]);

  // Auto-resize composer textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 160)}px`;
    }
  }, [inputText]);

  const filteredConversations = conversations.filter((conv) => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    if (conv.title.toLowerCase().includes(q)) return true;
    if (conv.preview?.toLowerCase().includes(q)) return true;
    const convMsgs = allMessages[conv.id] || [];
    return convMsgs.some((m) => m.text.toLowerCase().includes(q));
  });

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim() || isBusy) return;
    const text = inputText.trim();
    const docsToSend = [...attachedDocs];
    setInputText('');
    setAttachedDocs([]);
    setShowDocPicker(false);
    audioService.playClick();
    await onSendMessage(text, { attachedDocs: docsToSend, injectMemories, useGoogleSearch });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleSpeak = (id: string, text: string) => {
    if (speakingMsgId === id) {
      audioService.stopSpeaking();
      setSpeakingMsgId(null);
    } else {
      setSpeakingMsgId(id);
      audioService.speak(text, {
        pitch: userConfig.voicePitch,
        rate: userConfig.voiceRate,
        voiceUri: userConfig.selectedVoiceUri,
      });
      const unsubscribe = audioService.onSpeakingChange((isSpeaking) => {
        if (!isSpeaking) {
          setSpeakingMsgId(null);
          unsubscribe();
        }
      });
    }
  };

  const handleExport = () => {
    const payload = {
      conversation: activeConversation,
      model: userConfig.selectedModel,
      exportedAt: new Date().toISOString(),
      messages,
    };
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(payload, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `sheikh_ai_chat_${activeConversation?.id || 'export'}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setAttachedDocs((prev) => [
        ...prev.filter((d) => d.title !== file.name),
        {
          id: `file_${Date.now()}`,
          title: file.name,
          content: text.slice(0, 30000),
          source: 'uploaded_file',
        },
      ]);
      audioService.playClick();
    } catch (err) {
      console.error('Failed to read attached file:', err);
    } finally {
      e.target.value = '';
    }
  };

  const toggleKnowledgeDoc = (doc: KnowledgeDoc) => {
    const exists = attachedDocs.some((d) => d.id === doc.id);
    if (exists) {
      setAttachedDocs((prev) => prev.filter((d) => d.id !== doc.id));
    } else {
      setAttachedDocs((prev) => [
        ...prev,
        {
          id: doc.id,
          title: doc.title,
          content: `${doc.snippet}\n\n${doc.content}`,
          source: 'knowledge_vault',
        },
      ]);
    }
    audioService.playClick();
  };

  const startRename = (conv: Conversation, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setRenamingConvId(conv.id);
    setRenameDraft(conv.title);
  };

  const submitRename = (id: string) => {
    if (renameDraft.trim()) {
      onRenameConversation(id, renameDraft.trim());
    }
    setRenamingConvId(null);
  };

  const startEditMessage = (msg: ChatMessage) => {
    setEditingMsgId(msg.id);
    setEditDraft(msg.text);
  };

  const submitEditMessage = async (msgId: string) => {
    if (!editDraft.trim() || isBusy) return;
    const text = editDraft.trim();
    setEditingMsgId(null);
    await onEditAndResend(msgId, text, { attachedDocs, injectMemories, useGoogleSearch });
  };

  const getStatusMeta = () => {
    switch (streamPhase) {
      case 'thinking':
        return { label: 'Thinking...', color: 'text-purple-300', dot: 'bg-purple-400 animate-ping' };
      case 'streaming':
        return { label: 'Streaming', color: 'text-cyan-300', dot: 'bg-cyan-400 animate-pulse' };
      case 'stopped':
        return { label: 'Stopped', color: 'text-amber-300', dot: 'bg-amber-400' };
      case 'error':
        return { label: 'Error', color: 'text-rose-300', dot: 'bg-rose-400' };
      case 'idle':
      default:
        return { label: 'Ready', color: 'text-emerald-300', dot: 'bg-emerald-400' };
    }
  };

  const statusMeta = getStatusMeta();

  return (
    <div className="flex h-[calc(100vh-6.2rem)] titanium-panel rounded-2xl overflow-hidden border border-slate-800/80">
      {/* Left: Conversation History Rail */}
      {showHistoryRail && (
        <aside className="w-72 shrink-0 border-r border-slate-800/80 bg-[#070A12]/95 flex flex-col h-full">
          <div className="p-3.5 border-b border-slate-800/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-slate-400">
                Chat History
              </span>
              <button
                onClick={() => {
                  audioService.playClick();
                  onNewConversation();
                }}
                disabled={isBusy}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-950/60 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500 hover:text-slate-950 disabled:opacity-40 text-[11px] font-mono font-medium transition-colors"
              >
                <Plus size={12} />
                <span>New Chat</span>
              </button>
            </div>

            {/* Search Conversations */}
            <div className="relative">
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search conversations..."
                className="w-full bg-[#05070C] border border-slate-800 focus:border-cyan-400 rounded-lg px-3 py-1.5 pl-8 pr-7 text-xs text-slate-200 placeholder:text-slate-500 outline-hidden"
              />
              <Search size={13} className="absolute left-2.5 top-2 text-slate-400" />
              {historySearch && (
                <button
                  onClick={() => setHistorySearch('')}
                  className="absolute right-2 top-2 text-slate-400 hover:text-slate-200"
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {filteredConversations.length === 0 ? (
              <div className="py-8 px-3 text-center text-xs text-slate-500">
                No matching conversations found.
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                const isRenaming = renamingConvId === conv.id;
                const msgCount = (allMessages[conv.id] || []).length;

                return (
                  <div
                    key={conv.id}
                    onClick={() => {
                      if (!isRenaming && !isBusy) {
                        audioService.playClick();
                        onSelectConversation(conv.id);
                      }
                    }}
                    className={`group p-2.5 rounded-xl cursor-pointer transition-all border ${
                      isActive
                        ? 'bg-cyan-950/40 border-cyan-500/35 text-slate-100'
                        : 'border-transparent hover:bg-slate-900/70 text-slate-300'
                    }`}
                  >
                    {isRenaming ? (
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          autoFocus
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') submitRename(conv.id);
                            if (e.key === 'Escape') setRenamingConvId(null);
                          }}
                          className="flex-1 bg-[#05070C] border border-cyan-500/50 rounded px-2 py-1 text-xs text-slate-100 outline-hidden"
                        />
                        <button
                          onClick={() => submitRename(conv.id)}
                          className="p-1 text-emerald-400 hover:bg-slate-800 rounded"
                          title="Save title"
                        >
                          <Check size={13} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <MessageSquare
                              size={12}
                              className={isActive ? 'text-cyan-400 shrink-0' : 'text-slate-500 shrink-0'}
                            />
                            <span className="text-xs font-medium truncate">{conv.title}</span>
                          </div>
                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                            <button
                              onClick={(e) => startRename(conv, e)}
                              className="p-1 text-slate-400 hover:text-cyan-300 rounded"
                              title="Rename conversation"
                            >
                              <Pencil size={11} />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                audioService.playClick();
                                onDeleteConversation(conv.id);
                              }}
                              className="p-1 text-slate-400 hover:text-rose-400 rounded"
                              title="Delete conversation"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>

                        <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-slate-500">
                          <span className="truncate max-w-[155px]">
                            {conv.preview || SHEIKH_DEFAULT_GREETING}
                          </span>
                          <span className="tabular-nums shrink-0">{msgCount} msgs</span>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Right: Main Chat Interface */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Chat Session Header */}
        <div className="px-4 py-3 border-b border-slate-800/80 bg-[#090D17]/90 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setShowHistoryRail(!showHistoryRail)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800/70 transition-colors"
              title={showHistoryRail ? 'Collapse chat history' : 'Expand chat history'}
            >
              {showHistoryRail ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
            </button>

            <div className="w-8 h-8 rounded-lg bg-cyan-950/60 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shrink-0">
              <Bot size={17} />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-100 truncate max-w-[200px] sm:max-w-xs">
                  {activeConversation?.title || 'Executive Cognitive Channel'}
                </h2>
                {activeConversation && (
                  <button
                    onClick={(e) => startRename(activeConversation, e)}
                    className="text-slate-500 hover:text-cyan-300 p-0.5"
                    title="Rename current conversation"
                  >
                    <Pencil size={12} />
                  </button>
                )}
              </div>

              {/* Conversation Status & Context Line */}
              <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400 mt-0.5">
                <span className={`inline-flex items-center gap-1.5 ${statusMeta.color}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                  <span>{statusMeta.label}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{messages.length} turns</span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="hidden sm:inline uppercase">{userConfig.tone}</span>
              </div>
            </div>
          </div>

          {/* Model Selection, Context Toggles & Export */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Configurable Model Selector */}
            <div className="flex items-center gap-1.5 bg-[#060910] border border-slate-800 rounded-lg px-2 py-1">
              <Cpu size={12} className="text-cyan-400 shrink-0" />
              <select
                value={userConfig.selectedModel}
                onChange={(e) => {
                  audioService.playClick();
                  onUpdateConfig({ selectedModel: e.target.value as GeminiModelId });
                }}
                disabled={isBusy}
                aria-label="Select Gemini Model"
                className="bg-transparent text-xs font-mono text-cyan-300 outline-hidden cursor-pointer"
              >
                {MODEL_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#080B13] text-slate-200">
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Thinking Depth Selector (Gemini 4 & Reasoning models) */}
            {userConfig.selectedModel !== 'gemini-3.1-flash-lite' && (
              <div className="hidden md:flex items-center gap-1 bg-[#060910] border border-slate-800 rounded-lg p-0.5 text-[10px] font-mono">
                {(
                  userConfig.selectedModel === 'gemini-4-hydrogen'
                    ? (['LOW', 'MEDIUM', 'HIGH', 'XHIGH'] as ThinkingDepth[])
                    : (['LOW', 'MEDIUM', 'HIGH'] as ThinkingDepth[])
                ).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      audioService.playClick();
                      onUpdateConfig({ thinkingLevel: lvl });
                    }}
                    className={`px-2 py-1 rounded-md transition-colors ${
                      userConfig.thinkingLevel === lvl
                        ? 'bg-cyan-950/80 text-cyan-300 border border-cyan-500/40 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title={`Reasoning Depth: ${lvl}`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            )}

            {/* Persona / Role Selector */}
            <select
              value={userConfig.tone}
              onChange={(e) => {
                audioService.playClick();
                onUpdateConfig({ tone: e.target.value as UserConfig['tone'] });
              }}
              disabled={isBusy}
              aria-label="Select AI Persona"
              className="hidden sm:block bg-[#060910] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-300 outline-hidden cursor-pointer"
            >
              <option value="jarvis">Persona: JARVIS</option>
              <option value="executive">Persona: Executive</option>
              <option value="tactical">Persona: Tactical</option>
              <option value="creative">Persona: Visionary</option>
            </select>

            {/* Google Search Grounding Toggle */}
            <button
              type="button"
              onClick={() => {
                audioService.playClick();
                setUseGoogleSearch((v) => !v);
              }}
              disabled={isBusy}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono flex items-center gap-1.5 transition-colors ${
                useGoogleSearch
                  ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/45 shadow-[0_0_12px_-4px_rgba(16,185,129,0.5)]'
                  : 'text-slate-400 hover:text-slate-200 bg-slate-900 border border-slate-800'
              }`}
              title="Ground answers with live Google Search citations (Gemini Search Grounding)"
            >
              <Globe size={12} />
              <span className="hidden lg:inline">{useGoogleSearch ? 'Search On' : 'Google Search'}</span>
            </button>

            {/* Memory Vault Injection Toggle */}
            <button
              onClick={() => {
                audioService.playClick();
                setInjectMemories(!injectMemories);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono flex items-center gap-1.5 transition-colors ${
                injectMemories
                  ? 'bg-cyan-950/60 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200 bg-slate-900 border border-slate-800'
              }`}
              title="Include Memory Vault context in Gemini prompts"
            >
              <Database size={12} />
              <span className="hidden xl:inline">
                Memory ({typeof vaultMemoryCount === 'number' ? vaultMemoryCount : memories.length})
              </span>
            </button>

            {isAuthenticated && onSummarizeConversation && messages.length >= 2 && (
              <button
                onClick={() => {
                  audioService.playClick();
                  onSummarizeConversation();
                }}
                disabled={isBusy || isSummarizing}
                className="px-2.5 py-1.5 rounded-lg text-xs font-mono border border-slate-800 bg-slate-900/70 hover:border-cyan-500/40 text-slate-300 hover:text-cyan-300 disabled:opacity-40 flex items-center gap-1.5 transition-colors"
                title="Summarize conversation into Episodic Memory Vault"
              >
                <BookmarkPlus size={13} className={isSummarizing ? 'animate-pulse text-cyan-400' : ''} />
                <span className="hidden xl:inline">{isSummarizing ? 'Summarizing...' : 'Summarize'}</span>
              </button>
            )}

            <button
              onClick={handleExport}
              className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-lg transition-colors"
              title="Export conversation JSON"
            >
              <Download size={15} />
            </button>
            <button
              onClick={onClearMessages}
              disabled={isBusy}
              className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-40"
              title="Reset conversation messages"
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>

        {/* Messages Stream Viewport */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-10">
              <div className="w-14 h-14 rounded-2xl bg-cyan-950/40 border border-cyan-500/30 flex items-center justify-center text-cyan-300 mb-4 shadow-[0_0_20px_rgba(0,229,255,0.15)]">
                <Sparkles size={26} />
              </div>
              <h3 className="text-base font-semibold text-slate-100">
                {SHEIKH_DEFAULT_GREETING}
              </h3>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Connected to <span className="font-mono text-cyan-300">{userConfig.selectedModel}</span>. Ready for strategic analysis, coding, math derivations, research, and document Q&A.
              </p>

              <div className="grid grid-cols-1 gap-2 mt-6 w-full text-left">
                {[
                  'Write a resilient TypeScript rate limiter with sliding window counters',
                  'Solve step-by-step: find the eigenvalues of matrix [[4, 1], [2, 3]]',
                  'Help me plan a secure microservices architecture — ask clarifying questions first',
                ].map((suggestion, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      audioService.playClick();
                      onSendMessage(suggestion, { attachedDocs, injectMemories, useGoogleSearch });
                    }}
                    className="p-3 text-xs rounded-xl bg-slate-900/60 border border-slate-800 hover:border-cyan-500/40 hover:text-cyan-300 transition-all text-slate-300 font-mono"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isEditing = editingMsgId === msg.id;

              return (
                <div
                  key={msg.id}
                  className={`flex gap-3 md:gap-4 max-w-4xl ${isUser ? 'ml-auto flex-row-reverse' : 'mr-auto'}`}
                >
                  {/* Avatar Icon */}
                  <div
                    className={`w-8 h-8 rounded-lg shrink-0 flex items-center justify-center ${
                      isUser
                        ? 'bg-slate-800 text-slate-200 border border-slate-700'
                        : 'bg-cyan-950/80 text-cyan-300 border border-cyan-500/40 shadow-[0_0_10px_rgba(0,229,255,0.2)]'
                    }`}
                  >
                    {isUser ? <User size={16} /> : <Bot size={16} />}
                  </div>

                  {/* Message Bubble & Actions */}
                  <div className={`flex flex-col min-w-0 ${isUser ? 'items-end max-w-[85%]' : 'items-start flex-1'}`}>
                    <div className="flex items-center gap-2 mb-1 text-[11px] font-mono text-slate-400">
                      <span>{isUser ? userConfig.name : 'SHEIKH AI'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {msg.editedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-500">edited</span>
                        </>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="w-full min-w-[280px] sm:min-w-[420px] p-3 rounded-2xl bg-slate-900/90 border border-cyan-500/40 space-y-2.5">
                        <textarea
                          rows={3}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="w-full bg-[#06080E] border border-slate-800 focus:border-cyan-400 rounded-xl p-2.5 text-sm text-slate-100 outline-hidden"
                        />
                        <div className="flex items-center justify-end gap-2 text-xs">
                          <button
                            onClick={() => setEditingMsgId(null)}
                            className="px-3 py-1.5 rounded-lg text-slate-400 hover:text-slate-200"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => submitEditMessage(msg.id)}
                            disabled={!editDraft.trim()}
                            className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold"
                          >
                            Save & Resend
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`p-4 rounded-2xl text-sm leading-relaxed w-full ${
                          isUser
                            ? 'bg-cyan-950/30 text-slate-100 border border-cyan-500/30 rounded-tr-xs'
                            : 'bg-slate-900/80 text-slate-200 border border-slate-800 rounded-tl-xs shadow-md'
                        }`}
                      >
                        {msg.attachedDocTitles && msg.attachedDocTitles.length > 0 && (
                          <div className="mb-2 flex flex-wrap gap-1.5 text-[11px] font-mono text-cyan-300">
                            {msg.attachedDocTitles.map((title, i) => (
                              <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-950/50 border border-cyan-500/25">
                                <Paperclip size={10} />
                                {title}
                              </span>
                            ))}
                          </div>
                        )}

                        {isUser ? (
                          <div className="whitespace-pre-wrap font-sans">{msg.text}</div>
                        ) : (
                          <>
                            <MarkdownRenderer content={msg.text} isStreaming={msg.isStreaming} />
                            {Array.isArray(msg.groundingCitations) && msg.groundingCitations.length > 0 && (
                              <div className="mt-3 pt-2.5 border-t border-slate-800/80 space-y-1.5">
                                <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                                  <Globe size={11} />
                                  <span>Grounded Google Search Sources</span>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {msg.groundingCitations.map((cite, cIdx) => (
                                    <a
                                      key={`${cite.uri}_${cIdx}`}
                                      href={cite.uri}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-950/40 border border-emerald-500/30 hover:border-emerald-400 text-[11px] text-emerald-200 hover:text-emerald-100 transition-colors max-w-[260px]"
                                    >
                                      <span className="truncate">{cite.title}</span>
                                      <ExternalLink size={10} className="shrink-0" />
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {/* Message Action Row & Model Metadata */}
                    {!isEditing && (
                      <div className="flex flex-wrap items-center gap-2.5 mt-1.5 text-slate-400">
                        {!isUser ? (
                          <>
                            <button
                              onClick={() => handleSpeak(msg.id, msg.text)}
                              className={`p-1 hover:text-cyan-300 transition-colors text-xs flex items-center gap-1 ${
                                speakingMsgId === msg.id ? 'text-cyan-400 animate-pulse font-semibold' : ''
                              }`}
                              title={speakingMsgId === msg.id ? 'Stop speaking' : 'Read aloud'}
                            >
                              {speakingMsgId === msg.id ? <VolumeX size={13} /> : <Volume2 size={13} />}
                              <span className="text-[10px] font-mono">
                                {speakingMsgId === msg.id ? 'Speaking' : 'Voice'}
                              </span>
                            </button>

                            <button
                              onClick={() => handleCopy(msg.id, msg.text)}
                              className="p-1 hover:text-slate-200 transition-colors flex items-center gap-1"
                              title="Copy response"
                            >
                              {copiedId === msg.id ? (
                                <Check size={13} className="text-emerald-400" />
                              ) : (
                                <Copy size={13} />
                              )}
                              <span className="text-[10px] font-mono">
                                {copiedId === msg.id ? 'Copied' : 'Copy'}
                              </span>
                            </button>

                            {msg.id !== 'msg_01' && (
                              <button
                                onClick={() => {
                                  audioService.playClick();
                                  onRegenerateMessage(msg.id, { attachedDocs, injectMemories, useGoogleSearch });
                                }}
                                disabled={isBusy}
                                className="p-1 hover:text-cyan-300 transition-colors flex items-center gap-1 disabled:opacity-40"
                                title="Regenerate response"
                              >
                                <RotateCcw size={12} />
                                <span className="text-[10px] font-mono">Regenerate</span>
                              </button>
                            )}

                            {/* Model & Latency Info */}
                            {(msg.model || msg.status === 'stopped') && (
                              <span className="text-[10px] font-mono text-slate-500 ml-1 tabular-nums">
                                {msg.model}
                                {msg.latencyMs ? ` · ${(msg.latencyMs / 1000).toFixed(2)}s` : ''}
                                {msg.status === 'stopped' ? ' · stopped' : ''}
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => handleCopy(msg.id, msg.text)}
                              className="p-1 hover:text-slate-200 transition-colors flex items-center gap-1"
                              title="Copy message"
                            >
                              {copiedId === msg.id ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                              <span className="text-[10px] font-mono">{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button
                              onClick={() => startEditMessage(msg)}
                              disabled={isBusy}
                              className="p-1 hover:text-cyan-300 transition-colors flex items-center gap-1 disabled:opacity-40"
                              title="Edit and resend message"
                            >
                              <Pencil size={12} />
                              <span className="text-[10px] font-mono">Edit</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* Explicit Thinking Status Banner before first token streams */}
          {streamPhase === 'thinking' && (
            <div className="flex gap-3 max-w-xl mr-auto items-center">
              <div className="w-8 h-8 rounded-lg bg-cyan-950/80 text-purple-300 border border-purple-500/40 flex items-center justify-center">
                <RefreshCw size={15} className="animate-spin" />
              </div>
              <div className="px-4 py-2.5 rounded-2xl bg-slate-900/90 border border-purple-500/30 text-xs font-mono text-purple-200 flex items-center gap-2.5">
                <span className="w-2 h-2 rounded-full bg-purple-400 animate-ping" />
                <span>
                  SHEIKH AI is thinking ({userConfig.selectedModel}
                  {userConfig.selectedModel !== 'gemini-3.1-flash-lite' ? ` · ${userConfig.thinkingLevel}` : ''}
                  {useGoogleSearch ? ' · Google Search' : ''})...
                </span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Real API / Connection Error Notification Banner */}
        {streamError && (
          <div className="mx-4 mb-2 px-4 py-3 rounded-xl bg-rose-950/50 border border-rose-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5 text-rose-200">
              <AlertTriangle size={16} className="text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-rose-100">Gemini Intelligence Connection Error</div>
                <div className="text-rose-200/90 mt-0.5 font-mono text-[11px]">{streamError}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={onRetryLast}
                className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-100 hover:bg-rose-500/30 font-mono text-[11px] flex items-center gap-1"
              >
                <RotateCcw size={12} />
                <span>Retry</span>
              </button>
              <button
                onClick={onDismissError}
                className="p-1.5 text-rose-300 hover:text-white"
                aria-label="Dismiss error"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Knowledge Vault / Document Q&A Attachment Drawer */}
        {showDocPicker && (
          <div className="mx-4 mb-2 p-3.5 rounded-xl bg-[#090E1A] border border-cyan-500/30 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono text-cyan-300 flex items-center gap-1.5">
                <BookOpen size={13} />
                Attach Knowledge Vault Dossier or Upload Text File
              </span>
              <button
                onClick={() => setShowDocPicker(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X size={14} />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {knowledgeDocs.map((doc) => {
                const selected = attachedDocs.some((d) => d.id === doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => toggleKnowledgeDoc(doc)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono border transition-colors ${
                      selected
                        ? 'bg-cyan-950/70 border-cyan-400/50 text-cyan-200'
                        : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {selected ? '✓ ' : '+ '}
                    {doc.title}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-mono border border-dashed border-cyan-500/40 text-cyan-300 hover:bg-cyan-950/30 transition-colors"
              >
                + Upload File (.txt, .md, .json, code)
              </button>
            </div>
          </div>
        )}

        {/* Pending Memory Consent Prompt */}
        {pendingMemories.length > 0 && (
          <div className="mx-4 mb-2 px-4 py-3 rounded-xl bg-cyan-950/30 border border-cyan-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5 min-w-0">
              <ShieldCheck size={16} className="text-cyan-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-cyan-200">Remember for future sessions?</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-cyan-300 border border-cyan-500/20">
                    {pendingMemories[0].category}
                  </span>
                  {pendingMemories[0].isSensitive && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-500/30">
                      Encrypted
                    </span>
                  )}
                </div>
                <p className="text-slate-200 mt-0.5 truncate">
                  <span className="font-medium">{pendingMemories[0].title}:</span> {pendingMemories[0].content}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {pendingMemories.length > 1 && onOpenMemoryVault && (
                <button
                  type="button"
                  onClick={onOpenMemoryVault}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-mono text-cyan-300 hover:underline"
                >
                  +{pendingMemories.length - 1} more
                </button>
              )}
              {onRejectPendingMemory && (
                <button
                  type="button"
                  onClick={() => onRejectPendingMemory(pendingMemories[0].id)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-700 hover:border-rose-500/50 text-slate-300 hover:text-rose-300 font-mono text-[11px]"
                >
                  Dismiss
                </button>
              )}
              {onApprovePendingMemory && (
                <button
                  type="button"
                  onClick={() => {
                    audioService.playSuccess();
                    onApprovePendingMemory(pendingMemories[0].id);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px] flex items-center gap-1"
                >
                  <Check size={12} />
                  <span>Approve</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Pending Dashboard Redesign Preview & Approval Banner */}
        {pendingProposal && (
          <div className="mx-4 mb-2 px-4 py-3 rounded-xl bg-amber-950/30 border border-amber-500/45 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-mono text-[10px] uppercase text-amber-300 font-semibold">
                  {pendingProposal.riskTier} RISK · Redesign Preview &amp; Approval
                </div>
                <div className="font-semibold text-slate-100 mt-0.5">{pendingProposal.title}</div>
                <div className="text-slate-300">{pendingProposal.summary}</div>
              </div>
              <div className="flex items-center gap-2">
                {onDismissProposal && (
                  <button
                    type="button"
                    onClick={onDismissProposal}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white text-[11px]"
                  >
                    Cancel
                  </button>
                )}
                {onApproveProposal && (
                  <button
                    type="button"
                    disabled={approvingProposal}
                    onClick={async () => {
                      setApprovingProposal(true);
                      try {
                        await onApproveProposal(pendingProposal.id);
                      } finally {
                        setApprovingProposal(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[11px] flex items-center gap-1"
                  >
                    <Check size={12} />
                    <span>{approvingProposal ? 'Applying...' : 'Approve & Apply Redesign'}</span>
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
              {pendingProposal.changes.map((ch, idx) => (
                <div key={idx} className="p-2 rounded bg-black/40 border border-white/10 text-[10px] font-mono">
                  <div className="text-amber-300 uppercase">{ch.area} · {ch.field}</div>
                  <div className="text-slate-400 line-through truncate">{ch.before}</div>
                  <div className="text-emerald-300 truncate">→ {ch.after}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Input Composer Bar */}
        <div className="p-3.5 md:p-4 border-t border-slate-800/80 bg-[#090D17]/95 space-y-2">
          {/* Active Attached Documents Preview */}
          {attachedDocs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {attachedDocs.map((doc) => (
                <span
                  key={doc.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-950/50 border border-cyan-500/30 text-[11px] font-mono text-cyan-200"
                >
                  <Paperclip size={11} />
                  <span className="truncate max-w-[180px]">{doc.title}</span>
                  <button
                    type="button"
                    onClick={() => setAttachedDocs((prev) => prev.filter((d) => d.id !== doc.id))}
                    className="text-slate-400 hover:text-rose-300"
                    aria-label="Remove attachment"
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.jsx,.py,.sql,.html,.css,.yml,.yaml"
            onChange={handleFileUpload}
            className="hidden"
          />

          <form onSubmit={handleSubmit} className="relative flex items-end gap-2">
            <button
              type="button"
              onClick={() => setShowDocPicker(!showDocPicker)}
              className={`p-2.5 rounded-xl border transition-colors shrink-0 ${
                showDocPicker || attachedDocs.length > 0
                  ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300'
                  : 'bg-[#07090F] border-slate-800 text-slate-400 hover:text-cyan-300'
              }`}
              title="Attach Knowledge Vault document or upload file for Document Q&A"
            >
              <Paperclip size={16} />
            </button>

            <div className="relative flex-1">
              <textarea
                ref={textareaRef}
                rows={1}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isBusy}
                placeholder="Transmit directive to SHEIKH AI (Enter to send, Shift+Enter for newline)..."
                className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/30 rounded-xl px-4 py-2.5 pr-24 text-sm text-slate-100 placeholder:text-slate-400 outline-hidden transition-all resize-none"
              />

              <div className="absolute right-2 bottom-1.5 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    audioService.playClick();
                    onToggleVoice();
                  }}
                  className={`p-2 rounded-lg transition-colors ${
                    isListening
                      ? 'bg-cyan-500 text-slate-950 animate-pulse'
                      : 'text-slate-400 hover:text-cyan-300 hover:bg-slate-800'
                  }`}
                  title={isListening ? 'Listening...' : 'Dictate with Voice'}
                >
                  <Mic size={16} />
                </button>

                {isBusy ? (
                  <button
                    type="button"
                    onClick={() => {
                      audioService.playDeactivate();
                      onStopGeneration();
                    }}
                    className="px-2.5 py-2 bg-rose-500/20 border border-rose-500/50 hover:bg-rose-500/30 text-rose-200 rounded-lg transition-all flex items-center gap-1 text-xs font-mono font-semibold"
                    title="Stop generation"
                  >
                    <Square size={12} fill="currentColor" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!inputText.trim()}
                    className="p-2 bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-40 disabled:pointer-events-none text-slate-950 rounded-lg transition-all font-semibold"
                    title="Send message"
                  >
                    <Send size={15} />
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
