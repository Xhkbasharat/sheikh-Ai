import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Bell,
  CalendarClock,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  FolderSync,
  Link2,
  MessageSquare,
  PhoneIncoming,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CompanionDashboardSnapshot,
  CompanionNotificationClient,
  CompanionSharedFileClient,
  PairedDeviceClient,
  phoneCompanionApi,
} from '../services/phoneCompanionApi';
import type { UniversalWorkspaceLaunch } from '../types/database';
import { audioService } from '../services/audio';
import { generateQrMatrix, qrMatrixToSvgPath } from '../utils/qrCodeGenerator';

interface PhoneCompanionViewProps {
  launchRequest?: UniversalWorkspaceLaunch | null;
  voiceAnnounceEnabled: boolean;
  onToggleVoiceAnnounce: () => void;
  onSpeakText?: (text: string) => void;
}

const APP_LAUNCH_PRESETS = [
  { label: 'Messages', pkg: 'com.google.android.apps.messaging' },
  { label: 'Phone Dialer', pkg: 'com.google.android.dialer' },
  { label: 'WhatsApp', pkg: 'com.whatsapp' },
  { label: 'Settings', pkg: 'com.android.settings' },
];

export const PhoneCompanionView: React.FC<PhoneCompanionViewProps> = ({
  launchRequest,
  voiceAnnounceEnabled,
  onToggleVoiceAnnounce,
  onSpeakText,
}) => {
  const [snapshot, setSnapshot] = useState<CompanionDashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterKind, setFilterKind] = useState<'all' | 'messages' | 'calls'>('all');
  const [pairingSession, setPairingSession] = useState<{ code: string; expiresAt: string } | null>(null);
  const [pairingLoading, setPairingLoading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [hostOriginOverride, setHostOriginOverride] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [pendingActionConfirm, setPendingActionConfirm] = useState<{
    deviceId: string;
    actionType: 'dismiss_notification' | 'open_app' | 'find_phone' | 'sync_reminder';
    targetId: string;
    label: string;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [reminderInput, setReminderInput] = useState('');
  const [fileBusy, setFileBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastLaunchIdRef = useRef<string | null>(null);

  const loadSnapshot = async () => {
    try {
      const data = await phoneCompanionApi.getSnapshot();
      setSnapshot(data);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load Android companion bridge status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSnapshot();
    const unsub = phoneCompanionApi.subscribeEvents({
      onSnapshot: (snap) => {
        setSnapshot(snap);
        setLoading(false);
      },
      onTelemetry: (updatedDevice) => {
        setSnapshot((prev) => {
          if (!prev) return prev;
          const exists = prev.devices.some((d) => d.id === updatedDevice.id);
          return {
            ...prev,
            devices: exists
              ? prev.devices.map((d) => (d.id === updatedDevice.id ? updatedDevice : d))
              : [updatedDevice, ...prev.devices],
          };
        });
      },
      onNotification: (notif) => {
        setSnapshot((prev) => {
          if (!prev) return prev;
          if (prev.notifications.some((n) => n.id === notif.id)) return prev;
          return {
            ...prev,
            notifications: [notif, ...prev.notifications].slice(0, 50),
          };
        });
      },
      onActionUpdated: (action) => {
        setSnapshot((prev) => {
          if (!prev) return prev;
          const exists = prev.actions.some((a) => a.id === action.id);
          return {
            ...prev,
            actions: exists
              ? prev.actions.map((a) => (a.id === action.id ? action : a))
              : [action, ...prev.actions].slice(0, 25),
          };
        });
      },
      onFileShared: (file) => {
        setSnapshot((prev) => {
          if (!prev) return prev;
          const existing = prev.sharedFiles || [];
          if (existing.some((f) => f.id === file.id)) return prev;
          return {
            ...prev,
            sharedFiles: [file, ...existing].slice(0, 16),
          };
        });
      },
    });
    return () => unsub();
  }, []);

  const handleGeneratePairing = async () => {
    setPairingLoading(true);
    setError(null);
    try {
      const session = await phoneCompanionApi.createPairingCode();
      setPairingSession(session);
      audioService.playClick();
    } catch (err: any) {
      setError(err?.message || 'Failed to generate pairing code.');
    } finally {
      setPairingLoading(false);
    }
  };

  useEffect(() => {
    if (launchRequest?.workspace !== 'phone_companion') return;
    if (launchRequest.subMode === 'messages') setFilterKind('messages');
    else if (launchRequest.subMode === 'calls') setFilterKind('calls');
    else setFilterKind('all');

    if (launchRequest.id && lastLaunchIdRef.current !== launchRequest.id) {
      lastLaunchIdRef.current = launchRequest.id;
      const prompt = (launchRequest.prompt || '').toLowerCase();
      if (/\b(pair|connect|link|qr)\b/i.test(prompt) || launchRequest.subMode === 'pair') {
        handleGeneratePairing().catch(() => {});
      }
    }
  }, [launchRequest]);

  const activeDevice: PairedDeviceClient | null = snapshot?.devices?.[0] || null;
  const sharedFiles: CompanionSharedFileClient[] = snapshot?.sharedFiles || [];

  const filteredNotifications: CompanionNotificationClient[] = useMemo(() => {
    const list = snapshot?.notifications || [];
    if (filterKind === 'messages') return list.filter((n) => n.kind === 'message');
    if (filterKind === 'calls') return list.filter((n) => n.kind === 'call');
    return list;
  }, [snapshot, filterKind]);

  const bridgeUrl = useMemo(() => {
    if (!pairingSession) return '';
    const cleanBase = (hostOriginOverride || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
    return `${cleanBase}/?companion=1&code=${encodeURIComponent(pairingSession.code)}`;
  }, [pairingSession, hostOriginOverride]);

  const qrSvg = useMemo(() => {
    if (!bridgeUrl) return null;
    try {
      const matrix = generateQrMatrix(bridgeUrl);
      return qrMatrixToSvgPath(matrix);
    } catch {
      return null;
    }
  }, [bridgeUrl]);

  const isLocalhostOrigin = useMemo(() => {
    try {
      const u = new URL(hostOriginOverride || 'http://localhost');
      return u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    } catch {
      return false;
    }
  }, [hostOriginOverride]);

  const handleConfirmSafeAction = async () => {
    if (!pendingActionConfirm) return;
    setActionBusy(true);
    setError(null);
    try {
      await phoneCompanionApi.queueSafeAction({
        ...pendingActionConfirm,
        approvedByUser: true,
      });
      audioService.playSuccess();
      setPendingActionConfirm(null);
      await loadSnapshot();
    } catch (err: any) {
      setError(err?.message || 'Safe phone action could not be queued.');
      audioService.playAlert();
    } finally {
      setActionBusy(false);
    }
  };

  const handleUnpair = async (deviceId: string) => {
    try {
      await phoneCompanionApi.unpairDevice(deviceId);
      audioService.playDeactivate();
      await loadSnapshot();
    } catch (err: any) {
      setError(err?.message || 'Unable to unpair device.');
    }
  };

  const handleSendFileToPhone = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeDevice) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Companion file relay supports files up to 2 MB.');
      return;
    }
    setFileBusy(true);
    setError(null);
    try {
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read selected file.'));
        reader.readAsDataURL(file);
      });
      await phoneCompanionApi.shareFileFromPc({
        deviceId: activeDevice.id,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        dataBase64: dataUrl,
      });
      audioService.playSuccess();
      await loadSnapshot();
    } catch (err: any) {
      setError(err?.message || 'Unable to share file with paired phone.');
    } finally {
      setFileBusy(false);
    }
  };

  const renderBatteryIcon = (pct: number | null, charging: boolean | null) => {
    if (charging) return <BatteryCharging size={20} className="text-emerald-400" />;
    if (pct === null) return <BatteryMedium size={20} className="text-slate-500" />;
    if (pct <= 20) return <BatteryLow size={20} className="text-rose-400" />;
    if (pct <= 60) return <BatteryMedium size={20} className="text-amber-300" />;
    return <BatteryFull size={20} className="text-emerald-400" />;
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-12">
      {/* Top Header */}
      <div className="titanium-panel p-5 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-cyan-300">
            <Smartphone size={20} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Android Phone Companion</h2>
            <p className="text-xs text-slate-400">
              QR + 6-digit authenticated pairing for real battery, connectivity, notifications, file relay, Find My Phone, and user-approved actions.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleVoiceAnnounce}
            className={`px-3 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 ${
              voiceAnnounceEnabled
                ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            {voiceAnnounceEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
            <span>Voice Alerts: {voiceAnnounceEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={handleGeneratePairing}
            disabled={pairingLoading}
            className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
          >
            <Plus size={14} />
            <span>{pairingLoading ? 'Generating...' : 'Pair Android Phone'}</span>
          </button>

          <button
            type="button"
            onClick={loadSnapshot}
            className="p-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
            title="Refresh companion status"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle size={15} className="text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Active QR & 6-Digit Pairing Drawer */}
      {pairingSession && (
        <div className="titanium-panel p-5 rounded-2xl border border-cyan-400/35 bg-cyan-950/15 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <QrCode size={16} className="text-cyan-300" />
                Scan QR Code or Enter 6-Digit Pairing Code on Android
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Scan with your Android camera to launch the instant Web Companion Bridge, or enter the 6-digit code in the native Android app in{' '}
                <code className="text-cyan-200">/android-companion</code>. Expires in 10 minutes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPairingSession(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            {/* Scannable QR SVG Card */}
            <div className="lg:col-span-4 p-4 rounded-xl bg-[#040914] border border-cyan-500/25 flex flex-col items-center justify-center gap-3">
              {qrSvg ? (
                <div className="p-3 rounded-xl bg-white shadow-inner">
                  <svg
                    viewBox={`0 0 ${qrSvg.size} ${qrSvg.size}`}
                    className="w-40 h-40 block"
                    shapeRendering="crispEdges"
                    role="img"
                    aria-label={`QR Code for pairing code ${pairingSession.code}`}
                  >
                    <rect width={qrSvg.size} height={qrSvg.size} fill="#ffffff" />
                    <path d={qrSvg.path} fill="#020617" />
                  </svg>
                </div>
              ) : (
                <div className="w-40 h-40 rounded-xl bg-slate-900 flex items-center justify-center text-xs text-slate-400">
                  QR unavailable for this URL length
                </div>
              )}
              <div className="text-center">
                <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-300 block">
                  One-Time Pairing Code
                </span>
                <div className="text-2xl font-mono font-bold tracking-[0.26em] text-white mt-0.5">
                  {pairingSession.code}
                </div>
                <span className="text-[10px] text-slate-400">
                  Valid until {new Date(pairingSession.expiresAt).toLocaleTimeString()}
                </span>
              </div>
            </div>

            {/* Bridge URL + Host Warning */}
            <div className="lg:col-span-8 p-4 rounded-xl bg-[#040914] border border-slate-800 space-y-3">
              <div className="text-xs font-semibold text-white">Authenticated Companion Endpoint</div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Your phone receives a unique SHA-256 hashed Bearer token upon pairing. Telemetry, calls, and files only sync for scopes you explicitly approve on the phone.
              </p>

              {isLocalhostOrigin && (
                <div className="p-2.5 rounded-lg bg-amber-950/35 border border-amber-500/35 text-[11px] text-amber-200 flex items-start gap-2">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-300" />
                  <span>
                    Current origin uses <strong>localhost</strong>, which cannot be reached directly from a physical phone. Enter your HTTPS preview URL or PC LAN HTTPS URL below so the QR code resolves on your phone.
                  </span>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[10px] font-mono uppercase text-slate-400">
                  Reachable Server Origin (for QR & Native App)
                </label>
                <input
                  type="url"
                  value={hostOriginOverride}
                  onChange={(e) => setHostOriginOverride(e.target.value)}
                  placeholder="https://your-sheikh-ai-host"
                  className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-400/60 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-200 outline-hidden"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={bridgeUrl}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-cyan-200 truncate"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(bridgeUrl).catch(() => {});
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 1800);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white flex items-center gap-1 shrink-0"
                >
                  <Copy size={12} /> {copiedLink ? 'Copied' : 'Copy'}
                </button>
                <a
                  href={bridgeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs flex items-center gap-1 shrink-0"
                >
                  <ExternalLink size={12} /> Open
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Gate for Safe Remote Phone Actions */}
      {pendingActionConfirm && (
        <div className="p-4 rounded-xl bg-amber-950/35 border border-amber-400/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
              <ShieldCheck size={14} /> Confirm Approved Phone Action
            </div>
            <p className="text-xs text-slate-200">
              Approve sending <strong>{pendingActionConfirm.label}</strong> to your paired Android device?
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPendingActionConfirm(null)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={handleConfirmSafeAction}
              className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs"
            >
              {actionBusy ? 'Sending...' : 'Approve & Send'}
            </button>
          </div>
        </div>
      )}

      {/* Truthful Empty State when NO Android Phone is Paired */}
      {!activeDevice ? (
        <div className="titanium-panel p-10 rounded-2xl text-center space-y-4">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-400">
            <Smartphone size={26} />
          </div>
          <div className="space-y-1 max-w-lg mx-auto">
            <h3 className="text-base font-bold text-white">No Android Phone Connected</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              SHEIKH AI never fabricates battery levels, calls, or messages. Generate a QR code or 6-digit pairing key to authenticate your Android phone and see live telemetry.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGeneratePairing}
            disabled={pairingLoading}
            className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-2"
          >
            <Link2 size={15} />
            <span>Generate QR & 6-Digit Pairing Code</span>
          </button>
        </div>
      ) : (
        /* Paired Android Device Telemetry, Actions, File Transfer & Notifications */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Device Telemetry + Safe Actions + File Sharing */}
          <div className="lg:col-span-5 space-y-4">
            <div className="titanium-panel p-5 rounded-2xl space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-white">{activeDevice.deviceName}</h3>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                        activeDevice.connected
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {activeDevice.connected ? 'CONNECTED' : 'DISCONNECTED'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {activeDevice.deviceModel} · {activeDevice.androidVersion}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleUnpair(activeDevice.id)}
                  className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20"
                  title="Disconnect & Revoke Device Token"
                >
                  <Trash2 size={14} />
                </button>
              </div>

              {/* Battery & Connectivity Cards */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-[#050b18] border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase text-slate-400">Battery</span>
                    {renderBatteryIcon(
                      activeDevice.telemetry?.batteryPercent ?? null,
                      activeDevice.telemetry?.isCharging ?? null
                    )}
                  </div>
                  {activeDevice.permissions.battery &&
                  activeDevice.telemetry?.batteryPercent !== null &&
                  activeDevice.telemetry?.batteryPercent !== undefined ? (
                    <>
                      <div className="text-2xl font-bold font-mono text-white">
                        {activeDevice.telemetry.batteryPercent}%
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {activeDevice.telemetry.isCharging
                          ? `Charging (${activeDevice.telemetry.chargingType.toUpperCase()})`
                          : 'On Battery'}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500">
                      {activeDevice.permissions.battery ? 'Awaiting telemetry' : 'Permission disabled'}
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-[#050b18] border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase text-slate-400">Network</span>
                    {activeDevice.connected ? (
                      <Wifi size={18} className="text-cyan-300" />
                    ) : (
                      <WifiOff size={18} className="text-slate-500" />
                    )}
                  </div>
                  {activeDevice.permissions.connectivity && activeDevice.telemetry ? (
                    <>
                      <div className="text-lg font-bold font-mono uppercase text-white">
                        {activeDevice.telemetry.networkType}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {activeDevice.telemetry.wifiSsid ||
                          (activeDevice.connected
                            ? 'Synced live'
                            : 'Last seen ' + new Date(activeDevice.lastSeenAt).toLocaleTimeString())}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500">
                      {activeDevice.permissions.connectivity ? 'Awaiting sync' : 'Permission disabled'}
                    </div>
                  )}
                </div>
              </div>

              {/* Explicit Permission Summary */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
                <div className="text-[10px] font-mono uppercase text-slate-400">Granted Permissions</div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['battery', 'Battery'],
                      ['connectivity', 'Connectivity'],
                      ['notifications', 'Notifications'],
                      ['calls', 'Calls'],
                      ['messages', 'Messages'],
                      ['safeActions', 'Safe Actions'],
                    ] as const
                  ).map(([key, label]) => (
                    <span
                      key={key}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                        activeDevice.permissions[key]
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-slate-900 border-slate-800 text-slate-500'
                      }`}
                    >
                      {label}: {activeDevice.permissions[key] ? 'ON' : 'OFF'}
                    </span>
                  ))}
                </div>
              </div>

              {/* Safe User-Approved Controls: Find My Phone + App Launch + Reminder Sync */}
              {activeDevice.permissions.safeActions && (
                <div className="space-y-3 pt-2 border-t border-slate-800/80">
                  <div className="text-[10px] font-mono uppercase text-slate-400">
                    Remote Phone Controls (Approval Required)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPendingActionConfirm({
                          deviceId: activeDevice.id,
                          actionType: 'find_phone',
                          targetId: 'ring',
                          label: `Ring & Ping ${activeDevice.deviceName} (Find My Phone)`,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-[11px] text-cyan-200 font-medium flex items-center gap-1"
                    >
                      <Bell size={12} /> Find My Phone
                    </button>
                    {APP_LAUNCH_PRESETS.map((preset) => (
                      <button
                        key={preset.pkg}
                        type="button"
                        onClick={() =>
                          setPendingActionConfirm({
                            deviceId: activeDevice.id,
                            actionType: 'open_app',
                            targetId: preset.pkg,
                            label: `Open ${preset.label}`,
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200"
                      >
                        Open {preset.label}
                      </button>
                    ))}
                  </div>

                  {/* Quick Calendar / Reminder Sync */}
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={reminderInput}
                      onChange={(e) => setReminderInput(e.target.value)}
                      placeholder="Sync reminder to phone (e.g., Team standup 5 PM)..."
                      className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200 outline-hidden"
                    />
                    <button
                      type="button"
                      disabled={!reminderInput.trim()}
                      onClick={() => {
                        const text = reminderInput.trim();
                        if (!text) return;
                        setPendingActionConfirm({
                          deviceId: activeDevice.id,
                          actionType: 'sync_reminder',
                          targetId: text,
                          label: `Sync reminder "${text}" to ${activeDevice.deviceName}`,
                        });
                        setReminderInput('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/40 text-[11px] text-cyan-200 disabled:opacity-40 flex items-center gap-1 shrink-0"
                    >
                      <CalendarClock size={12} /> Sync
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* PC <-> Android File Relay Card */}
            <div className="titanium-panel p-5 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-white flex items-center gap-2">
                  <FolderSync size={14} className="text-cyan-300" />
                  Phone ↔ PC File Sharing
                </h3>
                <button
                  type="button"
                  disabled={fileBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-[11px] text-cyan-200 flex items-center gap-1"
                >
                  <FileUp size={12} /> {fileBusy ? 'Sending...' : 'Send to Phone'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={handleSendFileToPhone}
                />
              </div>

              {sharedFiles.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Share documents or photos between this desktop and your paired Android phone (up to 2 MB instant relay).
                </p>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {sharedFiles.map((f) => (
                    <div
                      key={f.id}
                      className="p-2.5 rounded-lg bg-[#050b18] border border-slate-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="text-slate-200 font-medium truncate">{f.name}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {f.direction === 'phone_to_pc' ? 'Phone → PC' : 'PC → Phone'} · {Math.max(1, Math.round(f.sizeBytes / 1024))} KB
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={`/api/companion/files/${encodeURIComponent(f.id)}/download`}
                          className="p-1.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 hover:text-cyan-200"
                          title="Download file"
                        >
                          <Download size={12} />
                        </a>
                        <button
                          type="button"
                          onClick={() => phoneCompanionApi.deleteSharedFile(f.id).then(loadSnapshot).catch(() => {})}
                          className="p-1.5 rounded bg-slate-900 border border-slate-700 text-slate-400 hover:text-rose-300"
                          title="Remove"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Authorized Calls & Message Notifications Feed */}
          <div className="lg:col-span-7 titanium-panel p-5 rounded-2xl flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Bell size={15} className="text-cyan-300" />
                Authorized Phone Notifications
              </h3>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['all', 'All'],
                    ['messages', 'Messages'],
                    ['calls', 'Calls'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilterKind(id)}
                    className={`px-2.5 py-1 rounded-lg text-xs border ${
                      filterKind === id
                        ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200 font-semibold'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredNotifications.length === 0 ? (
              <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-center p-6 rounded-xl bg-[#040914] border border-slate-800/80 space-y-2">
                <CheckCircle2 size={24} className="text-slate-600" />
                <div className="text-xs font-medium text-slate-300">No active notifications</div>
                <p className="text-[11px] text-slate-500 max-w-sm">
                  Authorized call and message notifications forwarded from your paired Android phone will appear here in real time.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {filteredNotifications.map((notif) => (
                  <div
                    key={notif.id}
                    className="p-3.5 rounded-xl bg-[#050b18] border border-slate-800 hover:border-cyan-500/30 transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`p-2 rounded-lg shrink-0 ${
                          notif.kind === 'call'
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                        }`}
                      >
                        {notif.kind === 'call' ? <PhoneIncoming size={15} /> : <MessageSquare size={15} />}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-white truncate">{notif.sender}</span>
                          <span className="text-[10px] font-mono text-cyan-300/80">{notif.appName}</span>
                          <span className="text-[10px] text-slate-500">
                            {new Date(notif.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        {notif.callerNumber && (
                          <div className="text-[11px] font-mono text-slate-400">{notif.callerNumber}</div>
                        )}
                        {notif.body && (
                          <p className="text-xs text-slate-300 leading-relaxed break-words">{notif.body}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onSpeakText && (
                        <button
                          type="button"
                          onClick={() =>
                            onSpeakText(
                              notif.kind === 'call'
                                ? `Incoming call from ${notif.sender} via ${notif.appName}.`
                                : `Message from ${notif.sender} on ${notif.appName}: ${notif.body}`
                            )
                          }
                          className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-cyan-300 hover:text-cyan-200"
                          title="Read aloud"
                        >
                          <Volume2 size={13} />
                        </button>
                      )}
                      {notif.canDismiss && activeDevice.permissions.safeActions && (
                        <button
                          type="button"
                          onClick={() =>
                            setPendingActionConfirm({
                              deviceId: activeDevice.id,
                              actionType: 'dismiss_notification',
                              targetId: notif.id,
                              label: `Dismiss notification from ${notif.sender}`,
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-400/40 text-[11px] text-slate-300"
                        >
                          Dismiss
                        </button>
                      )}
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

