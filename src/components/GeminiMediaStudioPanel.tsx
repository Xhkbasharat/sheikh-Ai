import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import type { UniversalWorkspaceLaunch } from '../types/database';

interface GeminiMediaStudioPanelProps {
  initialMode?: 'image' | 'video' | 'music';
  launchRequest?: UniversalWorkspaceLaunch | null;
  onResultReady?: (summary: string, title?: string) => void;
}

export const GeminiMediaStudioPanel: React.FC<GeminiMediaStudioPanelProps> = ({
  initialMode = 'image',
  launchRequest,
  onResultReady,
}) => {
  const [mode, setMode] = useState<'image' | 'video' | 'music'>(initialMode);
  const lastLaunchIdRef = useRef<string | null>(null);

  // Image Generation & Editing state
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgModel, setImgModel] = useState<'gemini-nano-banana-2.1' | 'gemini-3.1-flash-lite-image'>('gemini-nano-banana-2.1');
  const [imgAspect, setImgAspect] = useState('1:1');
  const [imgSize, setImgSize] = useState('1K');
  const [imgRefFile, setImgRefFile] = useState<File | null>(null);
  const [imgRefPreview, setImgRefPreview] = useState<string | null>(null);
  const [imgLoading, setImgLoading] = useState(false);
  const [imgResultUrl, setImgResultUrl] = useState<string | null>(null);
  const [imgResultText, setImgResultText] = useState('');
  const [imgError, setImgError] = useState<string | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);

  // Video Generation & Image Animation state
  const [vidPrompt, setVidPrompt] = useState('');
  const [vidAspect, setVidAspect] = useState<'16:9' | '9:16'>('16:9');
  const [vidDuration, setVidDuration] = useState<'5s' | '8s' | '10s'>('5s');
  const [vidRefFile, setVidRefFile] = useState<File | null>(null);
  const [vidRefPreview, setVidRefPreview] = useState<string | null>(null);
  const [vidLoading, setVidLoading] = useState(false);
  const [vidResultUrl, setVidResultUrl] = useState<string | null>(null);
  const [vidError, setVidError] = useState<string | null>(null);
  const vidInputRef = useRef<HTMLInputElement | null>(null);

  // Music Generation (Lyria) state
  const [musicPrompt, setMusicPrompt] = useState('');
  const [musicModel, setMusicModel] = useState<'clip' | 'pro'>('clip');
  const [musicRefFile, setMusicRefFile] = useState<File | null>(null);
  const [musicLoading, setMusicLoading] = useState(false);
  const [musicAudioUrl, setMusicAudioUrl] = useState<string | null>(null);
  const [musicLyrics, setMusicLyrics] = useState('');
  const [musicError, setMusicError] = useState<string | null>(null);
  const musicInputRef = useRef<HTMLInputElement | null>(null);

  const runImageGeneration = async (promptText: string, refFile: File | null = imgRefFile) => {
    const cleanPrompt = promptText.trim();
    if (!cleanPrompt) return;
    setImgLoading(true);
    setImgError(null);

    try {
      const formData = new FormData();
      formData.append('prompt', cleanPrompt);
      formData.append('model', imgModel);
      formData.append('aspectRatio', imgAspect);
      formData.append('imageSize', imgSize);
      if (refFile) formData.append('image', refFile);

      const res = await fetch('/api/gemini/image', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Image generation failed (${res.status})`);
      setImgResultUrl(data.imageUrl);
      setImgResultText(data.text || '');
      onResultReady?.(`Generated image for "${cleanPrompt}".`, cleanPrompt);
    } catch (err: any) {
      setImgError(err?.message || 'Unable to generate image.');
    } finally {
      setImgLoading(false);
    }
  };

  useEffect(() => {
    if (!launchRequest || launchRequest.workspace !== 'multimodal' || launchRequest.subMode !== 'gemini_media') {
      return;
    }
    if (lastLaunchIdRef.current === launchRequest.id) return;
    lastLaunchIdRef.current = launchRequest.id;

    setMode('image');
    const cleanPrompt = (launchRequest.prompt || '').trim();
    if (!cleanPrompt) return;
    setImgPrompt(cleanPrompt);

    const attachedImg = (launchRequest.attachments || [])
      .map((a) => a.file)
      .find((f): f is File => Boolean(f && /^image\//i.test(f.type)));
    if (attachedImg) {
      setImgRefFile(attachedImg);
      setImgRefPreview(URL.createObjectURL(attachedImg));
    }

    if (launchRequest.autoExecute !== false) {
      runImageGeneration(cleanPrompt, attachedImg || null);
    }
  }, [launchRequest?.id]);

  const handleGenerateImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imgPrompt.trim() || imgLoading) return;
    await runImageGeneration(imgPrompt, imgRefFile);
  };

  const handleGenerateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vidPrompt.trim() || vidLoading) return;
    setVidLoading(true);
    setVidError(null);

    try {
      const formData = new FormData();
      formData.append('prompt', vidPrompt.trim());
      formData.append('aspectRatio', vidAspect);
      formData.append('duration', vidDuration);
      if (vidRefFile) formData.append('image', vidRefFile);

      const res = await fetch('/api/gemini/video', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Video generation failed (${res.status})`);
      setVidResultUrl(data.videoDataUrl);
    } catch (err: any) {
      setVidError(err?.message || 'Unable to generate video.');
    } finally {
      setVidLoading(false);
    }
  };

  const handleGenerateMusic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!musicPrompt.trim() || musicLoading) return;
    setMusicLoading(true);
    setMusicError(null);

    try {
      const formData = new FormData();
      formData.append('prompt', musicPrompt.trim());
      formData.append('mode', musicModel);
      if (musicRefFile) formData.append('image', musicRefFile);

      const res = await fetch('/api/gemini/music', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Music generation failed (${res.status})`);
      setMusicAudioUrl(data.audioDataUrl);
      setMusicLyrics(data.lyrics || '');
    } catch (err: any) {
      setMusicError(err?.message || 'Unable to generate music.');
    } finally {
      setMusicLoading(false);
    }
  };

  return (
    <div className="titanium-panel rounded-2xl border border-slate-800/80 overflow-hidden">
      {/* Studio Mode Switcher */}
      <div className="p-3.5 border-b border-slate-800/80 bg-[#070B14]/90 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {[
            { id: 'image' as const, label: 'Image Create & Edit', icon: <ImageIcon size={14} /> },
            { id: 'video' as const, label: 'Video & Animate Photo', icon: <Film size={14} /> },
            { id: 'music' as const, label: 'Lyria Music Composer', icon: <Music size={14} /> },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                mode === tab.id
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 font-semibold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900 border border-transparent'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
        <span className="text-[11px] font-mono text-amber-300/90">
          Paid Gemini media models require a billing-enabled key in Settings &gt; Secrets
        </span>
      </div>

      {/* IMAGE CREATE & EDIT */}
      {mode === 'image' && (
        <form onSubmit={handleGenerateImage} className="p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 space-y-3">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400 mb-1.5">
                  Image Prompt or Edit Instruction
                </label>
                <textarea
                  rows={3}
                  value={imgPrompt}
                  onChange={(e) => setImgPrompt(e.target.value)}
                  placeholder="Describe the image to create, or upload a photo below and describe how to edit it..."
                  className="w-full bg-[#050811] border border-slate-700/80 focus:border-cyan-400 rounded-xl p-3 text-xs text-slate-100 placeholder:text-slate-500 outline-hidden"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-mono text-slate-400 mb-1">Model</label>
                  <select
                    value={imgModel}
                    onChange={(e) => setImgModel(e.target.value as any)}
                    className="w-full bg-[#050811] border border-slate-700 rounded-lg px-2 py-2 text-xs text-slate-200"
                  >
                    <option value="gemini-nano-banana-2.1">Nano Banana 2.1</option>
                    <option value="gemini-3.1-flash-lite-image">Flash Lite Image</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-slate-400 mb-1">Aspect</label>
                  <select
                    value={imgAspect}
                    onChange={(e) => setImgAspect(e.target.value)}
                    className="w-full bg-[#050811] border border-slate-700 rounded-lg px-2 py-2 text-xs text-slate-200"
                  >
                    {['1:1', '16:9', '9:16', '4:3', '3:4'].map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-slate-400 mb-1">Resolution</label>
                  <select
                    value={imgSize}
                    onChange={(e) => setImgSize(e.target.value)}
                    className="w-full bg-[#050811] border border-slate-700 rounded-lg px-2 py-2 text-xs text-slate-200"
                  >
                    <option value="1K">1K</option>
                    <option value="2K">2K</option>
                    <option value="4K">4K</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={imgInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setImgRefFile(f);
                    setImgRefPreview(f ? URL.createObjectURL(f) : null);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => imgInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#070B14] border border-slate-700 hover:border-cyan-400 text-xs text-slate-200"
                >
                  <UploadCloud size={14} className="text-cyan-400" />
                  <span>{imgRefFile ? `Edit: ${imgRefFile.name}` : 'Optional Source Image to Edit'}</span>
                </button>
                {imgRefFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setImgRefFile(null);
                      setImgRefPreview(null);
                    }}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-400"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {imgRefPreview && (
                <img src={imgRefPreview} alt="Source reference" className="h-24 rounded-xl border border-slate-800 object-cover" />
              )}

              <button
                type="submit"
                disabled={imgLoading || !imgPrompt.trim()}
                className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2"
              >
                {imgLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span>{imgRefFile ? 'Edit Image with Gemini' : 'Generate Image with Gemini'}</span>
              </button>

              {imgError && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200 flex items-start gap-2">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-400" />
                  <span>{imgError}</span>
                </div>
              )}
            </div>

            <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#050811] p-4 flex flex-col items-center justify-center min-h-[280px]">
              {imgResultUrl ? (
                <div className="space-y-3 w-full">
                  <img src={imgResultUrl} alt="Generated output" className="w-full max-h-[380px] object-contain rounded-xl border border-slate-800" />
                  {imgResultText && <p className="text-xs text-slate-400">{imgResultText}</p>}
                  <a
                    href={imgResultUrl}
                    download={`sheikh_ai_image_${Date.now()}.png`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400 text-xs text-slate-200"
                  >
                    <Download size={13} />
                    <span>Download PNG</span>
                  </a>
                </div>
              ) : (
                <div className="text-center text-xs text-slate-500 space-y-1">
                  <ImageIcon size={24} className="mx-auto text-slate-600" />
                  <div>Generated or edited image will appear here</div>
                </div>
              )}
            </div>
          </div>
        </form>
      )}

      {/* VIDEO GENERATION & ANIMATE PHOTO */}
      {mode === 'video' && (
        <form onSubmit={handleGenerateVideo} className="p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 space-y-3">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400 mb-1.5">
                  Video Scene or Photo Animation Prompt (gemini-omni-1.2-flash)
                </label>
                <textarea
                  rows={3}
                  value={vidPrompt}
                  onChange={(e) => setVidPrompt(e.target.value)}
                  placeholder="Describe the cinematic shot, or upload a starting photo below to animate it..."
                  className="w-full bg-[#050811] border border-slate-700/80 focus:border-cyan-400 rounded-xl p-3 text-xs text-slate-100 placeholder:text-slate-500 outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-mono text-slate-400 mb-1">Aspect Ratio</label>
                  <select
                    value={vidAspect}
                    onChange={(e) => setVidAspect(e.target.value as '16:9' | '9:16')}
                    className="w-full bg-[#050811] border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200"
                  >
                    <option value="16:9">16:9 Landscape</option>
                    <option value="9:16">9:16 Portrait</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-slate-400 mb-1">Duration</label>
                  <select
                    value={vidDuration}
                    onChange={(e) => setVidDuration(e.target.value as '5s' | '8s' | '10s')}
                    className="w-full bg-[#050811] border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200"
                  >
                    <option value="5s">5 seconds</option>
                    <option value="8s">8 seconds</option>
                    <option value="10s">10 seconds</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={vidInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setVidRefFile(f);
                    setVidRefPreview(f ? URL.createObjectURL(f) : null);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => vidInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#070B14] border border-slate-700 hover:border-cyan-400 text-xs text-slate-200"
                >
                  <UploadCloud size={14} className="text-cyan-400" />
                  <span>{vidRefFile ? `Starting Frame: ${vidRefFile.name}` : 'Upload Photo to Animate (Optional)'}</span>
                </button>
                {vidRefFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setVidRefFile(null);
                      setVidRefPreview(null);
                    }}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-400"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {vidRefPreview && (
                <img src={vidRefPreview} alt="Starting frame" className="h-24 rounded-xl border border-slate-800 object-cover" />
              )}

              <button
                type="submit"
                disabled={vidLoading || !vidPrompt.trim()}
                className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2"
              >
                {vidLoading ? <Loader2 size={14} className="animate-spin" /> : <Film size={14} />}
                <span>{vidRefFile ? 'Animate Photo into Video' : 'Generate Video from Text'}</span>
              </button>

              {vidError && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200 flex items-start gap-2">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-400" />
                  <span>{vidError}</span>
                </div>
              )}
            </div>

            <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#050811] p-4 flex flex-col items-center justify-center min-h-[280px]">
              {vidResultUrl ? (
                <div className="space-y-3 w-full">
                  <video src={vidResultUrl} controls className="w-full max-h-[380px] rounded-xl border border-slate-800" />
                  <a
                    href={vidResultUrl}
                    download={`sheikh_ai_video_${Date.now()}.mp4`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400 text-xs text-slate-200"
                  >
                    <Download size={13} />
                    <span>Download MP4</span>
                  </a>
                </div>
              ) : (
                <div className="text-center text-xs text-slate-500 space-y-1">
                  <Film size={24} className="mx-auto text-slate-600" />
                  <div>Generated video will play here</div>
                </div>
              )}
            </div>
          </div>
        </form>
      )}

      {/* MUSIC GENERATION (LYRIA) */}
      {mode === 'music' && (
        <form onSubmit={handleGenerateMusic} className="p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 space-y-3">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400 mb-1.5">
                  Music Style, Instruments & Mood Prompt
                </label>
                <textarea
                  rows={3}
                  value={musicPrompt}
                  onChange={(e) => setMusicPrompt(e.target.value)}
                  placeholder="e.g. Futuristic cyberpunk synthwave with deep sub-bass, shimmering arpeggios, and atmospheric pads at 112 BPM"
                  className="w-full bg-[#050811] border border-slate-700/80 focus:border-cyan-400 rounded-xl p-3 text-xs text-slate-100 placeholder:text-slate-500 outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMusicModel('clip')}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    musicModel === 'clip'
                      ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
                      : 'bg-[#050811] border-slate-800 text-slate-400'
                  }`}
                >
                  <div className="text-xs font-semibold">Lyria 3 Clip (30s)</div>
                  <div className="text-[10px] font-mono opacity-80">lyria-3-clip-preview</div>
                </button>
                <button
                  type="button"
                  onClick={() => setMusicModel('pro')}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    musicModel === 'pro'
                      ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
                      : 'bg-[#050811] border-slate-800 text-slate-400'
                  }`}
                >
                  <div className="text-xs font-semibold">Lyria 3 Pro (Full Track)</div>
                  <div className="text-[10px] font-mono opacity-80">lyria-3-pro-preview</div>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={musicInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => setMusicRefFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => musicInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#070B14] border border-slate-700 hover:border-cyan-400 text-xs text-slate-200"
                >
                  <UploadCloud size={14} className="text-cyan-400" />
                  <span>{musicRefFile ? `Inspired by: ${musicRefFile.name}` : 'Optional Visual Inspiration Image'}</span>
                </button>
                {musicRefFile && (
                  <button
                    type="button"
                    onClick={() => setMusicRefFile(null)}
                    className="p-2 text-slate-400 hover:text-rose-400"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={musicLoading || !musicPrompt.trim()}
                className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2"
              >
                {musicLoading ? <Loader2 size={14} className="animate-spin" /> : <Music size={14} />}
                <span>Compose Track with Lyria</span>
              </button>

              {musicError && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200 flex items-start gap-2">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-400" />
                  <span>{musicError}</span>
                </div>
              )}
            </div>

            <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#050811] p-4 flex flex-col justify-center min-h-[260px]">
              {musicAudioUrl ? (
                <div className="space-y-3 w-full">
                  <audio controls src={musicAudioUrl} className="w-full" />
                  {musicLyrics && (
                    <div className="rounded-xl bg-[#070C18] border border-slate-800 p-3 max-h-44 overflow-y-auto text-xs text-slate-300 whitespace-pre-wrap">
                      {musicLyrics}
                    </div>
                  )}
                  <a
                    href={musicAudioUrl}
                    download={`sheikh_lyria_${Date.now()}.mp3`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400 text-xs text-slate-200"
                  >
                    <Download size={13} />
                    <span>Download Audio</span>
                  </a>
                </div>
              ) : (
                <div className="text-center text-xs text-slate-500 space-y-1">
                  <Music size={24} className="mx-auto text-slate-600" />
                  <div>Composed audio track & lyrics will appear here</div>
                </div>
              )}
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
