import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Film,
  Globe,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Maximize2,
  Music,
  Pause,
  Play,
  RefreshCw,
  Search,
  Server,
  Square,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { mediaApi, type GeocodeResult, type MediaServiceStatus } from '../services/mediaApi';
import type {
  LiveWebSearchResponse,
  MediaAudioItem,
  MediaHubMode,
  MediaImageItem,
  MediaVideoItem,
  NavigationTab,
  UniversalWorkspaceLaunch,
} from '../types/database';

interface MediaCommandViewProps {
  launchRequest?: UniversalWorkspaceLaunch | null;
  onResultReady?: (summary: string, title?: string) => void;
  onNavigate?: (tab: NavigationTab) => void;
}

const MODE_TABS: Array<{ id: MediaHubMode; label: string; placeholder: string; quickQueries: string[] }> = [
  {
    id: 'images',
    label: 'Visual Gallery',
    placeholder: 'Search real photography & imagery (e.g., Kashmir, Dal Lake, Snow-covered mountains, Moon)...',
    quickQueries: ['Kashmir', 'Dal Lake', 'Snow-covered mountains', 'The Moon'],
  },
  {
    id: 'videos',
    label: 'Video Player',
    placeholder: 'Search real playable videos (e.g., space, ocean, Mars rover, rocket launch)...',
    quickQueries: ['space', 'Earth from space', 'rocket launch', 'ocean'],
  },
  {
    id: 'audio',
    label: 'Audio & Sound',
    placeholder: 'Search playable music & ambient soundscapes (e.g., relaxing piano, rain sounds, classical)...',
    quickQueries: ['relaxing ambient piano', 'calm rain sounds', 'classical piano', 'ambient synth'],
  },
  {
    id: 'web',
    label: 'Live Web Search',
    placeholder: 'Search the live internet with verified source citations...',
    quickQueries: ['latest AI breakthroughs', 'quantum computing news', 'space exploration updates', 'renewable energy 2026'],
  },
];

function formatDuration(sec?: number | null): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '--:--';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export const MediaCommandView: React.FC<MediaCommandViewProps> = ({
  launchRequest,
  onResultReady,
  onNavigate,
}) => {
  const [mode, setMode] = useState<MediaHubMode>('images');
  const [queryInput, setQueryInput] = useState('Kashmir');
  const [activeImageQuery, setActiveImageQuery] = useState<string>('');
  const [serviceStatus, setServiceStatus] = useState<MediaServiceStatus | null>(null);
  const [showProviderSetup, setShowProviderSetup] = useState(false);

  // Images State
  const [images, setImages] = useState<MediaImageItem[]>([]);
  const [loadedImageIds, setLoadedImageIds] = useState<Record<string, boolean>>({});
  const [imageNextOffset, setImageNextOffset] = useState<number | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [galleryToast, setGalleryToast] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [locationMap, setLocationMap] = useState<GeocodeResult | null>(null);
  const [showLocationMap, setShowLocationMap] = useState(true);
  const localAudioInputRef = useRef<HTMLInputElement | null>(null);
  const imagesRef = useRef<MediaImageItem[]>(images);
  const activeImageQueryRef = useRef<string>(activeImageQuery);
  const imageNextOffsetRef = useRef<number | null>(imageNextOffset);
  const lightboxIndexRef = useRef<number | null>(lightboxIndex);
  useEffect(() => { imagesRef.current = images; }, [images]);
  useEffect(() => { activeImageQueryRef.current = activeImageQuery; }, [activeImageQuery]);
  useEffect(() => { imageNextOffsetRef.current = imageNextOffset; }, [imageNextOffset]);
  useEffect(() => { lightboxIndexRef.current = lightboxIndex; }, [lightboxIndex]);

  // Fetch real Image Search Service connection status
  useEffect(() => {
    mediaApi
      .getStatus()
      .then((status) => setServiceStatus(status))
      .catch(() => {});
  }, []);

  // Automatically resolve geographic coordinates for location queries (e.g., "Kashmir", "Dal Lake") so both images and a visual map render together
  useEffect(() => {
    if (mode !== 'images' || !activeImageQuery.trim()) {
      setLocationMap(null);
      return;
    }
    let cancelled = false;
    mediaApi
      .geocodePlace(activeImageQuery.trim())
      .then((geo) => {
        if (!cancelled) {
          setLocationMap(geo.found ? geo : null);
          if (geo.found) setShowLocationMap(true);
        }
      })
      .catch(() => {
        if (!cancelled) setLocationMap(null);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, activeImageQuery]);

  // Videos State
  const [videos, setVideos] = useState<MediaVideoItem[]>([]);
  const [activeVideo, setActiveVideo] = useState<MediaVideoItem | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoPlaybackError, setVideoPlaybackError] = useState<string | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoVolume, setVideoVolume] = useState(0.85);
  const [videoMuted, setVideoMuted] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Audio State
  const [audioTracks, setAudioTracks] = useState<MediaAudioItem[]>([]);
  const [activeAudio, setActiveAudio] = useState<MediaAudioItem | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioPlaybackNotice, setAudioPlaybackNotice] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioTime, setAudioTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioVolume, setAudioVolume] = useState(0.85);
  const [audioMuted, setAudioMuted] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);

  // Live Web Search State
  const [webResult, setWebResult] = useState<LiveWebSearchResponse | null>(null);
  const [webLoading, setWebLoading] = useState(false);
  const [webError, setWebError] = useState<string | null>(null);

  const lastLaunchIdRef = useRef<string | null>(null);
  const onResultReadyRef = useRef(onResultReady);
  useEffect(() => {
    onResultReadyRef.current = onResultReady;
  }, [onResultReady]);

  // Execute Image Search
  const runImageSearch = useCallback(async (searchQuery: string, offset = 0, append = false) => {
    const clean = searchQuery.trim();
    if (!clean) return;
    setImageLoading(true);
    setImageError(null);
    setGalleryToast(null);
    setActiveImageQuery(clean);
    try {
      const data = await mediaApi.searchImages(clean, offset, 12);
      setImages((prev) => {
        if (!append) {
          setLoadedImageIds({});
          return data.items;
        }
        const seen = new Set(prev.map((item) => item.fullUrl));
        return [...prev, ...data.items.filter((item) => !seen.has(item.fullUrl))];
      });
      setImageNextOffset(typeof data.nextOffset === 'number' ? data.nextOffset : null);
      if (!append) {
        onResultReadyRef.current?.(
          `Displayed ${data.items.length} real images for "${clean}" (${data.sourcesChecked.join(', ') || 'Public Media'}).`,
          clean
        );
      } else {
        setGalleryToast(`Loaded ${data.items.length} more images for "${clean}".`);
      }
    } catch (err: any) {
      setImageError(err?.message || 'Unable to load images right now.');
    } finally {
      setImageLoading(false);
    }
  }, []);

  // Execute Video Search
  const runVideoSearch = useCallback(async (searchQuery: string) => {
    const clean = searchQuery.trim();
    if (!clean) return;
    setVideoLoading(true);
    setVideoError(null);
    setVideoPlaybackError(null);
    try {
      const data = await mediaApi.searchVideos(clean, 0, 8);
      setVideos(data.items);
      if (data.items.length > 0) {
        setActiveVideo(data.items[0]);
      } else {
        setActiveVideo(null);
      }
      onResultReadyRef.current?.(
        `Found ${data.items.length} playable video streams for "${clean}".`,
        `Videos: ${clean}`
      );
    } catch (err: any) {
      setVideoError(err?.message || 'Unable to search playable videos right now.');
    } finally {
      setVideoLoading(false);
    }
  }, []);

  // Execute Audio Search
  const runAudioSearch = useCallback(async (searchQuery: string, attemptAutoPlay = false) => {
    const clean = searchQuery.trim();
    if (!clean) return;
    setAudioLoading(true);
    setAudioError(null);
    setAudioPlaybackNotice(null);
    try {
      const data = await mediaApi.searchAudio(clean);
      setAudioTracks(data.items);
      if (data.items.length > 0) {
        const first = data.items[0];
        setActiveAudio(first);
        if (attemptAutoPlay) {
          setTimeout(() => {
            const el = audioRef.current;
            if (!el) return;
            el.play().catch(() => {
              setAudioPlaying(false);
              setAudioPlaybackNotice('Browser autoplay policy paused automatic audio start. Click Play below to start listening.');
            });
          }, 120);
        }
      } else {
        setActiveAudio(null);
      }
      onResultReadyRef.current?.(
        `Loaded ${data.items.length} playable audio tracks for "${clean}".`,
        `Audio: ${clean}`
      );
    } catch (err: any) {
      setAudioError(err?.message || 'Unable to search playable audio right now.');
    } finally {
      setAudioLoading(false);
    }
  }, []);

  // Execute Live Internet Search
  const runWebSearch = useCallback(async (searchQuery: string) => {
    const clean = searchQuery.trim();
    if (!clean) return;
    setWebLoading(true);
    setWebError(null);
    try {
      const data = await mediaApi.liveWebSearch(clean);
      setWebResult(data);
      onResultReadyRef.current?.(
        data.summary.slice(0, 320),
        `Live Web: ${clean}`
      );
    } catch (err: any) {
      setWebError(err?.message || 'Live internet search is currently unavailable.');
    } finally {
      setWebLoading(false);
    }
  }, []);

  // Helper to trigger real image download
  const triggerImageDownload = useCallback((item: MediaImageItem) => {
    if (item.downloadAllowed === false) {
      setGalleryToast(`Direct proxy download is restricted for ${item.sourceName}; use Open Original to save.`);
      return;
    }
    const a = document.createElement('a');
    a.href = mediaApi.getDownloadUrl(item.fullUrl, `${item.title.slice(0, 48).replace(/[^a-zA-Z0-9-_]+/g, '_')}.jpg`);
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setGalleryToast(`Downloading "${item.title}"...`);
  }, []);

  // Handle Universal Command Launch Requests & Follow-Up Gallery Actions
  useEffect(() => {
    if (!launchRequest || launchRequest.workspace !== 'media_hub') return;
    if (lastLaunchIdRef.current === launchRequest.id) return;
    lastLaunchIdRef.current = launchRequest.id;

    const requestedMode = (launchRequest.subMode as MediaHubMode) || 'images';
    const validMode: MediaHubMode = ['images', 'videos', 'audio', 'web'].includes(requestedMode)
      ? requestedMode
      : 'images';
    const params = (launchRequest.extractedParams || {}) as Record<string, unknown>;
    const galleryAction = typeof params.galleryAction === 'string' ? params.galleryAction : 'search';
    const q = String(params.query || launchRequest.prompt || '').trim();
    setMode(validMode);

    if (validMode === 'images' && galleryAction === 'load_more') {
      const targetQuery = activeImageQueryRef.current || q || 'Kashmir';
      const nextOff = imageNextOffsetRef.current ?? imagesRef.current.length;
      setQueryInput(targetQuery);
      runImageSearch(targetQuery, nextOff, imagesRef.current.length > 0);
      return;
    }

    if (validMode === 'images' && galleryAction === 'open_index') {
      const idx = typeof params.imageIndex === 'number' ? params.imageIndex : 0;
      const currentImgs = imagesRef.current;
      if (currentImgs.length > 0) {
        const clamped = Math.max(0, Math.min(currentImgs.length - 1, idx));
        setLightboxIndex(clamped);
        setGalleryToast(`Opened image #${clamped + 1} in fullscreen.`);
      } else {
        setGalleryToast('Search for images first, then ask to open any image by number.');
      }
      return;
    }

    if (validMode === 'images' && (galleryAction === 'download_current' || galleryAction === 'download_index')) {
      const currentImgs = imagesRef.current;
      const requestedIdx =
        galleryAction === 'download_index' && typeof params.imageIndex === 'number'
          ? params.imageIndex
          : lightboxIndexRef.current ?? 0;
      const targetItem = currentImgs[Math.max(0, Math.min(currentImgs.length - 1, requestedIdx))];
      if (targetItem) {
        triggerImageDownload(targetItem);
      } else {
        setGalleryToast('No image is currently loaded to download.');
      }
      return;
    }

    if (q) setQueryInput(q);

    if (launchRequest.autoExecute && q) {
      if (validMode === 'images') runImageSearch(q, 0, false);
      else if (validMode === 'videos') runVideoSearch(q);
      else if (validMode === 'audio') runAudioSearch(q, true);
      else if (validMode === 'web') runWebSearch(q);
    }
  }, [launchRequest, runImageSearch, runVideoSearch, runAudioSearch, runWebSearch, triggerImageDownload]);

  // Initial default load if opened manually without a launch request
  useEffect(() => {
    if (launchRequest?.workspace === 'media_hub') return;
    if (mode === 'images' && images.length === 0 && !imageLoading && !imageError) {
      runImageSearch('Kashmir', 0, false);
    }
  }, [launchRequest, mode, images.length, imageLoading, imageError, runImageSearch]);

  // Lightbox keyboard shortcuts
  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null);
      if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % Math.max(1, images.length)));
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + Math.max(1, images.length)) % Math.max(1, images.length)
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIndex, images.length]);

  // Sync video volume & mute
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = videoVolume;
      videoRef.current.muted = videoMuted;
    }
  }, [videoVolume, videoMuted, activeVideo]);

  // Sync audio volume & mute
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = audioVolume;
      audioRef.current.muted = audioMuted;
    }
  }, [audioVolume, audioMuted, activeAudio]);

  // Connect Web Audio AnalyserNode when possible for real-time frequency visualizer
  const ensureAudioAnalyser = useCallback(() => {
    const audioEl = audioRef.current;
    if (!audioEl || mediaSourceRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = audioCtxRef.current || new AudioCtx();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.82;
      const src = ctx.createMediaElementSource(audioEl);
      src.connect(analyser);
      analyser.connect(ctx.destination);
      analyserRef.current = analyser;
      mediaSourceRef.current = src;
    } catch {
      // Cross-origin audio streams without ACAO still play cleanly via <audio>; visualizer will show live active state honestly.
    }
  }, []);

  // Reactive 60fps Audio Visualizer Canvas (strictly reflects real playing state)
  useEffect(() => {
    const canvas = audioCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const freqBins = new Uint8Array(64);
    const reducedMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderFrame = (timeMs: number) => {
      rafId = window.requestAnimationFrame(renderFrame);
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      const audioEl = audioRef.current;
      const actuallyPlaying = Boolean(audioPlaying && audioEl && !audioEl.paused && !audioEl.ended);
      const barCount = 44;
      const gap = 3;
      const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);

      let hasLiveAnalyserData = false;
      if (actuallyPlaying && analyserRef.current) {
        analyserRef.current.getByteFrequencyData(freqBins);
        for (let i = 0; i < 32; i++) {
          if (freqBins[i] > 2) {
            hasLiveAnalyserData = true;
            break;
          }
        }
      }

      const t = timeMs * 0.004;
      for (let i = 0; i < barCount; i++) {
        let energy = 0.05;
        if (actuallyPlaying) {
          if (hasLiveAnalyserData) {
            const binIdx = Math.floor((i / barCount) * 44);
            energy = Math.max(0.08, freqBins[binIdx] / 255);
          } else if (!reducedMotion) {
            // Honest playback indicator when remote stream omits CORS headers for Web Audio FFT inspection
            const envelope = Math.sin(((i + 1) / (barCount + 1)) * Math.PI);
            const harmonic =
              0.5 +
              0.3 * Math.sin(t * 2.1 + i * 0.42) +
              0.2 * Math.cos(t * 3.4 - i * 0.25);
            energy = Math.max(0.1, envelope * harmonic * (audioMuted ? 0.12 : Math.max(0.25, audioVolume)));
          } else {
            energy = 0.35 * Math.sin(((i + 1) / (barCount + 1)) * Math.PI);
          }
        }

        const barH = Math.max(4, energy * (height - 10));
        const x = i * (barWidth + gap);
        const y = height - barH;

        const grad = ctx.createLinearGradient(0, y, 0, height);
        if (actuallyPlaying) {
          grad.addColorStop(0, '#38bdf8');
          grad.addColorStop(0.55, '#3b82f6');
          grad.addColorStop(1, '#8b5cf6');
        } else {
          grad.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
          grad.addColorStop(1, 'rgba(59, 130, 246, 0.12)');
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, 3);
        ctx.fill();
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [audioPlaying, audioMuted, audioVolume]);

  // Cleanup AudioContext on unmount
  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = queryInput.trim();
    if (!q) return;
    if (mode === 'images') runImageSearch(q, 0, false);
    else if (mode === 'videos') runVideoSearch(q);
    else if (mode === 'audio') runAudioSearch(q, false);
    else if (mode === 'web') runWebSearch(q);
  };

  const handleQuickQuery = (q: string) => {
    setQueryInput(q);
    if (mode === 'images') runImageSearch(q, 0, false);
    else if (mode === 'videos') runVideoSearch(q);
    else if (mode === 'audio') runAudioSearch(q, true);
    else if (mode === 'web') runWebSearch(q);
  };

  const handleToggleVideoPlay = () => {
    const el = videoRef.current;
    if (!el) return;
    setVideoPlaybackError(null);
    if (el.paused) {
      el.play().catch(() => {
        setVideoPlaybackError('Video playback was blocked or the format is unsupported in this browser.');
      });
    } else {
      el.pause();
    }
  };

  const handleSelectAudioTrack = (track: MediaAudioItem) => {
    setActiveAudio(track);
    setAudioPlaybackNotice(null);
    setAudioTime(0);
    setAudioDuration(track.durationSec || 0);
    setTimeout(() => {
      const el = audioRef.current;
      if (!el) return;
      ensureAudioAnalyser();
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      el.play().catch(() => {
        setAudioPlaying(false);
        setAudioPlaybackNotice('Click Play to start this audio stream.');
      });
    }, 60);
  };

  const handleToggleAudioPlay = () => {
    const el = audioRef.current;
    if (!el) return;
    setAudioPlaybackNotice(null);
    if (el.paused) {
      ensureAudioAnalyser();
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      el.play().catch(() => {
        setAudioPlaying(false);
        setAudioPlaybackNotice('Audio stream could not start. Try another track or open the original source.');
      });
    } else {
      el.pause();
    }
  };

  const handleStopAudio = () => {
    const el = audioRef.current;
    if (!el) return;
    el.pause();
    el.currentTime = 0;
    setAudioTime(0);
    setAudioPlaying(false);
  };

  const activeModeMeta = MODE_TABS.find((t) => t.id === mode) || MODE_TABS[0];
  const activeLightboxItem = lightboxIndex !== null ? images[lightboxIndex] || null : null;

  return (
    <div className="space-y-5 pb-10">
      {/* Header & Mode Navigation */}
      <div className="rounded-2xl bg-[#040c1f]/95 border border-sky-400/20 p-4 sm:p-5 shadow-[0_24px_64px_-24px_rgba(2,8,24,0.92)]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-lg sm:text-xl font-semibold text-slate-50 tracking-tight">
              Media &amp; Live Search Command
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Real visual photography, playable video streams, reactive audio playback, and live grounded internet search.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {MODE_TABS.map((tab) => {
              const isActive = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-sky-400/18 border border-sky-400/45 text-sky-200'
                      : 'bg-[#07152e] hover:bg-[#0c1f42] border border-sky-400/12 text-slate-300 hover:text-white'
                  }`}
                >
                  {tab.id === 'images' && <ImageIcon size={14} />}
                  {tab.id === 'videos' && <Film size={14} />}
                  {tab.id === 'audio' && <Music size={14} />}
                  {tab.id === 'web' && <Globe size={14} />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Unified Search Input */}
        <form onSubmit={handleSubmit} className="mt-4 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sky-400/80" />
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder={activeModeMeta.placeholder}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#071329] border border-sky-400/20 focus:border-sky-400/55 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>
          <button
            type="submit"
            disabled={imageLoading || videoLoading || audioLoading || webLoading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-60 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            {imageLoading || videoLoading || audioLoading || webLoading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Search size={14} />
            )}
            <span>Search</span>
          </button>
        </form>

        {/* Quick Topic Triggers & Service Status Toggle */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[11px] text-slate-500 shrink-0">Try:</span>
            {activeModeMeta.quickQueries.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleQuickQuery(q)}
                className="px-2.5 py-1 rounded-lg bg-[#081733] hover:bg-[#0d244d] border border-sky-400/14 hover:border-sky-400/35 text-[11px] text-slate-300 hover:text-sky-200 transition-colors whitespace-nowrap shrink-0"
              >
                {q}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowProviderSetup((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#07152e] hover:bg-[#0c2146] border border-cyan-400/20 text-[11px] text-cyan-200/90 transition-colors shrink-0"
          >
            <Server size={12} className="text-cyan-400" />
            <span>
              {serviceStatus
                ? `${serviceStatus.activeCount} Image APIs Connected`
                : 'Image Search Providers'}
            </span>
          </button>
        </div>

        {/* Collapsible Honest Media & Search Service Status */}
        {showProviderSetup && serviceStatus && (
          <div className="mt-3 p-3.5 rounded-xl bg-[#030a18] border border-cyan-400/20 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-cyan-200">
                  Visual &amp; Search Service Connection Status
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Wikimedia Commons and NASA Image Library work out of the box with no external API keys required, alongside Gemini Google Search grounding.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProviderSetup(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
                aria-label="Close provider status"
              >
                <X size={14} />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {serviceStatus.providers.map((p) => (
                <div
                  key={p.id}
                  className="p-2.5 rounded-xl bg-[#061226] border border-sky-400/14 flex flex-col justify-between gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-100 truncate">{p.name}</span>
                    <span
                      className={`text-[10px] font-mono shrink-0 uppercase ${
                        p.status === 'connected'
                          ? 'text-cyan-300'
                          : p.status === 'unavailable' || p.status === 'missing'
                          ? 'text-amber-300'
                          : 'text-slate-400'
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 line-clamp-2">{p.description}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* MODE 1: REAL IMAGE GALLERY */}
      {mode === 'images' && (
        <section className="space-y-4">
          {/* Active Query & Follow-up Hint Strip */}
          {activeImageQuery && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
              <div className="text-slate-300">
                Showing real imagery for <span className="font-semibold text-cyan-200">&ldquo;{activeImageQuery}&rdquo;</span>
                {images.length > 0 && (
                  <span className="text-slate-500 ml-2 font-mono text-[11px] tabular-nums">
                    ({images.length} loaded)
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-400">
                <span>Try saying &ldquo;Open the third image&rdquo; or &ldquo;Show me more&rdquo;</span>
                {locationMap?.found && (
                  <button
                    type="button"
                    onClick={() => setShowLocationMap((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/35 text-violet-200 transition-colors"
                  >
                    <MapPin size={11} />
                    <span>{showLocationMap ? 'Hide Map' : 'Show Map'}</span>
                  </button>
                )}
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('maps_explorer')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/12 hover:bg-cyan-500/22 border border-cyan-400/30 text-cyan-200 transition-colors"
                  >
                    <MapPin size={11} />
                    <span>Full Maps Explorer</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Integrated Visual Map Panel (automatically shown alongside real photography for geographic locations like Kashmir) */}
          {locationMap?.found && showLocationMap && typeof locationMap.lat === 'number' && typeof locationMap.lon === 'number' && (
            <div className="rounded-2xl overflow-hidden bg-[#040c1f]/95 border border-cyan-400/25 shadow-[0_12px_36px_-14px_rgba(0,240,255,0.22)]">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-cyan-400/15 bg-[#06132c]/90">
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin size={14} className="text-cyan-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {locationMap.displayName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {locationMap.lat.toFixed(4)}° N, {locationMap.lon.toFixed(4)}° E
                    </div>
                  </div>
                </div>
                <a
                  href={`https://www.openstreetmap.org/?mlat=${locationMap.lat}&mlon=${locationMap.lon}#map=9/${locationMap.lat}/${locationMap.lon}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200"
                >
                  <ExternalLink size={11} />
                  <span>OpenStreetMap</span>
                </a>
              </div>
              <div className="w-full h-48 sm:h-56 bg-[#020817]">
                <iframe
                  title={`Visual map of ${locationMap.displayName || activeImageQuery}`}
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${(locationMap.bbox || [locationMap.lon - 0.8, locationMap.lat - 0.6, locationMap.lon + 0.8, locationMap.lat + 0.6]).join('%2C')}&layer=mapnik&marker=${locationMap.lat}%2C${locationMap.lon}`}
                  className="w-full h-full border-0 opacity-90"
                  loading="lazy"
                />
              </div>
            </div>
          )}

          {galleryToast && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-cyan-500/12 border border-cyan-400/30 text-xs text-cyan-100">
              <span>{galleryToast}</span>
              <button
                type="button"
                onClick={() => setGalleryToast(null)}
                className="text-cyan-300 hover:text-white"
                aria-label="Dismiss notice"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {imageError && (
            <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-rose-950/35 border border-rose-400/30 text-xs text-rose-200">
              <div className="flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0 text-rose-400" />
                <span>{imageError}</span>
              </div>
              <button
                type="button"
                onClick={() => runImageSearch(queryInput, 0, false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 shrink-0"
              >
                <RefreshCw size={12} />
                <span>Retry</span>
              </button>
            </div>
          )}

          {imageLoading && images.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="aspect-[4/3] rounded-2xl bg-[#07152e]/80 border border-cyan-400/14 animate-pulse"
                />
              ))}
            </div>
          ) : images.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#040c1f]/90 border border-sky-400/16 text-center">
              <ImageIcon size={28} className="mx-auto text-sky-400/60 mb-2" />
              <p className="text-sm text-slate-200">No images matched that query.</p>
              <p className="text-xs text-slate-400 mt-1">Try a broader visual subject like Kashmir, Dal Lake, or The Moon.</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                {images.map((item, idx) => {
                  const isLoaded = Boolean(loadedImageIds[item.id]);
                  return (
                    <article
                      key={item.id}
                      className="group rounded-2xl overflow-hidden bg-[#051026]/95 border border-cyan-400/18 hover:border-cyan-400/50 transition-all duration-200 shadow-[0_14px_38px_-16px_rgba(2,8,24,0.9)] flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => setLightboxIndex(idx)}
                        className="relative aspect-[4/3] w-full overflow-hidden bg-[#020817] text-left"
                        aria-label={`Open image ${idx + 1}: ${item.title}`}
                      >
                        {!isLoaded && (
                          <div className="absolute inset-0 bg-[#07152e] animate-pulse" aria-hidden="true" />
                        )}
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          loading={idx < 8 ? 'eager' : 'lazy'}
                          referrerPolicy="no-referrer"
                          onLoad={() =>
                            setLoadedImageIds((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: true }))
                          }
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (item.fullUrl && img.src !== item.fullUrl) {
                              img.src = item.fullUrl;
                            } else {
                              setLoadedImageIds((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: true }));
                            }
                          }}
                          className={`w-full h-full object-cover group-hover:scale-[1.04] transition-all duration-500 ${
                            isLoaded ? 'opacity-100' : 'opacity-0'
                          }`}
                        />
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-[#020817]/80 border border-cyan-400/25 text-[10px] font-mono text-cyan-200 tabular-nums">
                          #{idx + 1}
                        </span>
                        <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#020817]/90 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-end p-2.5">
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#040d21]/92 border border-cyan-400/35 text-[11px] text-cyan-200">
                            <Maximize2 size={11} />
                            <span>Fullscreen</span>
                          </span>
                        </div>
                      </button>

                      <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-medium text-slate-100 line-clamp-1" title={item.title}>
                            {item.title}
                          </h3>
                          <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
                            {item.sourceName} · {item.attribution}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-sky-400/10">
                          <a
                            href={item.sourcePageUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200"
                          >
                            <ExternalLink size={11} />
                            <span>Original</span>
                          </a>
                          {item.downloadAllowed !== false && (
                            <button
                              type="button"
                              onClick={() => triggerImageDownload(item)}
                              className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-cyan-200"
                            >
                              <Download size={11} />
                              <span>Download</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {imageNextOffset !== null && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={imageLoading}
                    onClick={() => runImageSearch(queryInput, imageNextOffset, true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#071630] hover:bg-[#0d254f] border border-sky-400/25 hover:border-sky-400/50 text-xs font-medium text-sky-200 transition-colors"
                  >
                    {imageLoading ? <Loader2 size={14} className="animate-spin" /> : null}
                    <span>Load Next Results</span>
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* MODE 2: REAL VIDEO SEARCH & PLAYBACK */}
      {mode === 'videos' && (
        <section className="space-y-4">
          {videoError && (
            <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-rose-950/35 border border-rose-400/30 text-xs text-rose-200">
              <div className="flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0 text-rose-400" />
                <span>{videoError}</span>
              </div>
              <button
                type="button"
                onClick={() => runVideoSearch(queryInput)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 shrink-0"
              >
                <RefreshCw size={12} />
                <span>Retry</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Main Video Player Stage */}
            <div className="lg:col-span-2 rounded-2xl bg-[#040c1f]/95 border border-sky-400/20 overflow-hidden flex flex-col">
              {activeVideo ? (
                <>
                  <div className="relative aspect-video bg-black flex items-center justify-center">
                    <video
                      ref={videoRef}
                      key={activeVideo.streamUrl}
                      src={activeVideo.streamUrl}
                      poster={activeVideo.thumbnailUrl}
                      playsInline
                      preload="metadata"
                      onPlay={() => {
                        setVideoPlaying(true);
                        setVideoPlaybackError(null);
                      }}
                      onPause={() => setVideoPlaying(false)}
                      onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime)}
                      onLoadedMetadata={(e) => setVideoDuration(e.currentTarget.duration || activeVideo.durationSec || 0)}
                      onError={() => {
                        setVideoPlaying(false);
                        setVideoPlaybackError(
                          'This stream format could not be decoded directly in your browser. Try another video card or open the original source.'
                        );
                      }}
                      className="w-full h-full object-contain"
                    />
                  </div>

                  {/* Custom Video Control Deck */}
                  <div className="p-4 space-y-3 border-t border-sky-400/14">
                    {videoPlaybackError && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-400/30 text-xs text-amber-200">
                        <span>{videoPlaybackError}</span>
                        <a
                          href={activeVideo.sourcePageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sky-300 hover:underline shrink-0"
                        >
                          Open Source
                        </a>
                      </div>
                    )}

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={handleToggleVideoPlay}
                        className="p-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 transition-colors shrink-0"
                        aria-label={videoPlaying ? 'Pause video' : 'Play video'}
                      >
                        {videoPlaying ? <Pause size={15} /> : <Play size={15} />}
                      </button>

                      <span className="text-[11px] font-mono text-sky-200 tabular-nums shrink-0">
                        {formatDuration(videoTime)}
                      </span>

                      <input
                        type="range"
                        min={0}
                        max={videoDuration || 100}
                        step={0.1}
                        value={Math.min(videoTime, videoDuration || 100)}
                        onChange={(e) => {
                          const t = Number(e.target.value);
                          setVideoTime(t);
                          if (videoRef.current) videoRef.current.currentTime = t;
                        }}
                        aria-label="Seek video timeline"
                        className="flex-1 accent-sky-400 cursor-pointer"
                      />

                      <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                        {formatDuration(videoDuration)}
                      </span>

                      <button
                        type="button"
                        onClick={() => setVideoMuted((m) => !m)}
                        className="p-2 rounded-lg text-slate-300 hover:text-sky-200 hover:bg-sky-400/10"
                        aria-label={videoMuted ? 'Unmute video' : 'Mute video'}
                      >
                        {videoMuted || videoVolume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
                      </button>

                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={videoMuted ? 0 : videoVolume}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setVideoVolume(v);
                          if (v > 0 && videoMuted) setVideoMuted(false);
                        }}
                        aria-label="Video volume"
                        className="w-16 sm:w-20 accent-sky-400 cursor-pointer hidden sm:block"
                      />

                      <button
                        type="button"
                        onClick={() => videoRef.current?.requestFullscreen?.().catch(() => {})}
                        className="p-2 rounded-lg text-slate-300 hover:text-sky-200 hover:bg-sky-400/10"
                        title="Fullscreen"
                        aria-label="Fullscreen video"
                      >
                        <Maximize2 size={15} />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-sky-400/10">
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-slate-100 truncate">{activeVideo.title}</h2>
                        <p className="text-xs text-slate-400 truncate">
                          {activeVideo.sourceName} · {activeVideo.attribution}
                        </p>
                      </div>
                      <a
                        href={activeVideo.sourcePageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#081733] border border-sky-400/20 text-xs text-sky-300 hover:text-sky-200 shrink-0"
                      >
                        <ExternalLink size={12} />
                        <span>Source Page</span>
                      </a>
                    </div>
                  </div>
                </>
              ) : (
                <div className="aspect-video flex flex-col items-center justify-center p-8 text-center">
                  {videoLoading ? (
                    <Loader2 size={28} className="text-sky-400 animate-spin mb-2" />
                  ) : (
                    <Film size={28} className="text-sky-400/60 mb-2" />
                  )}
                  <p className="text-sm text-slate-200">
                    {videoLoading ? 'Resolving playable video streams...' : 'Search to load playable public video streams.'}
                  </p>
                </div>
              )}
            </div>

            {/* Video Playlist Column + AI Video Generation Clarifier */}
            <div className="rounded-2xl bg-[#040c1f]/95 border border-sky-400/20 p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-sky-200">Playable Streams</h3>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">{videos.length} found</span>
                </div>

                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                  {videos.map((v) => {
                    const selected = activeVideo?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setActiveVideo(v);
                          setVideoPlaybackError(null);
                          setVideoTime(0);
                          setVideoPlaying(false);
                        }}
                        className={`w-full flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                          selected
                            ? 'bg-sky-400/15 border-sky-400/45'
                            : 'bg-[#07152e] hover:bg-[#0c1f42] border-sky-400/12'
                        }`}
                      >
                        <div className="w-16 h-11 rounded-lg bg-[#020817] overflow-hidden shrink-0 flex items-center justify-center">
                          {v.thumbnailUrl ? (
                            <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                          ) : (
                            <Film size={16} className="text-sky-400/60" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-slate-100 line-clamp-1">{v.title}</div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                            <span className="truncate">{v.sourceName}</span>
                            {v.durationSec ? (
                              <>
                                <span>·</span>
                                <span className="font-mono tabular-nums">{formatDuration(v.durationSec)}</span>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                  {!videoLoading && videos.length === 0 && (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      No playable videos loaded yet. Try searching &ldquo;space&rdquo; or &ldquo;rocket launch&rdquo;.
                    </p>
                  )}
                </div>
              </div>

              {onNavigate && (
                <div className="pt-3 border-t border-sky-400/14">
                  <p className="text-[11px] text-slate-400 mb-2">
                    Want to generate a brand-new AI video instead of playing existing footage?
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('creative_lab')}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/35 text-xs font-medium text-violet-200 transition-colors"
                  >
                    <Wand2 size={13} />
                    <span>Open AI Video Studio</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* MODE 3: REAL AUDIO PLAYBACK & REACTIVE VISUALIZER */}
      {mode === 'audio' && (
        <section className="space-y-4">
          {audioError && (
            <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-rose-950/35 border border-rose-400/30 text-xs text-rose-200">
              <div className="flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0 text-rose-400" />
                <span>{audioError}</span>
              </div>
              <button
                type="button"
                onClick={() => runAudioSearch(queryInput, false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 shrink-0"
              >
                <RefreshCw size={12} />
                <span>Retry</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Active Audio Deck & Real Visualizer */}
            <div className="lg:col-span-2 rounded-2xl bg-[#040c1f]/95 border border-sky-400/20 p-5 flex flex-col justify-between gap-5">
              <audio
                ref={audioRef}
                key={activeAudio?.streamUrl || 'empty-audio'}
                src={activeAudio?.streamUrl}
                crossOrigin="anonymous"
                preload="metadata"
                onPlay={() => {
                  setAudioPlaying(true);
                  setAudioPlaybackNotice(null);
                }}
                onPause={() => setAudioPlaying(false)}
                onEnded={() => setAudioPlaying(false)}
                onTimeUpdate={(e) => setAudioTime(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => setAudioDuration(e.currentTarget.duration || activeAudio?.durationSec || 0)}
                onError={() => {
                  setAudioPlaying(false);
                  setAudioPlaybackNotice(
                    'This remote audio file could not be streamed directly. Select another track below or open its source.'
                  );
                }}
              />

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <div className="w-20 h-20 rounded-2xl bg-[#07152e] border border-sky-400/25 overflow-hidden shrink-0 flex items-center justify-center">
                  {activeAudio?.artworkUrl ? (
                    <img src={activeAudio.artworkUrl} alt={activeAudio.title} className="w-full h-full object-cover" />
                  ) : (
                    <Music size={28} className="text-sky-400" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-sky-300/80">
                    {audioPlaying ? 'Now Playing' : activeAudio ? 'Ready to Play' : 'Audio Deck Standby'}
                  </div>
                  <h2 className="text-base sm:text-lg font-semibold text-slate-50 truncate mt-0.5">
                    {activeAudio?.title || 'Select or search an audio track'}
                  </h2>
                  <p className="text-xs text-slate-400 truncate mt-0.5">
                    {activeAudio
                      ? `${activeAudio.artist || activeAudio.attribution} · ${activeAudio.sourceName}`
                      : 'Search relaxing rain, ambient piano, classical, or soundscapes'}
                  </p>
                </div>

                {activeAudio && (
                  <a
                    href={activeAudio.sourcePageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#07152e] border border-sky-400/20 text-xs text-sky-300 hover:text-sky-200 shrink-0"
                  >
                    <ExternalLink size={12} />
                    <span>Source</span>
                  </a>
                )}
              </div>

              {/* Reactive Canvas Visualizer */}
              <div className="rounded-xl bg-[#020817] border border-sky-400/16 p-3">
                <canvas
                  ref={audioCanvasRef}
                  width={680}
                  height={110}
                  className="w-full h-[100px] block"
                />
              </div>

              {audioPlaybackNotice && (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-amber-500/12 border border-amber-400/30 text-xs text-amber-200">
                  <span>{audioPlaybackNotice}</span>
                  {activeAudio && !audioPlaying && (
                    <button
                      type="button"
                      onClick={handleToggleAudioPlay}
                      className="px-3 py-1 rounded-lg bg-sky-400 text-slate-950 font-semibold shrink-0"
                    >
                      Play Now
                    </button>
                  )}
                </div>
              )}

              {/* Transport Controls */}
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-mono text-sky-200 tabular-nums shrink-0">
                    {formatDuration(audioTime)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={audioDuration || 100}
                    step={0.1}
                    disabled={!activeAudio}
                    value={Math.min(audioTime, audioDuration || 100)}
                    onChange={(e) => {
                      const t = Number(e.target.value);
                      setAudioTime(t);
                      if (audioRef.current) audioRef.current.currentTime = t;
                    }}
                    aria-label="Seek audio position"
                    className="flex-1 accent-sky-400 cursor-pointer"
                  />
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                    {formatDuration(audioDuration)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!activeAudio}
                      onClick={handleToggleAudioPlay}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-50 text-slate-950 text-xs font-semibold transition-colors"
                    >
                      {audioPlaying ? <Pause size={14} /> : <Play size={14} />}
                      <span>{audioPlaying ? 'Pause' : 'Play'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!activeAudio}
                      onClick={handleStopAudio}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#081733] hover:bg-[#0d244d] disabled:opacity-50 border border-sky-400/20 text-xs text-slate-200 transition-colors"
                    >
                      <Square size={12} />
                      <span>Stop</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAudioMuted((m) => !m)}
                      className="p-2 rounded-lg text-slate-300 hover:text-sky-200 hover:bg-sky-400/10"
                      aria-label={audioMuted ? 'Unmute audio' : 'Mute audio'}
                    >
                      {audioMuted || audioVolume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={audioMuted ? 0 : audioVolume}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setAudioVolume(v);
                        if (v > 0 && audioMuted) setAudioMuted(false);
                      }}
                      aria-label="Audio volume"
                      className="w-24 accent-sky-400 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Tracklist Column */}
            <div className="rounded-2xl bg-[#040c1f]/95 border border-sky-400/20 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-sky-200">Playable Tracks</h3>
                <div className="flex items-center gap-2">
                  <input
                    ref={localAudioInputRef}
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const objUrl = URL.createObjectURL(f);
                      const localTrack: MediaAudioItem = {
                        id: `local_audio_${Date.now()}`,
                        title: f.name.replace(/\.[^.]+$/, ''),
                        artist: 'Local Audio File',
                        streamUrl: objUrl,
                        mimeType: f.type || 'audio/mpeg',
                        sourceName: 'Device Upload',
                        sourcePageUrl: '#',
                        attribution: f.type || 'Audio File',
                      };
                      setAudioTracks((prev) => [localTrack, ...prev]);
                      handleSelectAudioTrack(localTrack);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => localAudioInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#081733] hover:bg-[#0d244d] border border-sky-400/25 text-[11px] font-mono text-sky-200"
                  >
                    <Upload size={11} />
                    <span>Upload Audio</span>
                  </button>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">{audioTracks.length} ready</span>
                </div>
              </div>

              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {audioTracks.map((track) => {
                  const selected = activeAudio?.id === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => handleSelectAudioTrack(track)}
                      className={`w-full flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'bg-sky-400/15 border-sky-400/45'
                          : 'bg-[#07152e] hover:bg-[#0c1f42] border-sky-400/12'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#020817] overflow-hidden shrink-0 flex items-center justify-center">
                        {track.artworkUrl ? (
                          <img src={track.artworkUrl} alt={track.title} className="w-full h-full object-cover" />
                        ) : (
                          <Music size={15} className="text-sky-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-slate-100 truncate">{track.title}</div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
                          {track.artist || track.sourceName}
                          {track.durationSec ? ` · ${formatDuration(track.durationSec)}` : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
                {!audioLoading && audioTracks.length === 0 && (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    Search &ldquo;relaxing ambient piano&rdquo; or &ldquo;calm rain sounds&rdquo; to load real audio tracks.
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* MODE 4: REAL LIVE INTERNET SEARCH WITH CITATIONS */}
      {mode === 'web' && (
        <section className="space-y-4">
          {webError && (
            <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-rose-950/35 border border-rose-400/30 text-xs text-rose-200">
              <div className="flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0 text-rose-400" />
                <span>{webError}</span>
              </div>
              <button
                type="button"
                onClick={() => runWebSearch(queryInput)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 shrink-0"
              >
                <RefreshCw size={12} />
                <span>Retry</span>
              </button>
            </div>
          )}

          {webLoading ? (
            <div className="p-8 rounded-2xl bg-[#040c1f]/95 border border-sky-400/20 flex items-center gap-3 text-xs text-sky-200">
              <Loader2 size={16} className="animate-spin text-sky-400" />
              <span>Searching the live internet and verifying citations...</span>
            </div>
          ) : webResult ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Grounded Summary */}
              <div className="lg:col-span-2 rounded-2xl bg-[#040c1f]/95 border border-sky-400/20 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-sky-400/14">
                  <div>
                    <h2 className="text-sm font-semibold text-sky-100">Live Grounded Briefing</h2>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Query: {webResult.query} · {webResult.citations.length} verified sources
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('images');
                        runImageSearch(webResult.query, 0, false);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#081733] border border-sky-400/18 text-[11px] text-sky-300 hover:text-sky-100"
                    >
                      View Images
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('videos');
                        runVideoSearch(webResult.query);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#081733] border border-sky-400/18 text-[11px] text-sky-300 hover:text-sky-100"
                    >
                      View Videos
                    </button>
                  </div>
                </div>

                <div className="prose prose-invert prose-sm max-w-none text-slate-200 leading-relaxed">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{webResult.summary}</ReactMarkdown>
                </div>
              </div>

              {/* Verified Citations Column */}
              <div className="rounded-2xl bg-[#040c1f]/95 border border-sky-400/20 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-sky-200">Verified Web Sources</h3>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {webResult.citations.length}
                  </span>
                </div>

                {webResult.citations.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No external web citations were returned for this query.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                    {webResult.citations.map((cite, idx) => (
                      <a
                        key={`${cite.url}-${idx}`}
                        href={cite.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block p-3 rounded-xl bg-[#07152e] hover:bg-[#0d244d] border border-sky-400/14 hover:border-sky-400/40 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-medium text-slate-100 line-clamp-2">{cite.title}</span>
                          <ExternalLink size={12} className="text-sky-400 shrink-0 mt-0.5" />
                        </div>
                        <div className="text-[11px] font-mono text-sky-300/75 truncate mt-1">{cite.domain}</div>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-10 rounded-2xl bg-[#040c1f]/90 border border-sky-400/16 text-center">
              <Globe size={28} className="mx-auto text-sky-400/60 mb-2" />
              <p className="text-sm text-slate-200">Enter a topic above to run a real live internet search with citations.</p>
            </div>
          )}
        </section>
      )}

      {/* FULLSCREEN IMAGE LIGHTBOX MODAL */}
      {activeLightboxItem && lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-[#01040c]/92 flex flex-col justify-between p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={activeLightboxItem.title}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-100 truncate">{activeLightboxItem.title}</h3>
              <p className="text-xs text-slate-400 truncate">
                {activeLightboxItem.sourceName} · {activeLightboxItem.attribution}
                {activeLightboxItem.width && activeLightboxItem.height
                  ? ` · ${activeLightboxItem.width}×${activeLightboxItem.height}`
                  : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={activeLightboxItem.sourcePageUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#071630] hover:bg-[#0d254f] border border-sky-400/25 text-xs text-sky-200"
              >
                <ExternalLink size={13} />
                <span className="hidden sm:inline">Open Original</span>
              </a>
              <a
                href={mediaApi.getDownloadUrl(activeLightboxItem.fullUrl, activeLightboxItem.title)}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-xs font-semibold text-slate-950"
              >
                <Download size={13} />
                <span className="hidden sm:inline">Download</span>
              </a>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                className="p-2 rounded-xl bg-[#071630] hover:bg-white/10 text-slate-200"
                aria-label="Close fullscreen image"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="relative flex-1 my-4 flex items-center justify-center min-h-0">
            {images.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((prev) =>
                    prev === null ? null : (prev - 1 + images.length) % images.length
                  )
                }
                className="absolute left-1 sm:left-3 z-10 p-2.5 rounded-full bg-[#06132b]/90 hover:bg-sky-400/25 border border-sky-400/30 text-sky-100"
                aria-label="Previous image"
              >
                <ChevronLeft size={18} />
              </button>
            )}

            <img
              src={activeLightboxItem.fullUrl}
              alt={activeLightboxItem.title}
              className="max-w-full max-h-[76vh] object-contain rounded-xl border border-sky-400/20 shadow-[0_30px_90px_rgba(0,0,0,0.85)]"
            />

            {images.length > 1 && (
              <button
                type="button"
                onClick={() => setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % images.length))}
                className="absolute right-1 sm:right-3 z-10 p-2.5 rounded-full bg-[#06132b]/90 hover:bg-sky-400/25 border border-sky-400/30 text-sky-100"
                aria-label="Next image"
              >
                <ChevronRight size={18} />
              </button>
            )}
          </div>

          <div className="text-center text-[11px] font-mono text-slate-400 tabular-nums">
            {lightboxIndex + 1} / {images.length} · Use ← → keys or Esc to close
          </div>
        </div>
      )}
    </div>
  );
};
