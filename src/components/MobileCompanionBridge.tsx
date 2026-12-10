import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Download,
  FileUp,
  Link2,
  Send,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react';
import {
  CompanionPermissionsClient,
  CompanionSharedFileClient,
  phoneCompanionApi,
} from '../services/phoneCompanionApi';

const TOKEN_STORAGE_KEY = 'sheikh_companion_device_token_v1';
const DEVICE_NAME_KEY = 'sheikh_companion_device_name_v1';

function triggerFindMyPhoneRing() {
  try {
    navigator.vibrate?.([300, 120, 300, 120, 450]);
  } catch {}
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now + i * 0.45);
      osc.frequency.setValueAtTime(1174.66, now + i * 0.45 + 0.16);
      gain.gain.setValueAtTime(0.001, now + i * 0.45);
      gain.gain.exponentialRampToValueAtTime(0.28, now + i * 0.45 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.45 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.45);
      osc.stop(now + i * 0.45 + 0.38);
    }
  } catch {}
}

export const MobileCompanionBridge: React.FC = () => {
  const initialCode =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('code') || ''
      : '';

  const [code, setCode] = useState(initialCode);
  const [deviceName, setDeviceName] = useState(() => {
    try {
      return localStorage.getItem(DEVICE_NAME_KEY) || 'My Android Phone';
    } catch {
      return 'My Android Phone';
    }
  });
  const [deviceToken, setDeviceToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [permissions, setPermissions] = useState<CompanionPermissionsClient>({
    battery: true,
    connectivity: true,
    notifications: true,
    calls: true,
    messages: true,
    safeActions: true,
    camera: false,
    microphone: false,
    clipboard: false,
    files: true,
  });
  const [wsLive, setWsLive] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [batteryText, setBatteryText] = useState<string>('Reading device battery...');
  const [networkText, setNetworkText] = useState<string>('Checking network...');
  const [busy, setBusy] = useState(false);
  const [ringActive, setRingActive] = useState(false);
  const [syncedReminders, setSyncedReminders] = useState<string[]>([]);
  const [sharedFiles, setSharedFiles] = useState<CompanionSharedFileClient[]>([]);
  const fileUploadRef = useRef<HTMLInputElement | null>(null);

  const [notifKind, setNotifKind] = useState<'message' | 'call'>('message');
  const [notifSender, setNotifSender] = useState('');
  const [notifBody, setNotifBody] = useState('');

  const buildTelemetryPayload = async () => {
    let batteryPercent: number | null = null;
    let isCharging: boolean | null = null;
    try {
      const navAny = navigator as any;
      if (typeof navAny.getBattery === 'function') {
        const bat = await navAny.getBattery();
        batteryPercent = Math.round(bat.level * 100);
        isCharging = Boolean(bat.charging);
        setBatteryText(`${batteryPercent}%${isCharging ? ' (Charging)' : ''}`);
      } else {
        setBatteryText('Battery API unavailable in this browser');
      }
    } catch {
      setBatteryText('Battery API restricted');
    }

    const conn = (navigator as any).connection;
    const eff = String(conn?.type || conn?.effectiveType || '').toLowerCase();
    const networkType: 'wifi' | '5g' | '4g' | '3g' | 'offline' | 'unknown' = !navigator.onLine
      ? 'offline'
      : eff.includes('wifi')
      ? 'wifi'
      : eff.includes('5g')
      ? '5g'
      : eff.includes('4g')
      ? '4g'
      : eff.includes('3g')
      ? '3g'
      : 'unknown';
    setNetworkText(navigator.onLine ? networkType.toUpperCase() : 'OFFLINE');

    return {
      batteryPercent,
      isCharging,
      chargingType: (isCharging ? 'usb' : 'none') as 'usb' | 'none',
      networkType,
      isOnline: navigator.onLine,
      deviceModel: navigator.userAgent.includes('Android') ? 'Android Browser Companion' : 'Mobile Web Companion',
      androidVersion: navigator.userAgent.match(/Android\s[\d.]+/)?.[0] || 'Web Bridge',
      permissions,
    };
  };

  const handleIncomingAction = async (token: string, act: any) => {
    if (act.actionType === 'find_phone') {
      triggerFindMyPhoneRing();
      setRingActive(true);
      window.setTimeout(() => setRingActive(false), 6000);
    } else if (act.actionType === 'sync_reminder' && act.targetId) {
      setSyncedReminders((prev) => [act.targetId, ...prev.filter((r) => r !== act.targetId)].slice(0, 8));
    } else if (act.actionType === 'clipboard_sync' && act.targetId && permissions.clipboard) {
      await navigator.clipboard?.writeText(String(act.targetId)).catch(() => {});
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'action:ack',
          eventId: `ack_${act.id}`,
          actionId: act.id,
          status: 'completed',
          resultMessage: `Executed "${act.label}" via live WebSocket.`,
        })
      );
    } else {
      await phoneCompanionApi.ackAction(
        token,
        act.id,
        'completed',
        `Acknowledged "${act.label}" on paired companion.`
      );
    }
    setStatusMsg(`Executed approved action: ${act.label}`);
  };

  useEffect(() => {
    if (!deviceToken) {
      setWsLive(false);
      return;
    }
    let cancelled = false;
    let reconnectTimer: number | null = null;

    const connectWs = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${proto}//${window.location.host}/api/device-ws?role=android&token=${encodeURIComponent(deviceToken)}`
      );
      wsRef.current = ws;

      ws.onopen = async () => {
        if (cancelled) {
          ws.close();
          return;
        }
        setWsLive(true);
        const payload = await buildTelemetryPayload();
        ws.send(
          JSON.stringify({
            type: 'telemetry',
            eventId: `tel_${Date.now()}`,
            payload,
          })
        );
      };

      ws.onmessage = async (ev) => {
        try {
          const msg = JSON.parse(String(ev.data || '{}'));
          if (msg.type === 'action:queued' && msg.action) {
            await handleIncomingAction(deviceToken, msg.action);
          }
        } catch {}
      };

      ws.onclose = (ev) => {
        setWsLive(false);
        wsRef.current = null;
        if (ev.code === 4401 || ev.code === 4403) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setDeviceToken(null);
          setErrorMsg('Device authorization was revoked in SHEIKH AI.');
          return;
        }
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connectWs, 4000);
        }
      };
    };

    connectWs();

    const tick = async () => {
      if (cancelled) return;
      try {
        const payload = await buildTelemetryPayload();
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'telemetry',
              eventId: `tel_${Date.now()}`,
              payload,
            })
          );
        } else {
          await phoneCompanionApi.pushTelemetry(deviceToken, payload);
        }
        const { actions } = await phoneCompanionApi.pollPendingActions(deviceToken);
        for (const act of actions) {
          await handleIncomingAction(deviceToken, act);
        }
        const filesRes = await phoneCompanionApi.listFilesForPhone(deviceToken).catch(() => ({ files: [] }));
        if (!cancelled && Array.isArray(filesRes.files)) {
          setSharedFiles(filesRes.files);
        }
      } catch (err: any) {
        if (String(err?.message || '').includes('401')) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setDeviceToken(null);
          setErrorMsg('Device was unpaired from SHEIKH AI.');
        }
      }
    };
    tick();
    const interval = window.setInterval(tick, 12000);
    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      window.clearInterval(interval);
      try {
        wsRef.current?.close(1000, 'Companion unmount');
      } catch {}
      wsRef.current = null;
    };
  }, [deviceToken, permissions]);

  const handlePair = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await phoneCompanionApi.completePairing({
        code: code.trim(),
        deviceName: deviceName.trim() || 'My Android Phone',
        deviceModel: navigator.userAgent.includes('Android') ? 'Android Mobile' : 'Mobile Companion',
        androidVersion: navigator.userAgent.match(/Android\s[\d.]+/)?.[0] || 'Android Web Bridge',
        platform: 'android_web_bridge',
        permissions,
      });
      localStorage.setItem(TOKEN_STORAGE_KEY, res.deviceToken);
      localStorage.setItem(DEVICE_NAME_KEY, deviceName.trim() || 'My Android Phone');
      setDeviceToken(res.deviceToken);
      setStatusMsg('Paired securely with SHEIKH AI! Live telemetry sync is now active.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Pairing failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleForwardAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviceToken || !notifSender.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await phoneCompanionApi.pushNotification(deviceToken, {
        kind: notifKind,
        appName: notifKind === 'call' ? 'Phone' : 'Messages',
        sender: notifSender.trim(),
        title: notifSender.trim(),
        body: notifBody.trim() || (notifKind === 'call' ? 'Incoming phone call' : ''),
      });
      setStatusMsg(`Forwarded authorized ${notifKind} alert to SHEIKH AI.`);
      setNotifSender('');
      setNotifBody('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not forward notification.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadPhoneFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !deviceToken) return;
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('Files up to 2 MB are supported.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected file.'));
        reader.readAsDataURL(file);
      });
      await phoneCompanionApi.shareFileFromPhone(deviceToken, {
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        dataBase64: dataUrl,
      });
      setStatusMsg(`Sent "${file.name}" to SHEIKH AI.`);
      const filesRes = await phoneCompanionApi.listFilesForPhone(deviceToken).catch(() => ({ files: [] }));
      setSharedFiles(filesRes.files);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to upload file.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#02050d] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#070e1d] border border-cyan-500/25 p-6 space-y-5 shadow-[0_0_60px_rgba(6,182,212,0.12)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-300">
              <Smartphone size={22} />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">SHEIKH AI Companion Bridge</h1>
              <p className="text-xs text-slate-400">Authenticated Android Device Pairing</p>
            </div>
          </div>
          {deviceToken && (
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-mono border ${
                wsLive
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                  : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
              }`}
            >
              {wsLive ? 'WS CONNECTED' : 'RECONNECTING'}
            </span>
          )}
        </div>

        {ringActive && (
          <div className="p-3.5 rounded-xl bg-amber-500/20 border border-amber-400/60 text-xs text-amber-100 flex items-center gap-2 animate-pulse">
            <BellRing size={16} className="text-amber-300 shrink-0" />
            <span><strong>Find My Phone Ping:</strong> SHEIKH AI triggered a device ring alert.</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle size={14} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {statusMsg && (
          <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 size={14} className="shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {!deviceToken ? (
          <form onSubmit={handlePair} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 font-medium">6-Digit Pairing Code</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-4 py-2.5 text-center font-mono text-xl tracking-[0.3em] text-white outline-hidden"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 font-medium">Device Name</label>
              <input
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-3.5 py-2 text-xs text-white outline-hidden"
              />
            </div>

            <div className="space-y-2 p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
              <div className="text-[11px] font-semibold text-cyan-300 flex items-center gap-1.5">
                <ShieldCheck size={13} /> Explicit Permissions to Share
              </div>
              {(
                [
                  ['battery', 'Battery percentage & charging status'],
                  ['connectivity', 'Network type & online connectivity'],
                  ['notifications', 'Authorized notifications'],
                  ['calls', 'Incoming call alerts'],
                  ['messages', 'Message notifications'],
                  ['files', 'File sharing bridge (PC <-> Phone)'],
                  ['clipboard', 'Clipboard sync (Opt-in)'],
                  ['microphone', 'Microphone permission ready (Opt-in)'],
                  ['camera', 'Camera permission ready (Opt-in)'],
                  ['safeActions', 'Allow user-approved Find My Phone & actions'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(permissions[key])}
                    onChange={(e) => setPermissions((p) => ({ ...p, [key]: e.target.checked }))}
                    className="accent-cyan-400"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <button
              type="submit"
              disabled={busy || code.length < 6}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Link2 size={15} />
              <span>{busy ? 'Pairing...' : 'Pair This Phone with SHEIKH AI'}</span>
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                  <BatteryCharging size={12} className="text-emerald-400" /> BATTERY
                </span>
                <div className="text-xs font-semibold text-white">{batteryText}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                  <Wifi size={12} className="text-cyan-400" /> NETWORK
                </span>
                <div className="text-xs font-semibold text-white">{networkText}</div>
              </div>
            </div>

            {syncedReminders.length > 0 && (
              <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 space-y-1.5">
                <div className="text-[11px] font-semibold text-cyan-300 flex items-center gap-1">
                  <CalendarClock size={12} /> Synced Reminders
                </div>
                {syncedReminders.map((r, i) => (
                  <div key={i} className="text-xs text-slate-200">
                    • {r}
                  </div>
                ))}
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">File Sharing with Desktop</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileUploadRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[11px] flex items-center gap-1"
                >
                  <FileUp size={12} /> Send File
                </button>
                <input ref={fileUploadRef} type="file" className="hidden" onChange={handleUploadPhoneFile} />
              </div>
              {sharedFiles.length > 0 && (
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {sharedFiles.map((f) => (
                    <div key={f.id} className="flex items-center justify-between text-[11px] text-slate-300">
                      <span className="truncate">{f.name}</span>
                      <a
                        href={`/api/companion/files/${encodeURIComponent(f.id)}/download`}
                        className="text-cyan-300 flex items-center gap-1 shrink-0"
                      >
                        <Download size={11} /> Get
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleForwardAlert} className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2.5">
              <div className="text-xs font-semibold text-white">Send Authorized Notification to SHEIKH AI</div>
              <div className="flex gap-2">
                {(['message', 'call'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setNotifKind(k)}
                    className={`flex-1 py-1.5 rounded-lg text-xs border capitalize ${
                      notifKind === k
                        ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200 font-semibold'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
              <input
                type="text"
                required
                value={notifSender}
                onChange={(e) => setNotifSender(e.target.value)}
                placeholder={notifKind === 'call' ? 'Caller name...' : 'Sender name...'}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white outline-hidden"
              />
              {notifKind === 'message' && (
                <input
                  type="text"
                  value={notifBody}
                  onChange={(e) => setNotifBody(e.target.value)}
                  placeholder="Message preview..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white outline-hidden"
                />
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Send size={13} /> Forward to SHEIKH AI
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                localStorage.removeItem(TOKEN_STORAGE_KEY);
                setDeviceToken(null);
                setStatusMsg('Disconnected locally.');
              }}
              className="w-full py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs font-medium"
            >
              Disconnect Phone
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

