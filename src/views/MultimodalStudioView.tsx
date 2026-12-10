import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Sparkles,
  UploadCloud,
  Image as ImageIcon,
  Music,
  Film,
  FileText,
  X,
  Copy,
  Check,
  AlertTriangle,
  RotateCcw,
  Wand2,
  ShieldAlert,
  Eye,
  ScanText,
  Layers,
  GitCompare,
  Presentation,
  PenTool,
  Download,
  Trash2,
  Volume2,
  FolderOpen,
} from 'lucide-react';
import {
  CreativeAsset,
  ImageCapabilityStatus,
  MultimodalResultPayload,
  MultimodalTaskType,
  PresentationDeck,
  UniversalWorkspaceLaunch,
} from '../types/database';
import { studioApi } from '../services/studioApi';
import { osModulesApi } from '../services/osModulesApi';
import { audioService } from '../services/audio';
import { CanvasImageEditor } from '../components/CanvasImageEditor';
import { GeminiMediaStudioPanel } from '../components/GeminiMediaStudioPanel';

interface MultimodalStudioViewProps {
  launchRequest?: UniversalWorkspaceLaunch | null;
  onResultReady?: (summary: string, title?: string) => void;
}

interface UploadedPreviewItem {
  id: string;
  file: File;
  kind: 'image' | 'audio' | 'video' | 'document';
  previewUrl: string | null;
}

const MULTIMODAL_TASKS: Array<{
  id: MultimodalTaskType;
  label: string;
  description: string;
}> = [
  { id: 'image_analysis', label: 'Image Analysis', description: 'Detailed visual breakdown & composition' },
  { id: 'visual_qa', label: 'Visual Q&A', description: 'Answer targeted questions about images' },
  { id: 'ocr', label: 'OCR Text Extraction', description: 'Transcribe printed & handwritten text' },
  { id: 'object_scene', label: 'Object & Scene', description: 'Identify objects, spatial layout & context' },
  { id: 'visual_document', label: 'Visual Document', description: 'Analyze scans, receipts, diagrams & forms' },
  { id: 'audio_transcribe', label: 'Audio Transcribe', description: 'Verbatim transcription via Gemini 3.5 Transcribe' },
  { id: 'audio_summarize', label: 'Audio Summarize', description: 'Executive audio summary & action items' },
  { id: 'video_summarize', label: 'Video Summarize', description: 'Key scenes, timeline & spoken summary' },
  { id: 'document_understand', label: 'Document Understanding', description: 'Deep read PDF, DOCX, XLSX, CSV, TXT' },
  { id: 'spreadsheet_analyze', label: 'Spreadsheet Analysis', description: 'Interpret tabular sheets, trends & anomalies' },
  { id: 'file_compare', label: 'File Comparison', description: 'Compare 2+ uploaded files side by side' },
  { id: 'info_extract', label: 'Structured Extract', description: 'Extract entities, dates, metrics & fields' },
];

function classifyFileKind(file: File): UploadedPreviewItem['kind'] {
  const mime = file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext)) {
    return 'image';
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac', 'webm'].includes(ext)) {
    return 'audio';
  }
  if (mime.startsWith('video/') || ['mp4', 'mov', 'avi', 'mkv', 'm4v'].includes(ext)) {
    return 'video';
  }
  return 'document';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const MultimodalStudioView: React.FC<MultimodalStudioViewProps> = ({
  launchRequest,
  onResultReady,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'analyze' | 'gemini_media' | 'svg_design' | 'image_editor' | 'presentation' | 'copy_gallery' | 'image_intel'>('analyze');
  const [taskType, setTaskType] = useState<MultimodalTaskType>('image_analysis');
  const [prompt, setPrompt] = useState('');
  const [items, setItems] = useState<UploadedPreviewItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MultimodalResultPayload | null>(null);
  const [copied, setCopied] = useState(false);

  // SVG Vector Designer state
  const [svgTitle, setSvgTitle] = useState('SHEIKH Emblem');
  const [svgPrompt, setSvgPrompt] = useState('Minimalist geometric titanium hexagon crest with electric blue circuit lines');
  const [svgStyle, setSvgStyle] = useState<'logo' | 'poster' | 'badge'>('logo');
  const [svgPrimaryColor, setSvgPrimaryColor] = useState('#38bdf8');
  const [svgSecondaryColor, setSvgSecondaryColor] = useState('#071329');
  const [svgMarkup, setSvgMarkup] = useState<string | null>(null);
  const [svgLoading, setSvgLoading] = useState(false);

  // Presentation Deck Builder state
  const [deckTopic, setDeckTopic] = useState('Autonomous AI Operations Architecture');
  const [deckAudience, setDeckAudience] = useState('Executive Leadership');
  const [deckSlideCount, setDeckSlideCount] = useState(6);
  const [deckThemeColor, setDeckThemeColor] = useState('#38bdf8');
  const [deckResult, setDeckResult] = useState<PresentationDeck | null>(null);
  const [deckLoading, setDeckLoading] = useState(false);
  const lastLaunchIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!launchRequest || launchRequest.workspace !== 'multimodal') return;
    if (lastLaunchIdRef.current === launchRequest.id) return;
    lastLaunchIdRef.current = launchRequest.id;

    const validSubTabs = ['analyze', 'gemini_media', 'svg_design', 'image_editor', 'presentation', 'copy_gallery', 'image_intel'] as const;
    const requestedSub = launchRequest.subMode as typeof validSubTabs[number] | undefined;
    const targetSub = requestedSub && (validSubTabs as readonly string[]).includes(requestedSub) ? requestedSub : 'analyze';
    setActiveSubTab(targetSub);

    if (targetSub === 'presentation') {
      setDeckTopic(launchRequest.prompt);
      if (launchRequest.preloadedDeck) {
        setDeckResult(launchRequest.preloadedDeck);
        onResultReady?.(`Generated presentation deck "${launchRequest.preloadedDeck.title}"`, launchRequest.preloadedDeck.title);
        return;
      }
      if (launchRequest.autoExecute && launchRequest.prompt.trim()) {
        setDeckLoading(true);
        osModulesApi
          .generatePresentationDeck({
            topic: launchRequest.prompt.trim(),
            audience: deckAudience,
            slideCount: deckSlideCount,
            themeColor: deckThemeColor,
          })
          .then((res) => {
            setDeckResult(res.deck);
            onResultReady?.(`Presentation "${res.deck.title}" ready (${res.deck.slides.length} slides).`, res.deck.title);
            audioService.playSuccess();
          })
          .catch((err: any) => setError(err?.message || 'Presentation generation failed.'))
          .finally(() => setDeckLoading(false));
      }
      return;
    }

    if (targetSub === 'svg_design') {
      setSvgPrompt(launchRequest.prompt);
      if (launchRequest.autoExecute && launchRequest.prompt.trim()) {
        setSvgLoading(true);
        osModulesApi
          .generateSvgDesign({
            title: launchRequest.prompt.slice(0, 36),
            prompt: launchRequest.prompt.trim(),
            style: svgStyle,
            primaryColor: svgPrimaryColor,
            secondaryColor: svgSecondaryColor,
          })
          .then((res) => {
            setSvgMarkup(res.svgMarkup);
            onResultReady?.(`Vector artwork created for "${launchRequest.prompt}"`, launchRequest.prompt);
            audioService.playSuccess();
          })
          .catch((err: any) => setError(err?.message || 'Vector generation failed.'))
          .finally(() => setSvgLoading(false));
      }
      return;
    }

    if (targetSub === 'analyze') {
      setPrompt(launchRequest.prompt);
      const attachedFiles = (launchRequest.attachments || [])
        .map((a) => a.file)
        .filter((f): f is File => Boolean(f));
      if (attachedFiles.length > 0) {
        const mapped: UploadedPreviewItem[] = attachedFiles.map((f, i) => ({
          id: `u_att_${Date.now()}_${i}`,
          file: f,
          kind: classifyFileKind(f),
          previewUrl: classifyFileKind(f) === 'image' ? URL.createObjectURL(f) : null,
        }));
        setItems(mapped);
        if (launchRequest.autoExecute) {
          setIsRunning(true);
          setError(null);
          studioApi
            .analyzeMultimodal({
              taskType: 'image_analysis',
              prompt: launchRequest.prompt || 'Analyze this image in detail.',
              files: attachedFiles,
            })
            .then((res) => {
              setResult(res);
              onResultReady?.(res.answerMarkdown.slice(0, 300), attachedFiles[0]?.name);
              audioService.playSuccess();
            })
            .catch((err: any) => setError(err?.message || 'Vision analysis failed.'))
            .finally(() => setIsRunning(false));
        }
      }
    }
  }, [launchRequest?.id]);

  // Copywriting & Asset Gallery state
  const [copyFormat, setCopyFormat] = useState('Executive Brief');
  const [copyTone, setCopyTone] = useState('Authoritative & Crisp');
  const [copyPrompt, setCopyPrompt] = useState('');
  const [copyLoading, setCopyLoading] = useState(false);
  const [activeCopyAsset, setActiveCopyAsset] = useState<CreativeAsset | null>(null);
  const [creativeAssets, setCreativeAssets] = useState<CreativeAsset[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(false);

  // Image capability & prompt blueprint state
  const [capabilities, setCapabilities] = useState<ImageCapabilityStatus | null>(null);
  const [blueprintPrompt, setBlueprintPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [artStyle, setArtStyle] = useState('Architectural Photorealism');
  const [blueprintResult, setBlueprintResult] = useState<{
    engineeredPrompt: string;
    negativePrompt: string;
    aspectRatio: string;
    editPlan?: string;
    modelUsed: string;
  } | null>(null);
  const [blueprintLoading, setBlueprintLoading] = useState(false);
  const [generationGuardResponse, setGenerationGuardResponse] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshCreativeAssets = () => {
    setAssetsLoading(true);
    osModulesApi
      .listCreativeAssets()
      .then((res) => setCreativeAssets(res.assets || []))
      .catch(() => {})
      .finally(() => setAssetsLoading(false));
  };

  useEffect(() => {
    studioApi
      .getMultimodalCapabilities()
      .then(setCapabilities)
      .catch(() => {});
    refreshCreativeAssets();
  }, []);

  // Clean up object URLs on unmount
  const itemsRef = useRef<UploadedPreviewItem[]>([]);
  itemsRef.current = items;
  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const addFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const additions: UploadedPreviewItem[] = [];
    for (const file of Array.from(fileList)) {
      if (items.length + additions.length >= 5) break;
      const kind = classifyFileKind(file);
      const previewUrl =
        kind === 'image' || kind === 'audio' || kind === 'video'
          ? URL.createObjectURL(file)
          : null;
      additions.push({
        id: `mm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        kind,
        previewUrl,
      });
    }
    if (additions.length > 0) {
      audioService.playClick();
      setItems((prev) => [...prev, ...additions]);
      // Smart default task switch based on first uploaded media
      if (items.length === 0) {
        const firstKind = additions[0].kind;
        if (firstKind === 'audio') setTaskType('audio_transcribe');
        else if (firstKind === 'video') setTaskType('video_summarize');
        else if (firstKind === 'document') {
          const ext = additions[0].file.name.split('.').pop()?.toLowerCase();
          if (ext === 'csv' || ext === 'xlsx') setTaskType('spreadsheet_analyze');
          else setTaskType('document_understand');
        }
      }
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0 && !prompt.trim()) {
      setError('Upload at least one file or enter an instruction prompt.');
      return;
    }

    setIsRunning(true);
    setError(null);
    audioService.playActivate();

    try {
      const res = await studioApi.analyzeMultimodal({
        taskType,
        prompt: prompt.trim(),
        files: items.map((i) => i.file),
      });
      setResult(res);
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Multimodal analysis failed.');
      audioService.playAlert();
    } finally {
      setIsRunning(false);
    }
  };

  const handleCopyResult = async () => {
    if (!result) return;
    const textToCopy = result.transcript
      ? `${result.answerMarkdown}\n\n---\n\n### Verbatim Transcript\n\n${result.transcript}`
      : result.answerMarkdown;
    await navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleGenerateBlueprint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blueprintPrompt.trim()) return;
    setBlueprintLoading(true);
    setError(null);
    setGenerationGuardResponse(null);
    audioService.playActivate();

    try {
      const firstImg = items.find((i) => i.kind === 'image')?.file || null;
      const bp = await studioApi.createImagePromptBlueprint({
        prompt: blueprintPrompt.trim(),
        aspectRatio,
        style: artStyle,
        referenceFile: firstImg,
      });
      setBlueprintResult(bp);
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Unable to generate visual blueprint.');
      audioService.playAlert();
    } finally {
      setBlueprintLoading(false);
    }
  };

  const handleVerifyPaidGuard = async () => {
    setGenerationGuardResponse(null);
    try {
      await studioApi.requestImageGeneration(blueprintPrompt || 'Test render');
    } catch (err: any) {
      setGenerationGuardResponse(err?.message || 'Paid API key required for pixel synthesis.');
    }
  };

  const triggerDownload = (filename: string, content: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleGenerateSvg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!svgPrompt.trim()) return;
    setSvgLoading(true);
    setError(null);
    audioService.playActivate();
    try {
      const res = await osModulesApi.generateSvgDesign({
        title: svgTitle.trim() || 'Vector Graphic',
        prompt: svgPrompt.trim(),
        style: svgStyle,
        primaryColor: svgPrimaryColor,
        secondaryColor: svgSecondaryColor,
      });
      setSvgMarkup(res.svgMarkup);
      refreshCreativeAssets();
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Failed to synthesize SVG graphic.');
      audioService.playAlert();
    } finally {
      setSvgLoading(false);
    }
  };

  const handleDownloadSvgPng = () => {
    if (!svgMarkup) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = svgStyle === 'poster' ? 1280 : 1024;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(svgTitle || 'sheikh-vector').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }, 'image/png');
    };
    img.src = `data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`;
  };

  const handleGenerateDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deckTopic.trim()) return;
    setDeckLoading(true);
    setError(null);
    audioService.playActivate();
    try {
      const res = await osModulesApi.generatePresentationDeck({
        topic: deckTopic.trim(),
        audience: deckAudience.trim() || undefined,
        slideCount: deckSlideCount,
        themeColor: deckThemeColor,
      });
      setDeckResult(res.deck);
      refreshCreativeAssets();
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Presentation generation failed.');
      audioService.playAlert();
    } finally {
      setDeckLoading(false);
    }
  };

  const handleGenerateCopy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!copyPrompt.trim()) return;
    setCopyLoading(true);
    setError(null);
    audioService.playActivate();
    try {
      const res = await osModulesApi.generateCreativeCopy({
        format: copyFormat,
        tone: copyTone,
        prompt: copyPrompt.trim(),
      });
      setActiveCopyAsset(res.asset);
      refreshCreativeAssets();
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Copywriting synthesis failed.');
      audioService.playAlert();
    } finally {
      setCopyLoading(false);
    }
  };

  const handleDeleteCreativeAsset = async (id: number) => {
    try {
      await osModulesApi.deleteCreativeAsset(id);
      if (activeCopyAsset?.id === id) setActiveCopyAsset(null);
      setCreativeAssets((prev) => prev.filter((a) => a.id !== id));
      audioService.playClick();
    } catch (err: any) {
      setError(err?.message || 'Unable to delete creative asset.');
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 p-6 rounded-2xl titanium-panel">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-300 shrink-0">
            <Sparkles size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-100">Multimodal AI & Creative Intelligence Studio</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Analyze images, OCR documents, transcribe audio, engineer SVG graphics, build slide decks, and craft copy.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'analyze', label: 'Multimodal Analyzer', icon: <Eye size={14} /> },
              { id: 'gemini_media', label: 'Gemini Image & Music', icon: <Music size={14} /> },
              { id: 'svg_design', label: 'SVG Vector Studio', icon: <PenTool size={14} /> },
              { id: 'image_editor', label: 'Image Editor', icon: <ImageIcon size={14} /> },
              { id: 'presentation', label: 'Deck Builder', icon: <Presentation size={14} /> },
              { id: 'copy_gallery', label: 'Copy & Asset Gallery', icon: <FolderOpen size={14} /> },
              { id: 'image_intel', label: 'Image Intel & Blueprint', icon: <Wand2 size={14} /> },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                audioService.playClick();
                setActiveSubTab(tab.id);
              }}
              className={`px-3 py-2 rounded-lg text-xs font-mono border transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeSubTab === tab.id
                  ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300 font-semibold'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Gemini Image Create/Edit, Video Animation & Lyria Music Studio */}
      {activeSubTab === 'gemini_media' && (
        <GeminiMediaStudioPanel
          initialMode="image"
          launchRequest={launchRequest}
          onResultReady={onResultReady}
        />
      )}

      {/* Interactive HTML5 Canvas Image Editor */}
      {activeSubTab === 'image_editor' && <CanvasImageEditor />}

      {/* File Dropzone + Preview Strip (Shared across Analyze & Image Intel tabs) */}
      {(activeSubTab === 'analyze' || activeSubTab === 'image_intel') && (
      <div className="p-6 rounded-2xl titanium-panel space-y-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            addFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
            isDragging
              ? 'border-cyan-400 bg-cyan-950/20'
              : 'border-slate-700/80 hover:border-cyan-500/50 bg-[#07090F]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,audio/*,video/*,.pdf,.docx,.xlsx,.csv,.tsv,.txt,.md,.json"
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <UploadCloud size={28} className="mx-auto text-cyan-400 mb-2" />
          <p className="text-xs font-semibold text-slate-200">
            Drop up to 5 files here or click to browse
          </p>
          <p className="text-[11px] font-mono text-slate-400 mt-1">
            Supports Images (PNG, JPG, WEBP), Audio (MP3, WAV, M4A, OGG), Video (MP4, MOV, WEBM), PDF, DOCX, XLSX, CSV, TXT (25 MB max per file)
          </p>
        </div>

        {items.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="p-1.5 rounded bg-slate-800 text-cyan-400 shrink-0">
                      {item.kind === 'image' && <ImageIcon size={14} />}
                      {item.kind === 'audio' && <Music size={14} />}
                      {item.kind === 'video' && <Film size={14} />}
                      {item.kind === 'document' && <FileText size={14} />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-200 truncate">{item.file.name}</div>
                      <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {item.kind.toUpperCase()} · {formatBytes(item.file.size)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="text-slate-400 hover:text-rose-400 p-1 rounded hover:bg-slate-800"
                    title="Remove file"
                  >
                    <X size={14} />
                  </button>
                </div>

                {item.kind === 'image' && item.previewUrl && (
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="w-full h-36 object-cover rounded-lg border border-slate-800 bg-black"
                  />
                )}
                {item.kind === 'audio' && item.previewUrl && (
                  <audio controls src={item.previewUrl} className="w-full h-9" />
                )}
                {item.kind === 'video' && item.previewUrl && (
                  <video controls src={item.previewUrl} className="w-full h-36 rounded-lg border border-slate-800 bg-black" />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      {activeSubTab === 'analyze' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Task Selector & Prompt */}
          <form onSubmit={handleAnalyze} className="titanium-panel p-5 rounded-2xl space-y-4">
            <div>
              <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-400 block mb-2">
                01. Select Intelligence Mode
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5 max-h-[340px] overflow-y-auto pr-1">
                {MULTIMODAL_TASKS.map((task) => {
                  const active = taskType === task.id;
                  return (
                    <button
                      type="button"
                      key={task.id}
                      onClick={() => {
                        audioService.playClick();
                        setTaskType(task.id);
                      }}
                      className={`text-left px-3 py-2 rounded-lg border transition-all ${
                        active
                          ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-200'
                          : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-semibold flex items-center justify-between">
                        <span>{task.label}</span>
                        {task.id === 'ocr' && <ScanText size={12} className="text-cyan-400" />}
                        {task.id === 'file_compare' && <GitCompare size={12} className="text-cyan-400" />}
                        {task.id === 'object_scene' && <Layers size={12} className="text-cyan-400" />}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{task.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block mb-1.5">
                02. Instruction / Visual Question
              </label>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask a specific question, specify fields to extract, or leave blank for a comprehensive analysis..."
                className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl p-3 text-xs text-slate-100 placeholder:text-slate-500 outline-hidden"
              />
            </div>

            <button
              type="submit"
              disabled={isRunning || (items.length === 0 && !prompt.trim())}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center justify-center gap-2 transition-all shadow-md"
            >
              {isRunning ? (
                <>
                  <RotateCcw size={14} className="animate-spin" />
                  <span>EXECUTING MULTIMODAL ENGINE...</span>
                </>
              ) : (
                <>
                  <Sparkles size={14} />
                  <span>RUN MULTIMODAL ANALYSIS</span>
                </>
              )}
            </button>

            {error && (
              <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
                <AlertTriangle size={15} className="text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </form>

          {/* Output Panel */}
          <div className="lg:col-span-2 titanium-panel p-6 rounded-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-400">
                  Multimodal Intelligence Output
                </span>
                {result && (
                  <div className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
                    Model: {result.modelUsed} · Latency: {result.latencyMs} ms · Files: {result.fileNames.length}
                  </div>
                )}
              </div>
              {result && (
                <button
                  type="button"
                  onClick={handleCopyResult}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-300 flex items-center gap-1.5"
                >
                  {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>

            {result?.warnings && result.warnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert size={14} className="text-amber-400" />
                  <span>Processing Notices & Sanitization Alerts</span>
                </div>
                {result.warnings.map((w, i) => (
                  <div key={i} className="text-[11px] font-mono text-amber-300/90">
                    • {w}
                  </div>
                ))}
              </div>
            )}

            {result ? (
              <div className="space-y-4">
                <div className="prose prose-invert prose-sm max-w-none bg-[#07090F] p-5 rounded-xl border border-slate-800 text-xs leading-relaxed">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.answerMarkdown}</ReactMarkdown>
                </div>

                {result.transcript && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-400">
                      Verbatim Audio Transcript
                    </div>
                    <pre className="bg-[#07090F] p-4 rounded-xl border border-slate-800 text-xs font-mono text-slate-200 whitespace-pre-wrap max-h-72 overflow-y-auto">
                      {result.transcript}
                    </pre>
                  </div>
                )}
              </div>
            ) : (
              <div className="h-80 flex flex-col items-center justify-center text-center text-slate-400">
                <Sparkles size={34} className="text-slate-600 mb-3" />
                <p className="text-xs font-medium text-slate-300">Ready for Multimodal Inspection</p>
                <p className="text-[11px] text-slate-400 max-w-md mt-1">
                  Upload images, audio recordings, video clips, PDFs, Word docs, or spreadsheets above, choose a mode, and execute.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'image_intel' && (
        /* Image Intelligence & Prompt Blueprint Sub-Tab */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="titanium-panel p-6 rounded-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-100">Image Generation & Editing Capability Policy</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Honest runtime capability report — zero fabricated pixel output.
                </p>
              </div>
              <span className="text-[10px] font-mono px-2.5 py-1 rounded bg-amber-950/60 border border-amber-500/40 text-amber-300">
                Paid Key Required
              </span>
            </div>

            <div className="p-4 rounded-xl bg-[#07090F] border border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-slate-400">Direct Pixel Generation:</span>
                <span className="text-amber-300">
                  {capabilities?.generationSupported ? 'Enabled' : 'Disabled (Paid API Key Declined)'}
                </span>
              </div>
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-slate-400">Direct Pixel Editing:</span>
                <span className="text-amber-300">
                  {capabilities?.editingSupported ? 'Enabled' : 'Disabled (Paid API Key Declined)'}
                </span>
              </div>
              <p className="text-slate-300 pt-2 border-t border-slate-800/80 leading-relaxed">
                {capabilities?.reason ||
                  'Gemini image synthesis and editing models require a paid billing-enabled API key, which was declined for this workspace. Vision Q&A, OCR, Object & Scene Detection, Visual Document Parsing, Image Comparison, and Prompt Engineering remain fully active.'}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-mono uppercase text-cyan-400">Active Vision Capabilities</div>
              <div className="flex flex-wrap gap-1.5">
                {(capabilities?.supportedAnalysisCapabilities || [
                  'Image Analysis',
                  'Visual Question Answering',
                  'OCR Text Extraction',
                  'Object & Scene Analysis',
                  'Visual Document Analysis',
                  'Multi-Image Comparison',
                  'Visual Prompt Blueprint Architect',
                ]).map((cap) => (
                  <span
                    key={cap}
                    className="text-[11px] font-mono px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300"
                  >
                    {cap}
                  </span>
                ))}
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleVerifyPaidGuard}
                className="px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-500/40 text-[11px] font-mono text-slate-300"
              >
                Verify Server Pixel-Generation Guard (HTTP 402 Check)
              </button>
              {generationGuardResponse && (
                <div className="mt-2 p-3 rounded-lg bg-amber-950/40 border border-amber-500/30 text-[11px] font-mono text-amber-200">
                  Server Guard Response: {generationGuardResponse}
                </div>
              )}
            </div>
          </div>

          {/* Visual Prompt Blueprint Architect */}
          <div className="titanium-panel p-6 rounded-2xl space-y-4">
            <div className="pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-slate-100">Visual Prompt Blueprint Architect</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Design production-grade image generation or edit specifications using Gemini intelligence (optionally anchored to an uploaded reference image).
              </p>
            </div>

            <form onSubmit={handleGenerateBlueprint} className="space-y-3">
              <div>
                <label className="text-[11px] font-mono text-slate-400 block mb-1">Creative Concept / Edit Goal</label>
                <textarea
                  rows={3}
                  value={blueprintPrompt}
                  onChange={(e) => setBlueprintPrompt(e.target.value)}
                  placeholder="Describe the scene, lighting, subject, or desired edits for your reference image..."
                  className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl p-3 text-xs text-slate-100 outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">Aspect Ratio</label>
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value)}
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-xs text-slate-100 outline-hidden"
                  >
                    <option value="16:9">16:9 Widescreen</option>
                    <option value="1:1">1:1 Square</option>
                    <option value="4:3">4:3 Editorial</option>
                    <option value="3:4">3:4 Portrait</option>
                    <option value="9:16">9:16 Vertical</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">Visual Style</label>
                  <input
                    type="text"
                    value={artStyle}
                    onChange={(e) => setArtStyle(e.target.value)}
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-xs text-slate-100 outline-hidden"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={blueprintLoading || !blueprintPrompt.trim()}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono"
              >
                {blueprintLoading ? 'ARCHITECTING VISUAL BLUEPRINT...' : 'BUILD VISUAL PROMPT BLUEPRINT'}
              </button>
            </form>

            {blueprintResult && (
              <div className="space-y-3 pt-2 border-t border-slate-800 text-xs">
                <div>
                  <div className="text-[10px] font-mono uppercase text-cyan-400 mb-1">Engineered Prompt</div>
                  <div className="p-3 rounded-lg bg-[#07090F] border border-slate-800 text-slate-200 leading-relaxed">
                    {blueprintResult.engineeredPrompt}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">Negative Constraints</div>
                  <div className="p-3 rounded-lg bg-[#07090F] border border-slate-800 text-slate-300 font-mono text-[11px]">
                    {blueprintResult.negativePrompt}
                  </div>
                </div>
                {blueprintResult.editPlan && (
                  <div>
                    <div className="text-[10px] font-mono uppercase text-emerald-400 mb-1">Reference Edit Plan</div>
                    <div className="p-3 rounded-lg bg-[#07090F] border border-slate-800 text-slate-300 leading-relaxed">
                      {blueprintResult.editPlan}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'svg_design' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleGenerateSvg} className="titanium-panel p-6 rounded-2xl space-y-4">
            <div className="pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-slate-100">SVG Vector Logo & Poster Designer</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Generates sanitized, scalable SVG vector logos, badges, or posters on the free Gemini tier with PNG raster export.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-[11px] font-mono text-slate-400 block mb-1">Asset Title</label>
                <input
                  type="text"
                  value={svgTitle}
                  onChange={(e) => setSvgTitle(e.target.value)}
                  className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-lg p-2.5 text-slate-100 outline-hidden"
                />
              </div>
              <div>
                <label className="text-[11px] font-mono text-slate-400 block mb-1">Format Style</label>
                <select
                  value={svgStyle}
                  onChange={(e) => setSvgStyle(e.target.value as 'logo' | 'poster' | 'badge')}
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 outline-hidden"
                >
                  <option value="logo">Geometric Vector Logo (1:1)</option>
                  <option value="badge">Seal / Crest Badge (1:1)</option>
                  <option value="poster">Editorial Vector Poster (4:5)</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-[11px] font-mono text-slate-400 block mb-1">Primary Accent</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={svgPrimaryColor}
                    onChange={(e) => setSvgPrimaryColor(e.target.value)}
                    className="h-9 w-12 rounded bg-transparent border border-slate-800 cursor-pointer"
                  />
                  <span className="font-mono text-slate-300">{svgPrimaryColor}</span>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-mono text-slate-400 block mb-1">Canvas / Secondary</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={svgSecondaryColor}
                    onChange={(e) => setSvgSecondaryColor(e.target.value)}
                    className="h-9 w-12 rounded bg-transparent border border-slate-800 cursor-pointer"
                  />
                  <span className="font-mono text-slate-300">{svgSecondaryColor}</span>
                </div>
              </div>
            </div>
            <div>
              <label className="text-[11px] font-mono text-slate-400 block mb-1">Vector Design Brief</label>
              <textarea
                rows={4}
                value={svgPrompt}
                onChange={(e) => setSvgPrompt(e.target.value)}
                placeholder="Describe shapes, symbolism, composition, typography framing..."
                className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl p-3 text-xs text-slate-100 outline-hidden"
              />
            </div>
            <button
              type="submit"
              disabled={svgLoading || !svgPrompt.trim()}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center justify-center gap-2"
            >
              {svgLoading ? <RotateCcw size={14} className="animate-spin" /> : <PenTool size={14} />}
              <span>{svgLoading ? 'SYNTHESIZING VECTOR...' : 'GENERATE VECTOR SVG'}</span>
            </button>
          </form>

          <div className="titanium-panel p-6 rounded-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <span className="text-xs font-mono uppercase tracking-wider text-cyan-400">Live Vector Canvas</span>
              {svgMarkup && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      triggerDownload(
                        `${(svgTitle || 'sheikh-vector').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`,
                        svgMarkup,
                        'image/svg+xml'
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-xs font-mono text-slate-200 flex items-center gap-1 whitespace-nowrap"
                  >
                    <Download size={12} />
                    <span>.SVG</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadSvgPng}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-mono font-semibold flex items-center gap-1 whitespace-nowrap"
                  >
                    <Download size={12} />
                    <span>.PNG</span>
                  </button>
                </div>
              )}
            </div>
            {svgMarkup ? (
              <div className="flex flex-col items-center gap-3">
                <div className="w-full max-w-md aspect-square rounded-xl bg-[#07090F] border border-slate-800 p-4 flex items-center justify-center overflow-hidden">
                  <img
                    src={`data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`}
                    alt={svgTitle}
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
                <div className="text-[11px] font-mono text-slate-400">
                  Sanitized SVG archived automatically to Asset Gallery.
                </div>
              </div>
            ) : (
              <div className="h-72 flex flex-col items-center justify-center text-center text-slate-400">
                <PenTool size={30} className="text-slate-600 mb-2" />
                <p className="text-xs text-slate-300">No SVG asset rendered yet.</p>
                <p className="text-[11px] text-slate-500 mt-1">Enter a design brief on the left to generate a vector crest or poster.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'presentation' && (
        <div className="space-y-6">
          <form onSubmit={handleGenerateDeck} className="titanium-panel p-6 rounded-2xl grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="text-[11px] font-mono text-slate-400 block mb-1">Presentation Topic</label>
              <input
                type="text"
                value={deckTopic}
                onChange={(e) => setDeckTopic(e.target.value)}
                placeholder="Executive Q4 AI Strategy..."
                className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-lg p-2.5 text-xs text-slate-100 outline-hidden"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-slate-400 block mb-1">Audience</label>
              <input
                type="text"
                value={deckAudience}
                onChange={(e) => setDeckAudience(e.target.value)}
                className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-xs text-slate-100 outline-hidden"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-slate-400 block mb-1">Slides (3-10)</label>
              <input
                type="number"
                min={3}
                max={10}
                value={deckSlideCount}
                onChange={(e) => setDeckSlideCount(Number(e.target.value) || 6)}
                className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-xs font-mono tabular-nums text-slate-100 outline-hidden"
              />
            </div>
            <button
              type="submit"
              disabled={deckLoading || !deckTopic.trim()}
              className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center justify-center gap-1.5"
            >
              {deckLoading ? <RotateCcw size={14} className="animate-spin" /> : <Presentation size={14} />}
              <span>{deckLoading ? 'Building...' : 'Build Deck'}</span>
            </button>
          </form>

          {deckResult && (
            <div className="titanium-panel p-6 rounded-2xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-slate-100">{deckResult.title}</h3>
                  <p className="text-xs text-slate-400">{deckResult.subtitle}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => triggerDownload('presentation-deck.html', deckResult.htmlExport, 'text/html')}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs font-mono flex items-center gap-1.5"
                  >
                    <Download size={13} />
                    <span>Download HTML Deck</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerDownload('presentation-deck.md', deckResult.markdownExport, 'text/markdown')}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-xs font-mono text-slate-200 flex items-center gap-1.5"
                  >
                    <Download size={13} />
                    <span>Markdown</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {deckResult.slides.map((slide) => (
                  <div
                    key={slide.slideNumber}
                    className="p-4 rounded-xl bg-[#07090F] border border-slate-800 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="text-[10px] font-mono uppercase text-cyan-400 tabular-nums">
                        Slide {slide.slideNumber}
                      </div>
                      <h4 className="text-sm font-semibold text-slate-100">{slide.title}</h4>
                      <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
                        {slide.bullets.map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="pt-2 border-t border-slate-800/80 text-[11px] text-slate-400 space-y-1">
                      <div><span className="font-mono text-slate-500">Cue:</span> {slide.visualCue}</div>
                      <div><span className="font-mono text-slate-500">Notes:</span> {slide.speakerNotes}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'copy_gallery' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="titanium-panel p-6 rounded-2xl space-y-4">
            <div className="pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-slate-100">AI Copywriting & Voiceover Script Studio</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Draft executive briefs, scripts, launch memos, and press releases with Gemini TTS voice playback.
              </p>
            </div>
            <form onSubmit={handleGenerateCopy} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">Format</label>
                  <select
                    value={copyFormat}
                    onChange={(e) => setCopyFormat(e.target.value)}
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 outline-hidden"
                  >
                    <option value="Executive Brief">Executive Brief</option>
                    <option value="Video / Voiceover Script">Video / Voiceover Script</option>
                    <option value="Product Launch Announcement">Product Launch Announcement</option>
                    <option value="Technical Whitepaper Intro">Technical Whitepaper Intro</option>
                    <option value="Social Campaign Thread">Social Campaign Thread</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">Tone</label>
                  <input
                    type="text"
                    value={copyTone}
                    onChange={(e) => setCopyTone(e.target.value)}
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 outline-hidden"
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-mono text-slate-400 block mb-1">Prompt / Key Message</label>
                <textarea
                  rows={4}
                  value={copyPrompt}
                  onChange={(e) => setCopyPrompt(e.target.value)}
                  placeholder="Describe the announcement, product angle, or narrative..."
                  className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl p-3 text-xs text-slate-100 outline-hidden"
                />
              </div>
              <button
                type="submit"
                disabled={copyLoading || !copyPrompt.trim()}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono"
              >
                {copyLoading ? 'COMPOSING COPY...' : 'GENERATE CREATIVE COPY'}
              </button>
            </form>

            {activeCopyAsset && (
              <div className="space-y-3 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-cyan-300">{activeCopyAsset.title}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => audioService.speakWithGeminiTTS({ text: activeCopyAsset.content })}
                      className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] font-mono text-slate-200 flex items-center gap-1"
                    >
                      <Volume2 size={12} />
                      <span>Speak</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(activeCopyAsset.content)}
                      className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] font-mono text-slate-200 flex items-center gap-1"
                    >
                      <Copy size={12} />
                      <span>Copy</span>
                    </button>
                  </div>
                </div>
                <div className="prose prose-invert prose-sm max-w-none bg-[#07090F] p-4 rounded-xl border border-slate-800 text-xs max-h-64 overflow-y-auto">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{activeCopyAsset.content}</ReactMarkdown>
                </div>
              </div>
            )}
          </div>

          <div className="titanium-panel p-6 rounded-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-100">Creative Asset Gallery</h3>
                <p className="text-xs text-slate-400 mt-0.5 tabular-nums">{creativeAssets.length} persisted items</p>
              </div>
              <button
                type="button"
                onClick={refreshCreativeAssets}
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-slate-300"
              >
                {assetsLoading ? 'Syncing...' : 'Refresh'}
              </button>
            </div>
            {creativeAssets.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 font-mono">
                No saved creative assets yet. Generate an SVG logo, presentation deck, or copy above.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                {creativeAssets.map((asset) => (
                  <div
                    key={asset.id}
                    className="p-3.5 rounded-xl bg-[#07090F] border border-slate-800 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-mono uppercase text-cyan-400">
                        {asset.kind.replace('_', ' ')} · {new Date(asset.createdAt).toLocaleDateString()}
                      </div>
                      <div className="text-xs font-semibold text-slate-100 truncate mt-0.5">{asset.title}</div>
                      <div className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">{asset.prompt}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => navigator.clipboard.writeText(asset.content)}
                        className="p-1.5 rounded bg-slate-900 border border-slate-800 text-slate-300 hover:text-cyan-300"
                        title="Copy content"
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCreativeAsset(asset.id)}
                        className="p-1.5 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-rose-400"
                        title="Delete asset"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
