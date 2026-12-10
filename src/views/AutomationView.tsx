import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { User } from 'firebase/auth';
import {
  Activity,
  AlarmClock,
  Bell,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  LogIn,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Workflow,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  AIOrbState,
  AutomationRoutine,
  BackgroundJobItem,
  BackgroundJobType,
  ProactiveDashboardPayload,
  ProactivePreferencesItem,
  ScheduleType,
  SystemNotification,
  VoiceLanguageCode,
  WorkflowActionType,
  WorkflowConditionType,
  WorkflowTriggerType,
} from '../types/database';
import { audioService } from '../services/audio';
import { proactiveApi } from '../services/proactiveApi';
import { requestFcmWebPushToken } from '../lib/firebase';
import { ConfirmActionModal } from '../components/ConfirmActionModal';
import { ContinuityAndBriefingPanel } from '../components/ContinuityAndBriefingPanel';

interface AutomationViewProps {
  routines: AutomationRoutine[];
  onToggleRoutine: (id: string) => void;
  onRunRoutine: (name: string) => void;
  onAddRoutine?: (routine: AutomationRoutine) => void;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  getIdToken: () => Promise<string | null>;
  workspaceAccessToken?: string | null;
  onOrbStateChange: (state: AIOrbState) => void;
  onNotify: (title: string, message: string, type: SystemNotification['type']) => void;
  onDashboardSynced?: (payload: ProactiveDashboardPayload) => void;
}

type StudioSubTab = 'overview' | 'jobs' | 'reminders' | 'studio' | 'monitors' | 'notifications';

const COMMON_TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'Asia/Dubai',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

const PROACTIVE_FEATURE_TOGGLES: Array<{
  key: keyof Pick<
    ProactivePreferencesItem,
    | 'dailyMorningBriefing'
    | 'eveningSummary'
    | 'dailyScheduleOverview'
    | 'deadlineAlerts'
    | 'taskReminders'
    | 'weeklyProductivityReport'
    | 'scheduledResearch'
    | 'websiteMonitoring'
    | 'recurringTaskTracking'
    | 'followUpNotifications'
  >;
  label: string;
  desc: string;
}> = [
  { key: 'dailyMorningBriefing', label: 'Daily Morning Briefing', desc: 'Synthesizes schedule, tasks, deadlines, and alerts at morning briefing time.' },
  { key: 'eveningSummary', label: 'Evening Activity Summary', desc: 'Recaps completed work, pending follow-ups, and background run outcomes.' },
  { key: 'dailyScheduleOverview', label: 'Daily Schedule Overview', desc: 'Includes verified upcoming Calendar events when foreground OAuth is attached.' },
  { key: 'deadlineAlerts', label: 'Upcoming Deadline Alerts', desc: 'Periodically checks Task Memory deadlines and surfaces advance alerts.' },
  { key: 'taskReminders', label: 'Important Task Reminders', desc: 'Fires persistent one-time and recurring task-linked reminders.' },
  { key: 'weeklyProductivityReport', label: 'Weekly Productivity Reports', desc: 'Generates weekly execution metrics and recommended next priorities.' },
  { key: 'scheduledResearch', label: 'Scheduled Research', desc: 'Runs grounded web updates on approved project topics when enabled.' },
  { key: 'websiteMonitoring', label: 'Approved Website Monitoring', desc: 'Polls authorized public URLs safely with robots.txt and hash verification.' },
  { key: 'recurringTaskTracking', label: 'Recurring Task Tracking', desc: 'Maintains recurring schedules across server restarts cleanly.' },
  { key: 'followUpNotifications', label: 'Follow-Up Notifications', desc: 'Pushes proactive follow-up alerts to In-App, Web Push, and Android FCM.' },
];

export const AutomationView: React.FC<AutomationViewProps> = ({
  routines,
  onToggleRoutine,
  onRunRoutine,
  onAddRoutine,
  user,
  authLoading,
  onSignIn,
  getIdToken,
  workspaceAccessToken,
  onOrbStateChange,
  onNotify,
  onDashboardSynced,
}) => {
  const [subTab, setSubTab] = useState<StudioSubTab>('overview');
  const [dashboard, setDashboard] = useState<ProactiveDashboardPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Briefings state
  const [selectedBriefingId, setSelectedBriefingId] = useState<number | null>(null);

  // Job builder state
  const [jobTitle, setJobTitle] = useState('');
  const [jobDesc, setJobDesc] = useState('');
  const [jobType, setJobType] = useState<BackgroundJobType>('research');
  const [jobScheduleType, setJobScheduleType] = useState<ScheduleType>('daily');
  const [jobTimeOfDay, setJobTimeOfDay] = useState('09:00');
  const [jobDayOfWeek, setJobDayOfWeek] = useState<number>(1);
  const [jobDayOfMonth, setJobDayOfMonth] = useState<number>(1);
  const [jobIntervalMinutes, setJobIntervalMinutes] = useState<number>(60);
  const [jobCronExpr, setJobCronExpr] = useState('0 9 * * 1');
  const [jobRunAtLocal, setJobRunAtLocal] = useState('');
  const [jobTimezone, setJobTimezone] = useState(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  });
  const [jobMaxRetries, setJobMaxRetries] = useState(3);

  // Smart reminder state
  const [reminderNL, setReminderNL] = useState('');
  const [parsedPreview, setParsedPreview] = useState<{
    title: string;
    recurrenceType: string;
    scheduleLabel: string;
    timezone: string;
    nextTriggerAt: string | null;
  } | null>(null);

  // Workflow Studio builder state
  const [wfNaturalPrompt, setWfNaturalPrompt] = useState('');
  const [wfCompileNote, setWfCompileNote] = useState<string | null>(null);
  const [wfName, setWfName] = useState('');
  const [wfDesc, setWfDesc] = useState('');
  const [wfTrigger, setWfTrigger] = useState<WorkflowTriggerType>('new_task');
  const [wfCondition, setWfCondition] = useState<WorkflowConditionType>('always');
  const [wfCondParam, setWfCondParam] = useState('');
  const [wfAction, setWfAction] = useState<WorkflowActionType>('send_notification');
  const [wfActionTitle, setWfActionTitle] = useState('');
  const [wfActionDetail, setWfActionDetail] = useState('');
  const [wfExternalPerm, setWfExternalPerm] = useState(false);

  // Web Monitor builder state
  const [monitorUrl, setMonitorUrl] = useState('');
  const [monitorInterval, setMonitorInterval] = useState(60);
  const [monitorRobots, setMonitorRobots] = useState(true);

  // Push Registration state
  const [androidTokenInput, setAndroidTokenInput] = useState('');
  const [androidDeviceLabel, setAndroidDeviceLabel] = useState('Android Executive Phone');
  const [pushStatusNote, setPushStatusNote] = useState<string | null>(null);

  // Legacy Local Quick Routine modal state
  const [runningRoutineId, setRunningRoutineId] = useState<string | null>(null);
  const [isRoutineModalOpen, setIsRoutineModalOpen] = useState(false);
  const [newRoutineTitle, setNewRoutineTitle] = useState('');
  const [newRoutineDesc, setNewRoutineDesc] = useState('');
  const [newRoutineTrigger, setNewRoutineTrigger] = useState('Daily at 08:00');
  const [newRoutineAction, setNewRoutineAction] = useState('Synthesize intelligence summary');
  const [newRoutineCat, setNewRoutineCat] = useState<'Morning' | 'Security' | 'Focus' | 'Maintenance'>('Focus');

  // Confirmation modal state
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    title: string;
    description: string;
    impactSummary?: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadDashboard = async (silent = false) => {
    const token = await getIdToken();
    if (!token) return;
    if (!silent) setLoading(true);
    try {
      const data = await proactiveApi.getDashboard(token);
      setDashboard(data);
      onDashboardSynced?.(data);
      if (data.preferences?.timezone) {
        setJobTimezone(data.preferences.timezone);
      }
      if (data.briefings.length > 0 && !selectedBriefingId) {
        setSelectedBriefingId(data.briefings[0].id);
      }
    } catch (err: any) {
      setBanner({ kind: 'error', text: err?.message || 'Unable to load Proactive AI Dashboard.' });
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      loadDashboard();
    } else {
      setDashboard(null);
    }
  }, [user?.uid]);

  const withBusy = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    setBanner(null);
    try {
      await fn();
    } catch (err: any) {
      setBanner({ kind: 'error', text: err?.message || 'Operation failed.' });
      audioService.playAlert();
    } finally {
      setBusyKey(null);
    }
  };

  const handleTogglePreference = async (patch: Partial<ProactivePreferencesItem>) => {
    const token = await getIdToken();
    if (!token) return;
    await withBusy('prefs', async () => {
      const prefs = await proactiveApi.updatePreferences(token, patch);
      setDashboard((prev) => (prev ? { ...prev, preferences: prefs } : prev));
      await loadDashboard(true);
    });
  };

  const handleGenerateBriefing = async (briefingType: 'morning' | 'evening' | 'weekly') => {
    const token = await getIdToken();
    if (!token) return;
    onOrbStateChange('executing');
    await withBusy(`briefing_${briefingType}`, async () => {
      const b = await proactiveApi.generateBriefing(token, briefingType, {
        googleAccessToken: workspaceAccessToken,
      });
      setSelectedBriefingId(b.id);
      await loadDashboard(true);
      audioService.playSuccess();
      setBanner({ kind: 'success', text: `Generated ${briefingType} briefing (${b.verifiedSourcesCount} verified items).` });
      onNotify('Briefing Ready', `SHEIKH AI generated your ${briefingType} executive briefing.`, 'success');
    });
    onOrbStateChange('idle');
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jobTitle.trim()) return;
    const token = await getIdToken();
    if (!token) return;

    await withBusy('create_job', async () => {
      const scheduleConfig: Record<string, unknown> = { timeOfDay: jobTimeOfDay };
      if (jobScheduleType === 'weekly') scheduleConfig.daysOfWeek = [jobDayOfWeek];
      if (jobScheduleType === 'monthly') scheduleConfig.dayOfMonth = jobDayOfMonth;
      if (jobScheduleType === 'interval') scheduleConfig.intervalMinutes = jobIntervalMinutes;
      if (jobScheduleType === 'cron') scheduleConfig.cronExpression = jobCronExpr;
      if (jobScheduleType === 'once') {
        scheduleConfig.runAtIso = jobRunAtLocal
          ? new Date(jobRunAtLocal).toISOString()
          : new Date(Date.now() + 15 * 60_000).toISOString();
      }

      await proactiveApi.createJob(token, {
        title: jobTitle.trim(),
        description: jobDesc.trim(),
        jobType,
        scheduleType: jobScheduleType,
        scheduleConfig,
        timezone: jobTimezone,
        maxRetries: jobMaxRetries,
      });
      setJobTitle('');
      setJobDesc('');
      await loadDashboard(true);
      audioService.playSuccess();
      setBanner({ kind: 'success', text: 'Scheduled persistent background job.' });
    });
  };

  const handleParseReminder = async () => {
    if (!reminderNL.trim()) return;
    const token = await getIdToken();
    if (!token) return;
    await withBusy('parse_rem', async () => {
      const parsed = await proactiveApi.parseReminder(
        token,
        reminderNL.trim(),
        dashboard?.preferences.timezone || jobTimezone
      );
      setParsedPreview(parsed);
    });
  };

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderNL.trim()) return;
    const token = await getIdToken();
    if (!token) return;
    await withBusy('create_rem', async () => {
      const rem = await proactiveApi.createReminder(token, {
        naturalLanguage: reminderNL.trim(),
        timezone: dashboard?.preferences.timezone || jobTimezone,
      });
      setReminderNL('');
      setParsedPreview(null);
      await loadDashboard(true);
      audioService.playSuccess();
      setBanner({ kind: 'success', text: `Scheduled reminder "${rem.title}" (${rem.scheduleLabel}).` });
    });
  };

  const executeCreateWorkflow = async () => {
    const token = await getIdToken();
    if (!token) return;
    await withBusy('create_wf', async () => {
      const conditionConfig: Record<string, unknown> = {};
      if (wfCondition === 'data_contains') conditionConfig.keyword = wfCondParam || 'urgent';
      if (wfCondition === 'task_status') conditionConfig.status = wfCondParam || 'pending';
      if (wfCondition === 'time_window') {
        conditionConfig.startHour = 8;
        conditionConfig.endHour = 20;
      }

      const actionConfig: Record<string, unknown> = {
        title: wfActionTitle || `Automation: ${wfName}`,
        message: wfActionDetail || undefined,
        subject: wfActionTitle || `Draft: ${wfName}`,
        body: wfActionDetail || undefined,
        topic: wfActionTitle || wfName,
        taskTitle: wfActionTitle || wfName,
        reminderText: wfActionDetail || `Follow up on ${wfName} in 1 hour`,
      };

      await proactiveApi.createWorkflow(token, {
        name: wfName.trim(),
        description: wfDesc.trim(),
        triggerType: wfTrigger,
        triggerConfig: wfTrigger === 'schedule' ? { scheduleType: 'daily', scheduleConfig: { timeOfDay: '09:00' } } : {},
        conditionType: wfCondition,
        conditionConfig,
        actionType: wfAction,
        actionConfig,
        requiresApproval: wfAction === 'prepare_draft',
        externalPermissionGranted: wfExternalPerm,
      });

      setWfName('');
      setWfDesc('');
      setWfActionTitle('');
      setWfActionDetail('');
      setWfExternalPerm(false);
      await loadDashboard(true);
      audioService.playSuccess();
      setBanner({ kind: 'success', text: 'Automation Studio workflow activated.' });
    });
  };

  const handleCompileWorkflowPrompt = async () => {
    const prompt = wfNaturalPrompt.trim();
    if (!prompt) return;
    const token = await getIdToken().catch(() => null);
    await withBusy('compile_wf', async () => {
      const { blueprint, latencyMs } = await proactiveApi.compileWorkflow(token, prompt);
      setWfName(blueprint.name);
      setWfDesc(blueprint.description);
      setWfTrigger(blueprint.triggerType);
      setWfCondition(blueprint.conditionType);
      const condKeyword =
        typeof blueprint.conditionConfig?.keyword === 'string'
          ? blueprint.conditionConfig.keyword
          : typeof blueprint.conditionConfig?.status === 'string'
            ? blueprint.conditionConfig.status
            : '';
      setWfCondParam(condKeyword);
      setWfAction(blueprint.actionType);
      const actionTitle =
        typeof blueprint.actionConfig?.title === 'string'
          ? blueprint.actionConfig.title
          : typeof blueprint.actionConfig?.topic === 'string'
            ? blueprint.actionConfig.topic
            : typeof blueprint.actionConfig?.subject === 'string'
              ? blueprint.actionConfig.subject
              : blueprint.name;
      const actionDetail =
        typeof blueprint.actionConfig?.message === 'string'
          ? blueprint.actionConfig.message
          : typeof blueprint.actionConfig?.body === 'string'
            ? blueprint.actionConfig.body
            : typeof blueprint.actionConfig?.reminderText === 'string'
              ? blueprint.actionConfig.reminderText
              : blueprint.description;
      setWfActionTitle(actionTitle);
      setWfActionDetail(actionDetail);
      setWfExternalPerm(Boolean(blueprint.requiresApproval || blueprint.actionType === 'prepare_draft'));
      setWfCompileNote(
        `Compiled via ${blueprint.compilerSource === 'gemini' ? `Gemini (${blueprint.modelUsed || 'gemini-3.1-flash-lite'})` : 'deterministic parser'} in ${latencyMs}ms — review the Trigger → Condition → Action blocks below and click Activate Workflow.`
      );
      audioService.playSuccess();
    });
  };

  const handlePauseAllAutomations = () => {
    setConfirmModal({
      open: true,
      title: 'Pause All Server Automations',
      description:
        'This will pause all active background jobs, recurring reminders, Automation Studio workflows, and website monitors on the server until you resume them.',
      impactSummary: `Active Jobs: ${activeJobsCount}\nActive Reminders: ${activeRemindersCount}\nActive Workflows: ${activeWorkflowsCount}`,
      confirmLabel: 'Pause All Automations',
      danger: true,
      onConfirm: async () => {
        setConfirmModal(null);
        const token = await getIdToken();
        if (!token) return;
        await withBusy('pause_all', async () => {
          const res = await proactiveApi.pauseAllAutomations(token);
          await loadDashboard(true);
          audioService.playClick();
          const total =
            res.pausedJobs + res.pausedReminders + res.pausedWorkflows + res.pausedMonitors;
          setBanner({
            kind: 'info',
            text: `Paused ${total} active automations (${res.pausedJobs} jobs, ${res.pausedReminders} reminders, ${res.pausedWorkflows} workflows, ${res.pausedMonitors} monitors).`,
          });
          onNotify('Automations Paused', `Paused ${total} server automations.`, 'info');
        });
      },
    });
  };

  const handleResumeAllAutomations = async () => {
    const token = await getIdToken();
    if (!token) return;
    await withBusy('resume_all', async () => {
      const res = await proactiveApi.resumeAllAutomations(token);
      await loadDashboard(true);
      audioService.playSuccess();
      const total =
        res.resumedJobs + res.resumedReminders + res.resumedWorkflows + res.resumedMonitors;
      setBanner({
        kind: 'success',
        text: `Resumed ${total} paused automations (${res.resumedJobs} jobs, ${res.resumedReminders} reminders, ${res.resumedWorkflows} workflows, ${res.resumedMonitors} monitors).`,
      });
      onNotify('Automations Resumed', `Resumed ${total} server automations.`, 'success');
    });
  };

  const handleSubmitWorkflow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wfName.trim()) return;
    if (wfAction === 'prepare_draft' || wfExternalPerm) {
      setConfirmModal({
        open: true,
        title: 'Confirm External Automation Permission',
        description: `Workflow "${wfName}" can prepare drafts or interact with authorized external actions. Confirm explicit authorization to activate this workflow.`,
        impactSummary: `Trigger: ${wfTrigger}\nCondition: ${wfCondition}\nAction: ${wfAction}\nApproval Required Before Dispatch: ${wfAction === 'prepare_draft' ? 'Yes' : 'Standard'}`,
        confirmLabel: 'Authorize & Activate Workflow',
        onConfirm: async () => {
          setConfirmModal(null);
          await executeCreateWorkflow();
        },
      });
      return;
    }
    executeCreateWorkflow();
  };

  const handleAddMonitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!monitorUrl.trim()) return;
    const token = await getIdToken();
    if (!token) return;
    await withBusy('add_monitor', async () => {
      const m = await proactiveApi.addMonitor(token, {
        url: monitorUrl.trim(),
        pollingEnabled: true,
        pollingIntervalMinutes: Math.max(5, monitorInterval),
        respectRobots: monitorRobots,
      });
      setMonitorUrl('');
      await loadDashboard(true);
      audioService.playSuccess();
      setBanner({ kind: 'success', text: `Registered baseline monitor for ${m.url}.` });
    });
  };

  const handleEnableWebPush = async () => {
    const token = await getIdToken();
    if (!token) return;
    await withBusy('web_push', async () => {
      const res = await requestFcmWebPushToken();
      if (res.fcmToken) {
        await proactiveApi.registerPushToken(token, {
          token: res.fcmToken,
          platform: 'web',
          deviceLabel: navigator.userAgent.includes('Chrome') ? 'Web Browser (Chrome/FCM)' : 'Web Browser (FCM)',
        });
        await loadDashboard(true);
        audioService.playSuccess();
        setPushStatusNote('Browser Web Push FCM token registered for offline background notifications.');
      } else {
        setPushStatusNote(res.reason || `Browser Notification permission: ${res.permission}`);
      }
    });
  };

  const handleRegisterAndroidToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!androidTokenInput.trim()) return;
    const token = await getIdToken();
    if (!token) return;
    await withBusy('android_push', async () => {
      await proactiveApi.registerPushToken(token, {
        token: androidTokenInput.trim(),
        platform: 'android',
        deviceLabel: androidDeviceLabel.trim() || 'Android Device',
      });
      setAndroidTokenInput('');
      await loadDashboard(true);
      audioService.playSuccess();
      setBanner({ kind: 'success', text: 'Registered Android FCM push device token.' });
    });
  };

  const handleSendTestPush = async () => {
    const token = await getIdToken();
    if (!token) return;
    await withBusy('test_push', async () => {
      const { notification } = await proactiveApi.sendTestPush(token);
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(notification.title, { body: notification.message });
      }
      await loadDashboard(true);
      setBanner({
        kind: 'info',
        text: `Notification saved (${notification.pushDeliveryStatus}): ${notification.pushDeliveryDetails || 'Delivered in-app.'}`,
      });
    });
  };

  const handleRunLegacyRoutine = (routine: AutomationRoutine) => {
    setRunningRoutineId(routine.id);
    audioService.playActivate();
    onRunRoutine(routine.title);
    setTimeout(() => {
      setRunningRoutineId(null);
      audioService.playSuccess();
    }, 1800);
  };

  const handleCreateLegacyRoutine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoutineTitle.trim()) return;
    const r: AutomationRoutine = {
      id: `rtn_${Date.now()}`,
      title: newRoutineTitle.trim(),
      description: newRoutineDesc.trim() || 'Custom quick voice/command sequence.',
      trigger: newRoutineTrigger,
      action: newRoutineAction,
      enabled: true,
      category: newRoutineCat,
    };
    onAddRoutine?.(r);
    audioService.playSuccess();
    setNewRoutineTitle('');
    setNewRoutineDesc('');
    setIsRoutineModalOpen(false);
  };

  const selectedBriefing =
    dashboard?.briefings.find((b) => b.id === selectedBriefingId) || dashboard?.briefings[0] || null;

  const activeJobsCount = dashboard?.jobs.filter((j) => j.status === 'active').length || 0;
  const activeRemindersCount = dashboard?.reminders.filter((r) => r.status === 'active').length || 0;
  const activeWorkflowsCount = dashboard?.workflows.filter((w) => w.status === 'active').length || 0;
  const failedRunsCount = dashboard?.recentRuns.filter((r) => r.status === 'failed').length || 0;

  return (
    <div className="space-y-6 pb-12">
      {/* Header Control Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-6 rounded-2xl titanium-panel">
        <div className="flex items-start gap-3">
          <span className="p-2.5 rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-300">
            <Zap size={20} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-slate-100">
                Proactive Intelligence & Automation Studio
              </h2>
              {dashboard?.schedulerHealth && (
                <span
                  className={`text-[11px] font-mono px-2 py-0.5 rounded-md border ${
                    dashboard.schedulerHealth.active
                      ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-950/30 text-amber-300'
                  }`}
                >
                  {dashboard.schedulerHealth.active ? 'SERVER SCHEDULER ONLINE' : 'SCHEDULER STANDBY'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Persistent backend task queue, timezone-aware briefings, natural-language reminders, visual Trigger-Condition-Action studio, safe web monitoring, and FCM push delivery.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user ? (
            <>
              <button
                onClick={handlePauseAllAutomations}
                disabled={busyKey === 'pause_all'}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-500/40 bg-amber-950/30 hover:bg-amber-900/40 text-xs font-mono text-amber-200 transition-colors disabled:opacity-50"
                title="Pause all active server jobs, reminders, workflows, and monitors"
              >
                <Pause size={13} />
                <span>Pause All</span>
              </button>
              <button
                onClick={handleResumeAllAutomations}
                disabled={busyKey === 'resume_all'}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 hover:bg-emerald-900/40 text-xs font-mono text-emerald-200 transition-colors disabled:opacity-50"
                title="Resume all paused server automations"
              >
                <Play size={13} />
                <span>Resume All</span>
              </button>
              <button
                onClick={() => loadDashboard()}
                disabled={loading}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-slate-900/70 hover:border-cyan-400 text-xs font-mono text-slate-200 transition-colors"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin text-cyan-400' : ''} />
                <span>Sync</span>
              </button>
              <button
                onClick={() => {
                  audioService.playClick();
                  setIsRoutineModalOpen(true);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-cyan-500/40 bg-cyan-950/40 hover:bg-cyan-500 hover:text-slate-950 text-xs font-semibold text-cyan-200 transition-all"
              >
                <Plus size={14} />
                <span>Quick Protocol</span>
              </button>
            </>
          ) : (
            <button
              onClick={onSignIn}
              disabled={authLoading}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 text-slate-950 font-semibold text-xs shadow-md"
            >
              <LogIn size={14} />
              <span>Sign In to Activate Background Scheduler</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
            banner.kind === 'error'
              ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
              : banner.kind === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : 'bg-cyan-950/40 border-cyan-500/40 text-cyan-200'
          }`}
        >
          <span>{banner.text}</span>
          <button onClick={() => setBanner(null)} className="text-slate-400 hover:text-slate-100">
            ✕
          </button>
        </div>
      )}

      {/* Unauthenticated Gate + Local Owner Continuity & Briefing Studio */}
      {!user ? (
        <div className="space-y-6">
          <ContinuityAndBriefingPanel onNotify={onNotify} />
          <div className="p-6 rounded-2xl titanium-panel border border-cyan-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldAlert size={24} className="text-cyan-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-100">
                  Optional: Sign in with Google for FCM Web Push &amp; Cloud Synced Proactive Jobs
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Local Background Continuity and Daily Executive Briefings above work immediately in Owner Mode. Sign in with Google to sync scheduled calendar briefings and FCM push devices.
                </p>
              </div>
            </div>
            <button
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-all whitespace-nowrap shrink-0"
            >
              <LogIn size={14} />
              <span>Sign In with Google</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* KPI Telemetry Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-4 rounded-xl titanium-panel">
              <div className="text-[11px] font-mono text-slate-400 uppercase">Scheduled Jobs</div>
              <div className="text-2xl font-bold text-slate-100 tabular-nums mt-1">{activeJobsCount}</div>
              <div className="text-[11px] text-cyan-400 font-mono mt-1">
                {dashboard?.jobs.length || 0} total queued
              </div>
            </div>
            <div className="p-4 rounded-xl titanium-panel">
              <div className="text-[11px] font-mono text-slate-400 uppercase">Smart Reminders</div>
              <div className="text-2xl font-bold text-slate-100 tabular-nums mt-1">{activeRemindersCount}</div>
              <div className="text-[11px] text-slate-400 font-mono mt-1">
                TZ: {dashboard?.preferences.timezone || 'UTC'}
              </div>
            </div>
            <div className="p-4 rounded-xl titanium-panel">
              <div className="text-[11px] font-mono text-slate-400 uppercase">Studio Workflows</div>
              <div className="text-2xl font-bold text-slate-100 tabular-nums mt-1">{activeWorkflowsCount}</div>
              <div className="text-[11px] text-slate-400 font-mono mt-1">Trigger-Condition-Action</div>
            </div>
            <div className="p-4 rounded-xl titanium-panel">
              <div className="text-[11px] font-mono text-slate-400 uppercase">Web Monitors</div>
              <div className="text-2xl font-bold text-slate-100 tabular-nums mt-1">
                {dashboard?.monitors.length || 0}
              </div>
              <div className="text-[11px] text-amber-300 font-mono mt-1">
                {dashboard?.monitors.filter((m) => m.changeDetected).length || 0} changed
              </div>
            </div>
            <div className="p-4 rounded-xl titanium-panel">
              <div className="text-[11px] font-mono text-slate-400 uppercase">Unread / Failures</div>
              <div className="text-2xl font-bold text-slate-100 tabular-nums mt-1">
                {dashboard?.unreadNotificationCount || 0} / {failedRunsCount}
              </div>
              <div className="text-[11px] text-slate-400 font-mono mt-1">
                {dashboard?.pushTokens.length || 0} push device(s)
              </div>
            </div>
          </div>

          {/* Sub-Tab Navigation */}
          <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
            {(
              [
                { id: 'overview', label: 'Proactive & Briefings', icon: Sparkles },
                { id: 'jobs', label: 'Background Jobs', icon: CalendarClock },
                { id: 'reminders', label: 'Smart Reminders', icon: AlarmClock },
                { id: 'studio', label: 'Automation Studio', icon: Workflow },
                { id: 'monitors', label: 'Web Monitors', icon: Globe },
                { id: 'notifications', label: 'Notifications & Push', icon: BellRing },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = subTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    audioService.playClick();
                    setSubTab(item.id);
                  }}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium border transition-all ${
                    active
                      ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200'
                      : 'bg-slate-900/50 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <Icon size={14} />
                  <span>{item.label}</span>
                  {item.id === 'notifications' && (dashboard?.unreadNotificationCount || 0) > 0 && (
                    <span className="px-1.5 py-0.2 rounded-md bg-cyan-500 text-slate-950 font-mono text-[10px] font-bold tabular-nums">
                      {dashboard?.unreadNotificationCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 1: OVERVIEW, TOGGLES & DAILY BRIEFINGS */}
          {subTab === 'overview' && dashboard && (
            <div className="space-y-6">
              <ContinuityAndBriefingPanel onNotify={onNotify} />
              {/* Schedule, Language & Master Switch */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <div className="xl:col-span-2 p-5 rounded-2xl titanium-panel space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <Sliders size={16} className="text-cyan-400" />
                      <div>
                        <h3 className="text-sm font-semibold text-slate-100">Proactive AI Engine Features</h3>
                        <p className="text-[11px] text-slate-400">
                          Enable or disable every proactive intelligence module independently.
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() =>
                        handleTogglePreference({
                          proactiveEnabled: !dashboard.preferences.proactiveEnabled,
                        })
                      }
                      className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold transition-colors ${
                        dashboard.preferences.proactiveEnabled
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      {dashboard.preferences.proactiveEnabled ? 'MASTER: ENABLED' : 'MASTER: PAUSED'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {PROACTIVE_FEATURE_TOGGLES.map((f) => {
                      const enabled = Boolean(dashboard.preferences[f.key]);
                      return (
                        <div
                          key={f.key}
                          className="flex items-start justify-between gap-3 p-3 rounded-xl bg-[#070A12] border border-slate-800/90"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-200">{f.label}</div>
                            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{f.desc}</p>
                          </div>
                          <button
                            onClick={() => handleTogglePreference({ [f.key]: !enabled })}
                            disabled={busyKey === 'prefs'}
                            className={`shrink-0 w-10 h-5 flex items-center rounded-full p-0.5 transition-colors ${
                              enabled ? 'bg-cyan-500' : 'bg-slate-800'
                            }`}
                            aria-label={`Toggle ${f.label}`}
                          >
                            <div
                              className={`bg-slate-950 w-4 h-4 rounded-full transform transition-transform ${
                                enabled ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Briefing Preferences & Instant Generator */}
                <div className="p-5 rounded-2xl titanium-panel space-y-4">
                  <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                    <Clock size={16} className="text-cyan-400" />
                    <h3 className="text-sm font-semibold text-slate-100">Briefing Schedule & Language</h3>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block text-slate-400 mb-1">IANA Timezone</label>
                      <select
                        value={dashboard.preferences.timezone}
                        onChange={(e) => handleTogglePreference({ timezone: e.target.value })}
                        className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 font-mono"
                      >
                        {!COMMON_TIMEZONES.includes(dashboard.preferences.timezone) && (
                          <option value={dashboard.preferences.timezone}>
                            {dashboard.preferences.timezone}
                          </option>
                        )}
                        {COMMON_TIMEZONES.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-400 mb-1">Morning Time</label>
                        <input
                          type="time"
                          value={dashboard.preferences.morningBriefingTime}
                          onChange={(e) =>
                            handleTogglePreference({ morningBriefingTime: e.target.value })
                          }
                          className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Evening Time</label>
                        <input
                          type="time"
                          value={dashboard.preferences.eveningSummaryTime}
                          onChange={(e) =>
                            handleTogglePreference({ eveningSummaryTime: e.target.value })
                          }
                          className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 font-mono tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-400 mb-1">Weekly Report Day</label>
                        <select
                          value={dashboard.preferences.weeklyReportDay}
                          onChange={(e) =>
                            handleTogglePreference({ weeklyReportDay: Number(e.target.value) })
                          }
                          className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100"
                        >
                          {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(
                            (d, idx) => (
                              <option key={d} value={idx}>
                                {d}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Preferred Language</label>
                        <select
                          value={dashboard.preferences.preferredLanguage}
                          onChange={(e) =>
                            handleTogglePreference({
                              preferredLanguage: e.target.value as VoiceLanguageCode,
                            })
                          }
                          className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100"
                        >
                          <option value="en">English</option>
                          <option value="hi">Hindi</option>
                          <option value="ur">Urdu</option>
                          <option value="ks">Kashmiri</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <div className="text-[11px] font-mono uppercase text-slate-400">
                      Generate Verified Briefing Now
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['morning', 'evening', 'weekly'] as const).map((bType) => (
                        <button
                          key={bType}
                          onClick={() => handleGenerateBriefing(bType)}
                          disabled={busyKey === `briefing_${bType}`}
                          className="px-2.5 py-2 rounded-lg border border-cyan-500/40 bg-cyan-950/35 hover:bg-cyan-500 hover:text-slate-950 text-xs font-mono capitalize text-cyan-200 transition-all disabled:opacity-50"
                        >
                          {busyKey === `briefing_${bType}` ? '...' : bType}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {workspaceAccessToken
                        ? 'Google Workspace token attached: Calendar & Gmail data will be included.'
                        : 'Tip: Connect Workspace in Connected Apps to include Calendar & Gmail in manual briefings.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Latest Briefings Viewer */}
              <div className="p-6 rounded-2xl titanium-panel space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <FileText size={16} className="text-cyan-400" />
                    <h3 className="text-sm font-semibold text-slate-100">
                      Generated Briefings & Productivity Reports
                    </h3>
                  </div>

                  {dashboard.briefings.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {dashboard.briefings.slice(0, 6).map((b) => (
                        <button
                          key={b.id}
                          onClick={() => setSelectedBriefingId(b.id)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-mono tabular-nums ${
                            selectedBriefing?.id === b.id
                              ? 'border-cyan-400 bg-cyan-950/50 text-cyan-200'
                              : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {b.briefingType.toUpperCase()} · {new Date(b.createdAt).toLocaleDateString()}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {selectedBriefing ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-400">
                      <span>TYPE: {selectedBriefing.briefingType.toUpperCase()}</span>
                      <span>LANG: {selectedBriefing.language.toUpperCase()}</span>
                      <span>TZ: {selectedBriefing.timezone}</span>
                      <span className="tabular-nums">
                        VERIFIED SOURCES: {selectedBriefing.verifiedSourcesCount}
                      </span>
                      <span className="tabular-nums">
                        GENERATED: {new Date(selectedBriefing.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="p-4 rounded-xl bg-[#070A12] border border-slate-800/90 prose prose-invert prose-sm max-w-none text-slate-200">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {selectedBriefing.summaryMarkdown}
                      </ReactMarkdown>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 py-6 text-center">
                    No briefings generated yet. Click Morning, Evening, or Weekly above to synthesize a verified briefing from your tasks, deadlines, and monitors.
                  </div>
                )}
              </div>

              {/* Preserved Local Quick Protocols */}
              <div className="p-6 rounded-2xl titanium-panel space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">Quick Voice & Command Protocols</h3>
                    <p className="text-[11px] text-slate-400">
                      Instant client-side voice command routines preserved from core workspace.
                    </p>
                  </div>
                  <button
                    onClick={() => setIsRoutineModalOpen(true)}
                    className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-cyan-400 text-xs text-slate-200"
                  >
                    + Add Protocol
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {routines.map((routine) => {
                    const isRunning = runningRoutineId === routine.id;
                    return (
                      <div
                        key={routine.id}
                        className={`p-4 rounded-xl bg-[#070A12] border border-slate-800 space-y-3 ${
                          routine.enabled ? '' : 'opacity-65'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-semibold text-slate-100">{routine.title}</h4>
                            <span className="text-[10px] font-mono text-cyan-400">{routine.category}</span>
                          </div>
                          <button
                            onClick={() => onToggleRoutine(routine.id)}
                            className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors ${
                              routine.enabled ? 'bg-cyan-500' : 'bg-slate-800'
                            }`}
                          >
                            <div
                              className={`bg-slate-950 w-4 h-4 rounded-full transform transition-transform ${
                                routine.enabled ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-400">{routine.description}</p>
                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1">
                          <span>{routine.trigger}</span>
                          <button
                            onClick={() => handleRunLegacyRoutine(routine)}
                            disabled={isRunning}
                            className="px-2.5 py-1 rounded-md border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500 hover:text-slate-950 flex items-center gap-1"
                          >
                            {isRunning ? <RotateCcw size={11} className="animate-spin" /> : <Play size={11} />}
                            <span>{isRunning ? 'Running' : 'Run'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PERSISTENT BACKGROUND JOB ENGINE */}
          {subTab === 'jobs' && dashboard && (
            <div className="space-y-6">
              {/* Create Job Form */}
              <form onSubmit={handleCreateJob} className="p-6 rounded-2xl titanium-panel space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                  <CalendarClock size={16} className="text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-100">Schedule Background Job</h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="md:col-span-2">
                    <label className="block text-slate-400 mb-1">Job Title</label>
                    <input
                      type="text"
                      required
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      placeholder="e.g. Daily AI Infrastructure Research Digest"
                      className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Job Type</label>
                    <select
                      value={jobType}
                      onChange={(e) => setJobType(e.target.value as BackgroundJobType)}
                      className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100"
                    >
                      <option value="research">Scheduled Research</option>
                      <option value="morning_briefing">Morning Briefing</option>
                      <option value="evening_summary">Evening Summary</option>
                      <option value="weekly_report">Weekly Report</option>
                      <option value="deadline_check">Deadline Alert Scan</option>
                      <option value="website_monitor">Website Monitor Poll</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1">Schedule Type</label>
                    <select
                      value={jobScheduleType}
                      onChange={(e) => setJobScheduleType(e.target.value as ScheduleType)}
                      className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100"
                    >
                      <option value="once">One-Time</option>
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                      <option value="interval">Interval (Minutes)</option>
                      <option value="cron">Cron Expression</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Timezone</label>
                    <select
                      value={jobTimezone}
                      onChange={(e) => setJobTimezone(e.target.value)}
                      className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 font-mono"
                    >
                      {COMMON_TIMEZONES.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>

                  {jobScheduleType === 'once' ? (
                    <div>
                      <label className="block text-slate-400 mb-1">Run At (Local)</label>
                      <input
                        type="datetime-local"
                        value={jobRunAtLocal}
                        onChange={(e) => setJobRunAtLocal(e.target.value)}
                        className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 font-mono"
                      />
                    </div>
                  ) : jobScheduleType === 'interval' ? (
                    <div>
                      <label className="block text-slate-400 mb-1">Every (Minutes)</label>
                      <input
                        type="number"
                        min={5}
                        max={10080}
                        value={jobIntervalMinutes}
                        onChange={(e) => setJobIntervalMinutes(Number(e.target.value))}
                        className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 font-mono tabular-nums"
                      />
                    </div>
                  ) : jobScheduleType === 'cron' ? (
                    <div>
                      <label className="block text-slate-400 mb-1">5-Field Cron</label>
                      <input
                        type="text"
                        value={jobCronExpr}
                        onChange={(e) => setJobCronExpr(e.target.value)}
                        placeholder="0 9 * * 1"
                        className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 font-mono"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-slate-400 mb-1">Time of Day</label>
                      <input
                        type="time"
                        value={jobTimeOfDay}
                        onChange={(e) => setJobTimeOfDay(e.target.value)}
                        className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 font-mono tabular-nums"
                      />
                    </div>
                  )}

                  {jobScheduleType === 'weekly' ? (
                    <div>
                      <label className="block text-slate-400 mb-1">Day of Week</label>
                      <select
                        value={jobDayOfWeek}
                        onChange={(e) => setJobDayOfWeek(Number(e.target.value))}
                        className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100"
                      >
                        {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(
                          (d, idx) => (
                            <option key={d} value={idx}>
                              {d}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  ) : jobScheduleType === 'monthly' ? (
                    <div>
                      <label className="block text-slate-400 mb-1">Day of Month (1-28)</label>
                      <input
                        type="number"
                        min={1}
                        max={28}
                        value={jobDayOfMonth}
                        onChange={(e) => setJobDayOfMonth(Number(e.target.value))}
                        className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 font-mono tabular-nums"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-slate-400 mb-1">Max Retries</label>
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={jobMaxRetries}
                        onChange={(e) => setJobMaxRetries(Number(e.target.value))}
                        className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 font-mono tabular-nums"
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between text-xs">
                  <input
                    type="text"
                    value={jobDesc}
                    onChange={(e) => setJobDesc(e.target.value)}
                    placeholder="Optional notes, research query, or operational instructions..."
                    className="flex-1 bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 outline-hidden focus:border-cyan-400"
                  />
                  <button
                    type="submit"
                    disabled={busyKey === 'create_job'}
                    className="px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Plus size={14} />
                    <span>Schedule Job</span>
                  </button>
                </div>
              </form>

              {/* Active & Scheduled Jobs Table */}
              <div className="p-6 rounded-2xl titanium-panel space-y-4">
                <h3 className="text-sm font-semibold text-slate-100">
                  Background Task Queue ({dashboard.jobs.length})
                </h3>
                <div className="space-y-3">
                  {dashboard.jobs.map((job: BackgroundJobItem) => (
                    <div
                      key={job.id}
                      className="p-4 rounded-xl bg-[#070A12] border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-100">{job.title}</span>
                          <span
                            className={`text-[10px] font-mono px-2 py-0.5 rounded-md border uppercase ${
                              job.status === 'active'
                                ? 'border-emerald-500/40 text-emerald-300'
                                : job.status === 'failed'
                                  ? 'border-rose-500/40 text-rose-300'
                                  : 'border-slate-700 text-slate-400'
                            }`}
                          >
                            {job.status}
                          </span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-md border border-slate-800 text-cyan-300">
                            {job.jobType} · {job.scheduleType}
                          </span>
                        </div>
                        {job.description && <p className="text-xs text-slate-400">{job.description}</p>}
                        <div className="flex flex-wrap gap-4 text-[11px] font-mono text-slate-400 tabular-nums pt-1">
                          <span>TZ: {job.timezone}</span>
                          <span>
                            Next: {job.nextRunAt ? new Date(job.nextRunAt).toLocaleString() : '—'}
                          </span>
                          <span>
                            Last: {job.lastRunAt ? new Date(job.lastRunAt).toLocaleString() : 'Never'} ({job.lastStatus || 'pending'})
                          </span>
                          <span>
                            Retries: {job.retryCount}/{job.maxRetries}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                        <button
                          onClick={async () => {
                            const token = await getIdToken();
                            if (!token) return;
                            await withBusy(`run_${job.id}`, async () => {
                              await proactiveApi.runJobNow(token, job.id);
                              await loadDashboard(true);
                            });
                          }}
                          disabled={busyKey === `run_${job.id}`}
                          className="px-2.5 py-1.5 rounded-lg border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500 hover:text-slate-950 font-mono flex items-center gap-1"
                        >
                          <Play size={12} />
                          <span>{busyKey === `run_${job.id}` ? '...' : 'Run Now'}</span>
                        </button>

                        {job.status === 'active' ? (
                          <button
                            onClick={async () => {
                              const token = await getIdToken();
                              if (!token) return;
                              await withBusy(`pause_${job.id}`, async () => {
                                await proactiveApi.pauseJob(token, job.id);
                                await loadDashboard(true);
                              });
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:border-amber-400 flex items-center gap-1"
                          >
                            <Pause size={12} />
                            <span>Pause</span>
                          </button>
                        ) : (
                          job.status !== 'cancelled' && (
                            <button
                              onClick={async () => {
                                const token = await getIdToken();
                                if (!token) return;
                                await withBusy(`resume_${job.id}`, async () => {
                                  await proactiveApi.resumeJob(token, job.id);
                                  await loadDashboard(true);
                                });
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-700 text-emerald-300 hover:border-emerald-400 flex items-center gap-1"
                            >
                              <Play size={12} />
                              <span>Resume</span>
                            </button>
                          )
                        )}

                        {job.status !== 'cancelled' && (
                          <button
                            onClick={async () => {
                              const token = await getIdToken();
                              if (!token) return;
                              await withBusy(`cancel_${job.id}`, async () => {
                                await proactiveApi.cancelJob(token, job.id);
                                await loadDashboard(true);
                              });
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-700 text-slate-400 hover:text-amber-300"
                          >
                            Cancel
                          </button>
                        )}

                        <button
                          onClick={() =>
                            setConfirmModal({
                              open: true,
                              title: 'Delete Background Job',
                              description: `Permanently delete scheduled job "${job.title}" and its execution history?`,
                              confirmLabel: 'Delete Job',
                              danger: true,
                              onConfirm: async () => {
                                setConfirmModal(null);
                                const token = await getIdToken();
                                if (!token) return;
                                await withBusy(`del_${job.id}`, async () => {
                                  await proactiveApi.deleteJob(token, job.id);
                                  await loadDashboard(true);
                                });
                              },
                            })
                          }
                          className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-rose-400"
                          title="Delete job"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Execution History */}
              <div className="p-6 rounded-2xl titanium-panel space-y-4">
                <div className="flex items-center gap-2">
                  <Activity size={16} className="text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    Execution History & Retry Log
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-slate-400 font-mono text-[11px]">
                      <tr>
                        <th className="py-2 pr-3">Job</th>
                        <th className="py-2 pr-3">Source</th>
                        <th className="py-2 pr-3">Attempt</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Duration</th>
                        <th className="py-2 pr-3">Started</th>
                        <th className="py-2">Output / Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {dashboard.recentRuns.map((run) => (
                        <tr key={run.id} className="text-slate-300">
                          <td className="py-2.5 pr-3 font-medium">{run.jobTitle || `#${run.jobId}`}</td>
                          <td className="py-2.5 pr-3 font-mono text-[11px]">{run.triggerSource}</td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums">#{run.attemptNumber}</td>
                          <td className="py-2.5 pr-3 font-mono text-[11px]">
                            <span
                              className={
                                run.status === 'completed'
                                  ? 'text-emerald-400'
                                  : run.status === 'failed'
                                    ? 'text-rose-400'
                                    : 'text-amber-300'
                              }
                            >
                              {run.status}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums">{run.durationMs}ms</td>
                          <td className="py-2.5 pr-3 font-mono text-[11px] tabular-nums">
                            {new Date(run.startedAt).toLocaleString()}
                          </td>
                          <td className="py-2.5 text-slate-400 max-w-xs truncate">
                            {run.errorMessage || run.outputSummary || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SMART NATURAL-LANGUAGE REMINDERS */}
          {subTab === 'reminders' && dashboard && (
            <div className="space-y-6">
              <form onSubmit={handleCreateReminder} className="p-6 rounded-2xl titanium-panel space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <AlarmClock size={16} className="text-cyan-400" />
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">Natural-Language Smart Reminders</h3>
                      <p className="text-[11px] text-slate-400">
                        Active Timezone: <span className="font-mono text-cyan-300">{dashboard.preferences.timezone}</span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col md:flex-row gap-3">
                  <input
                    type="text"
                    required
                    value={reminderNL}
                    onChange={(e) => {
                      setReminderNL(e.target.value);
                      setParsedPreview(null);
                    }}
                    placeholder='e.g. "Remind me every Monday at 9 AM to review my projects"'
                    className="flex-1 bg-[#07090F] border border-slate-800 rounded-xl p-3 text-sm text-slate-100 focus:border-cyan-400 outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={handleParseReminder}
                    disabled={busyKey === 'parse_rem' || !reminderNL.trim()}
                    className="px-4 py-2.5 rounded-xl border border-slate-700 hover:border-cyan-400 text-xs font-mono text-slate-200"
                  >
                    {busyKey === 'parse_rem' ? 'Parsing...' : 'Parse Preview'}
                  </button>
                  <button
                    type="submit"
                    disabled={busyKey === 'create_rem'}
                    className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Plus size={14} />
                    <span>Save Reminder</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 text-[11px]">
                  {[
                    'Remind me every Monday at 9 AM to review my projects',
                    'Remind me tomorrow at 8:30 AM to check server deployment',
                    'Remind me every day at 7 PM to write evening journal',
                    'Remind me in 30 minutes to follow up with team',
                  ].map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        setReminderNL(example);
                        setParsedPreview(null);
                      }}
                      className="px-2.5 py-1 rounded-md border border-slate-800 bg-slate-900/60 text-slate-400 hover:text-cyan-300"
                    >
                      {example}
                    </button>
                  ))}
                </div>

                {parsedPreview && (
                  <div className="p-3.5 rounded-xl bg-cyan-950/25 border border-cyan-500/30 text-xs space-y-1 font-mono">
                    <div className="text-cyan-300 font-semibold">Parsed Schedule Preview</div>
                    <div className="text-slate-200">Title: {parsedPreview.title}</div>
                    <div className="text-slate-300">
                      Recurrence: {parsedPreview.recurrenceType} · {parsedPreview.scheduleLabel}
                    </div>
                    <div className="text-slate-300 tabular-nums">
                      Next Trigger:{' '}
                      {parsedPreview.nextTriggerAt
                        ? new Date(parsedPreview.nextTriggerAt).toLocaleString()
                        : 'Pending'}
                    </div>
                  </div>
                )}
              </form>

              <div className="p-6 rounded-2xl titanium-panel space-y-3">
                <h3 className="text-sm font-semibold text-slate-100">
                  Configured Reminders ({dashboard.reminders.length})
                </h3>
                {dashboard.reminders.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No reminders created yet. Enter a natural-language instruction above to schedule one.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {dashboard.reminders.map((rem) => (
                      <div
                        key={rem.id}
                        className="p-4 rounded-xl bg-[#070A12] border border-slate-800 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-100">{rem.title}</h4>
                            <p className="text-[11px] font-mono text-cyan-400 mt-0.5">{rem.scheduleLabel}</p>
                          </div>
                          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-md border border-slate-700 text-slate-300">
                            {rem.status}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                          Next:{' '}
                          {rem.nextTriggerAt ? new Date(rem.nextTriggerAt).toLocaleString() : 'Completed / Paused'}
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-1">
                          {rem.status === 'active' ? (
                            <button
                              onClick={async () => {
                                const token = await getIdToken();
                                if (!token) return;
                                await proactiveApi.updateReminder(token, rem.id, { status: 'paused' });
                                await loadDashboard(true);
                              }}
                              className="px-2.5 py-1 rounded-md border border-slate-700 text-[11px] text-slate-300 hover:border-amber-400"
                            >
                              Pause
                            </button>
                          ) : (
                            <button
                              onClick={async () => {
                                const token = await getIdToken();
                                if (!token) return;
                                await proactiveApi.updateReminder(token, rem.id, { status: 'active' });
                                await loadDashboard(true);
                              }}
                              className="px-2.5 py-1 rounded-md border border-slate-700 text-[11px] text-emerald-300 hover:border-emerald-400"
                            >
                              Resume
                            </button>
                          )}
                          <button
                            onClick={async () => {
                              const token = await getIdToken();
                              if (!token) return;
                              await proactiveApi.deleteReminder(token, rem.id);
                              await loadDashboard(true);
                            }}
                            className="p-1.5 rounded-md border border-slate-800 text-slate-400 hover:text-rose-400"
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

          {/* TAB 4: VISUAL AUTOMATION STUDIO */}
          {subTab === 'studio' && dashboard && (
            <div className="space-y-6">
              <form onSubmit={handleSubmitWorkflow} className="p-6 rounded-2xl titanium-panel space-y-5">
                <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                  <Workflow size={16} className="text-cyan-400" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">Visual Automation Studio</h3>
                    <p className="text-[11px] text-slate-400">
                      Describe an automation in plain language for Gemini to compile, or configure deterministic Trigger → Condition → Action blocks manually.
                    </p>
                  </div>
                </div>

                {/* Natural-Language Gemini Workflow Compiler */}
                <div className="p-4 rounded-xl bg-[#070B16] border border-violet-500/30 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-violet-300">
                      <Sparkles size={13} className="text-cyan-400" />
                      <span>Compile Automation from Plain Language (Gemini)</span>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={wfNaturalPrompt}
                      onChange={(e) => setWfNaturalPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleCompileWorkflowPrompt();
                        }
                      }}
                      placeholder='e.g. "When a new urgent task arrives during business hours, run research and notify me"'
                      className="flex-1 bg-[#05070D] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 outline-hidden focus:border-violet-400"
                    />
                    <button
                      type="button"
                      onClick={handleCompileWorkflowPrompt}
                      disabled={busyKey === 'compile_wf' || !wfNaturalPrompt.trim()}
                      className="px-4 py-2 rounded-lg bg-gradient-to-r from-violet-500 to-cyan-500 hover:from-violet-400 hover:to-cyan-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Sparkles size={13} />
                      <span>{busyKey === 'compile_wf' ? 'Compiling...' : 'Compile with Gemini'}</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {[
                      'When a new urgent task arrives, send me a priority alert',
                      'When a monitored website changes, run grounded research on the update',
                      'Every morning generate an executive briefing if pending tasks exist',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setWfNaturalPrompt(preset)}
                        className="px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-800 hover:border-cyan-500/40 text-slate-300 hover:text-cyan-200 transition-colors text-left"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  {wfCompileNote && (
                    <div className="text-[11px] text-emerald-300 bg-emerald-950/30 border border-emerald-500/30 rounded-lg px-3 py-1.5">
                      {wfCompileNote}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1">Workflow Name</label>
                    <input
                      type="text"
                      required
                      value={wfName}
                      onChange={(e) => setWfName(e.target.value)}
                      placeholder="e.g. Critical Task Alert & Draft Prep"
                      className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 outline-hidden focus:border-cyan-400"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Description</label>
                    <input
                      type="text"
                      value={wfDesc}
                      onChange={(e) => setWfDesc(e.target.value)}
                      placeholder="What should this workflow accomplish?"
                      className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 outline-hidden focus:border-cyan-400"
                    />
                  </div>
                </div>

                {/* Trigger -> Condition -> Action Pipeline Blocks */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-xl bg-[#070A12] border border-cyan-500/30 space-y-2">
                    <div className="font-mono text-[11px] uppercase text-cyan-400">1. Trigger</div>
                    <select
                      value={wfTrigger}
                      onChange={(e) => setWfTrigger(e.target.value as WorkflowTriggerType)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-slate-100"
                    >
                      <option value="schedule">Scheduled Timer</option>
                      <option value="new_task">New Task Created</option>
                      <option value="calendar_event">Calendar Event Trigger</option>
                      <option value="monitored_event">Website Monitor Change</option>
                      <option value="user_command">Manual / Command Trigger</option>
                    </select>
                  </div>

                  <div className="p-4 rounded-xl bg-[#070A12] border border-amber-500/30 space-y-2">
                    <div className="font-mono text-[11px] uppercase text-amber-300">2. Condition</div>
                    <select
                      value={wfCondition}
                      onChange={(e) => setWfCondition(e.target.value as WorkflowConditionType)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-slate-100"
                    >
                      <option value="always">Always Execute</option>
                      <option value="time_window">Within Business Hours (08:00-20:00)</option>
                      <option value="task_status">Pending Tasks Exist</option>
                      <option value="data_contains">Payload Contains Keyword</option>
                    </select>
                    {(wfCondition === 'data_contains' || wfCondition === 'task_status') && (
                      <input
                        type="text"
                        value={wfCondParam}
                        onChange={(e) => setWfCondParam(e.target.value)}
                        placeholder={wfCondition === 'data_contains' ? 'Keyword (e.g. urgent)' : 'pending'}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-slate-100"
                      />
                    )}
                  </div>

                  <div className="p-4 rounded-xl bg-[#070A12] border border-emerald-500/30 space-y-2">
                    <div className="font-mono text-[11px] uppercase text-emerald-300">3. Action</div>
                    <select
                      value={wfAction}
                      onChange={(e) => setWfAction(e.target.value as WorkflowActionType)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-slate-100"
                    >
                      <option value="send_notification">Send Push Notification</option>
                      <option value="generate_report">Generate Executive Briefing</option>
                      <option value="create_reminder">Create Smart Reminder</option>
                      <option value="prepare_draft">Prepare Draft (Requires Approval)</option>
                      <option value="run_research">Run Grounded Research</option>
                      <option value="update_task">Create / Update Task Memory</option>
                    </select>
                    <input
                      type="text"
                      value={wfActionTitle}
                      onChange={(e) => setWfActionTitle(e.target.value)}
                      placeholder="Action title / topic / draft subject"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-slate-100"
                    />
                    <input
                      type="text"
                      value={wfActionDetail}
                      onChange={(e) => setWfActionDetail(e.target.value)}
                      placeholder="Notification message / draft body / reminder text"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800 text-xs">
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wfExternalPerm}
                      onChange={(e) => setWfExternalPerm(e.target.checked)}
                      className="accent-cyan-500"
                    />
                    <span>
                      Grant explicit permission for actions affecting external drafts/accounts
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={busyKey === 'create_wf'}
                    className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold flex items-center gap-1.5"
                  >
                    <Plus size={14} />
                    <span>Activate Workflow</span>
                  </button>
                </div>
              </form>

              {/* Workflows List */}
              <div className="p-6 rounded-2xl titanium-panel space-y-4">
                <h3 className="text-sm font-semibold text-slate-100">
                  Configured Automation Workflows ({dashboard.workflows.length})
                </h3>
                {dashboard.workflows.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No Automation Studio workflows built yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {dashboard.workflows.map((wf) => (
                      <div key={wf.id} className="p-4 rounded-xl bg-[#070A12] border border-slate-800 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-100">{wf.name}</h4>
                            <p className="text-[11px] text-slate-400">{wf.description}</p>
                          </div>
                          <span
                            className={`text-[10px] font-mono px-2 py-0.5 rounded-md border uppercase ${
                              wf.status === 'active'
                                ? 'border-emerald-500/40 text-emerald-300'
                                : 'border-slate-700 text-slate-400'
                            }`}
                          >
                            {wf.status}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
                          <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                            <span className="text-cyan-400 block text-[10px]">TRIGGER</span>
                            {wf.triggerType}
                          </div>
                          <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                            <span className="text-amber-300 block text-[10px]">CONDITION</span>
                            {wf.conditionType}
                          </div>
                          <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                            <span className="text-emerald-300 block text-[10px]">ACTION</span>
                            {wf.actionType}
                          </div>
                        </div>

                        {wf.lastOutcome && (
                          <div className="text-[11px] text-slate-400 font-mono truncate">
                            Last outcome: {wf.lastOutcome}
                          </div>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            onClick={async () => {
                              const token = await getIdToken();
                              if (!token) return;
                              await withBusy(`trig_${wf.id}`, async () => {
                                const res = await proactiveApi.triggerWorkflow(token, wf.id);
                                await loadDashboard(true);
                                setBanner({ kind: 'info', text: res.outcome });
                              });
                            }}
                            className="px-2.5 py-1 rounded-md border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500 hover:text-slate-950 text-[11px] font-mono"
                          >
                            Test Trigger
                          </button>
                          <button
                            onClick={async () => {
                              const token = await getIdToken();
                              if (!token) return;
                              await proactiveApi.updateWorkflow(token, wf.id, {
                                status: wf.status === 'active' ? 'paused' : 'active',
                              });
                              await loadDashboard(true);
                            }}
                            className="px-2.5 py-1 rounded-md border border-slate-700 text-slate-300 text-[11px]"
                          >
                            {wf.status === 'active' ? 'Pause' : 'Resume'}
                          </button>
                          <button
                            onClick={async () => {
                              const token = await getIdToken();
                              if (!token) return;
                              await proactiveApi.deleteWorkflow(token, wf.id);
                              await loadDashboard(true);
                            }}
                            className="p-1.5 rounded-md border border-slate-800 text-slate-400 hover:text-rose-400"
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

          {/* TAB 5: SAFE WEBSITE & EVENT MONITORING */}
          {subTab === 'monitors' && dashboard && (
            <div className="space-y-6">
              <form onSubmit={handleAddMonitor} className="p-6 rounded-2xl titanium-panel space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                  <Globe size={16} className="text-cyan-400" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">Approved Website Change Monitor</h3>
                    <p className="text-[11px] text-slate-400">
                      Enforces SSRF validation, robots.txt disallow checks, SHA-256 baseline hashing, and minimum 5-minute polling rate limits.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                  <div className="md:col-span-2">
                    <label className="block text-slate-400 mb-1">Public Website URL</label>
                    <input
                      type="url"
                      required
                      value={monitorUrl}
                      onChange={(e) => setMonitorUrl(e.target.value)}
                      placeholder="https://example.com/status"
                      className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Poll Interval (Minutes, Min 5)</label>
                    <input
                      type="number"
                      min={5}
                      max={10080}
                      value={monitorInterval}
                      onChange={(e) => setMonitorInterval(Number(e.target.value))}
                      className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 font-mono tabular-nums"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={busyKey === 'add_monitor'}
                      className="w-full px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold"
                    >
                      {busyKey === 'add_monitor' ? 'Registering...' : 'Add Site Monitor'}
                    </button>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={monitorRobots}
                    onChange={(e) => setMonitorRobots(e.target.checked)}
                    className="accent-cyan-500"
                  />
                  <span>Strictly enforce remote robots.txt rules</span>
                </label>
              </form>

              <div className="p-6 rounded-2xl titanium-panel space-y-4">
                <h3 className="text-sm font-semibold text-slate-100">
                  Monitored Websites ({dashboard.monitors.length})
                </h3>
                {dashboard.monitors.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No websites registered for monitoring yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {dashboard.monitors.map((m) => (
                      <div
                        key={m.id}
                        className="p-4 rounded-xl bg-[#070A12] border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-100">{m.title || m.url}</span>
                            {m.changeDetected && (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md border border-amber-500/40 text-amber-300">
                                CHANGE DETECTED
                              </span>
                            )}
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-md border border-slate-700 text-slate-400 tabular-nums">
                              {m.pollingEnabled ? `EVERY ${m.pollingIntervalMinutes || 60}M` : 'MANUAL ONLY'}
                            </span>
                          </div>
                          <a
                            href={m.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-mono text-cyan-400 hover:underline truncate max-w-full"
                          >
                            <span>{m.url}</span>
                            <ExternalLink size={11} />
                          </a>
                          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                            SHA-256: {m.lastContentHash.slice(0, 16)} · Checked:{' '}
                            {new Date(m.lastCheckedAt).toLocaleString()}
                          </div>
                          {m.lastError && (
                            <div className="text-[11px] text-rose-400 font-mono">Error: {m.lastError}</div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0 text-xs">
                          <button
                            onClick={async () => {
                              const token = await getIdToken();
                              if (!token) return;
                              await withBusy(`chk_${m.id}`, async () => {
                                await proactiveApi.checkMonitorNow(token, m.id);
                                await loadDashboard(true);
                              });
                            }}
                            disabled={busyKey === `chk_${m.id}`}
                            className="px-3 py-1.5 rounded-lg border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500 hover:text-slate-950 font-mono"
                          >
                            {busyKey === `chk_${m.id}` ? '...' : 'Check Now'}
                          </button>
                          <button
                            onClick={async () => {
                              const token = await getIdToken();
                              if (!token) return;
                              await proactiveApi.updateMonitor(token, m.id, {
                                pollingEnabled: !m.pollingEnabled,
                              });
                              await loadDashboard(true);
                            }}
                            className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300"
                          >
                            {m.pollingEnabled ? 'Pause Polling' : 'Enable Polling'}
                          </button>
                          <button
                            onClick={async () => {
                              const token = await getIdToken();
                              if (!token) return;
                              await proactiveApi.deleteMonitor(token, m.id);
                              await loadDashboard(true);
                            }}
                            className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: NOTIFICATION CENTER & PUSH DELIVERY (FCM WEB & ANDROID) */}
          {subTab === 'notifications' && dashboard && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Push Channel Preferences & Quiet Hours */}
                <div className="p-6 rounded-2xl titanium-panel space-y-4">
                  <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                    <Bell size={16} className="text-cyan-400" />
                    <h3 className="text-sm font-semibold text-slate-100">
                      Notification Channels & Quiet Hours
                    </h3>
                  </div>

                  <div className="space-y-3 text-xs">
                    {(
                      [
                        { key: 'inAppNotificationsEnabled', label: 'In-App Live Notification Feed' },
                        { key: 'webPushEnabled', label: 'Browser / Web Push Notifications (FCM)' },
                        { key: 'androidPushEnabled', label: 'Android Mobile Push Notifications (FCM)' },
                      ] as const
                    ).map((ch) => {
                      const val = Boolean(dashboard.preferences[ch.key]);
                      return (
                        <div
                          key={ch.key}
                          className="flex items-center justify-between p-3 rounded-xl bg-[#070A12] border border-slate-800"
                        >
                          <span className="text-slate-200 font-medium">{ch.label}</span>
                          <button
                            onClick={() => handleTogglePreference({ [ch.key]: !val })}
                            className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors ${
                              val ? 'bg-cyan-500' : 'bg-slate-800'
                            }`}
                          >
                            <div
                              className={`bg-slate-950 w-4 h-4 rounded-full transform transition-transform ${
                                val ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-slate-400 mb-1">Quiet Hours Start</label>
                        <input
                          type="time"
                          value={dashboard.preferences.quietHoursStart || ''}
                          onChange={(e) =>
                            handleTogglePreference({ quietHoursStart: e.target.value || null })
                          }
                          className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Quiet Hours End</label>
                        <input
                          type="time"
                          value={dashboard.preferences.quietHoursEnd || ''}
                          onChange={(e) =>
                            handleTogglePreference({ quietHoursEnd: e.target.value || null })
                          }
                          className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-800 flex flex-wrap gap-2">
                    <button
                      onClick={handleEnableWebPush}
                      disabled={busyKey === 'web_push'}
                      className="px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
                    >
                      Enable Browser Web Push
                    </button>
                    <button
                      onClick={handleSendTestPush}
                      disabled={busyKey === 'test_push'}
                      className="px-3.5 py-2 rounded-lg border border-cyan-500/40 text-cyan-300 hover:bg-cyan-950/50 text-xs font-mono"
                    >
                      Send Verification Notification
                    </button>
                  </div>

                  {pushStatusNote && (
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300">
                      {pushStatusNote}
                    </div>
                  )}
                </div>

                {/* Android & Web FCM Device Tokens */}
                <div className="p-6 rounded-2xl titanium-panel space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <Smartphone size={16} className="text-cyan-400" />
                      <h3 className="text-sm font-semibold text-slate-100">
                        Registered Push Devices (FCM)
                      </h3>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">
                      {dashboard.schedulerHealth.fcmInitialized ? 'FCM SERVER READY' : 'FCM STANDBY'}
                    </span>
                  </div>

                  <form onSubmit={handleRegisterAndroidToken} className="space-y-2.5 text-xs">
                    <input
                      type="text"
                      value={androidDeviceLabel}
                      onChange={(e) => setAndroidDeviceLabel(e.target.value)}
                      placeholder="Device Label (e.g. Android Pixel)"
                      className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        value={androidTokenInput}
                        onChange={(e) => setAndroidTokenInput(e.target.value)}
                        placeholder="Paste Android FCM registration token..."
                        className="flex-1 bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 font-mono"
                      />
                      <button
                        type="submit"
                        disabled={busyKey === 'android_push'}
                        className="px-3.5 py-2 rounded-lg border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500 hover:text-slate-950 font-semibold"
                      >
                        Register Android
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {dashboard.pushTokens.length === 0 ? (
                      <p className="text-xs text-slate-400 py-3">
                        No Web or Android push tokens registered yet.
                      </p>
                    ) : (
                      dashboard.pushTokens.map((dt) => (
                        <div
                          key={dt.id}
                          className="flex items-center justify-between p-3 rounded-xl bg-[#070A12] border border-slate-800 text-xs"
                        >
                          <div>
                            <div className="font-semibold text-slate-200">
                              {dt.deviceLabel} ({dt.platform.toUpperCase()})
                            </div>
                            <div className="text-[11px] font-mono text-slate-400">
                              {dt.tokenPreview} · {dt.lastDeliveryStatus || 'registered'}
                            </div>
                          </div>
                          <button
                            onClick={async () => {
                              const token = await getIdToken();
                              if (!token) return;
                              await proactiveApi.deletePushToken(token, dt.id);
                              await loadDashboard(true);
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Persistent Notification & Approval History */}
              <div className="p-6 rounded-2xl titanium-panel space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Proactive Notification & Approval History
                  </h3>
                  <button
                    onClick={async () => {
                      const token = await getIdToken();
                      if (!token) return;
                      await proactiveApi.markAllNotificationsRead(token);
                      await loadDashboard(true);
                    }}
                    className="text-xs font-mono text-cyan-400 hover:text-cyan-300"
                  >
                    Mark All Read
                  </button>
                </div>

                <div className="space-y-2.5">
                  {dashboard.notifications.length === 0 ? (
                    <p className="text-xs text-slate-400 py-6 text-center">
                      Zero proactive notifications logged yet.
                    </p>
                  ) : (
                    dashboard.notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`p-4 rounded-xl border ${
                          n.isRead
                            ? 'bg-[#070A12]/60 border-slate-800/70'
                            : 'bg-[#090E1A] border-cyan-500/30'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {n.severity === 'error' ? (
                              <XCircle size={15} className="text-rose-400" />
                            ) : n.severity === 'warning' ? (
                              <ShieldAlert size={15} className="text-amber-300" />
                            ) : n.severity === 'success' ? (
                              <CheckCircle2 size={15} className="text-emerald-400" />
                            ) : (
                              <Bell size={15} className="text-cyan-400" />
                            )}
                            <span className="text-sm font-semibold text-slate-100">{n.title}</span>
                          </div>
                          <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400 tabular-nums">
                            <span>{n.category}</span>
                            <span>{n.pushDeliveryStatus}</span>
                            <span>{new Date(n.createdAt).toLocaleString()}</span>
                          </div>
                        </div>

                        <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{n.message}</p>

                        <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-800/70 text-xs">
                          <span className="text-[11px] font-mono text-slate-500">
                            {n.pushDeliveryDetails || 'Stored in notification inbox'}
                          </span>

                          <div className="flex items-center gap-2">
                            {n.requiresApproval && n.approvalStatus === 'pending' && (
                              <>
                                <button
                                  onClick={async () => {
                                    const token = await getIdToken();
                                    if (!token) return;
                                    await proactiveApi.decideNotificationApproval(token, n.id, 'approved');
                                    await loadDashboard(true);
                                  }}
                                  className="px-2.5 py-1 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-mono text-[11px] flex items-center gap-1"
                                >
                                  <ThumbsUp size={11} />
                                  <span>Approve</span>
                                </button>
                                <button
                                  onClick={async () => {
                                    const token = await getIdToken();
                                    if (!token) return;
                                    await proactiveApi.decideNotificationApproval(token, n.id, 'rejected');
                                    await loadDashboard(true);
                                  }}
                                  className="px-2.5 py-1 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-300 font-mono text-[11px] flex items-center gap-1"
                                >
                                  <ThumbsDown size={11} />
                                  <span>Reject</span>
                                </button>
                              </>
                            )}
                            {n.requiresApproval && n.approvalStatus !== 'pending' && (
                              <span className="text-[11px] font-mono uppercase text-slate-400">
                                <ShieldCheck size={12} className="inline mr-1 text-emerald-400" />
                                {n.approvalStatus}
                              </span>
                            )}
                            {!n.isRead && (
                              <button
                                onClick={async () => {
                                  const token = await getIdToken();
                                  if (!token) return;
                                  await proactiveApi.markNotificationRead(token, n.id);
                                  await loadDashboard(true);
                                }}
                                className="text-[11px] font-mono text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
                              >
                                <Check size={12} />
                                <span>Mark read</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Quick Routine Creation Modal */}
      {isRoutineModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="titanium-panel p-6 rounded-2xl max-w-lg w-full border border-cyan-500/30 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Plus size={16} className="text-cyan-400" />
                <span>Create Quick Protocol</span>
              </h3>
              <button onClick={() => setIsRoutineModalOpen(false)} className="text-slate-400 hover:text-slate-200">
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateLegacyRoutine} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Protocol Name</label>
                <input
                  type="text"
                  required
                  value={newRoutineTitle}
                  onChange={(e) => setNewRoutineTitle(e.target.value)}
                  placeholder="e.g. Night Perimeter Check"
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 outline-hidden focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-medium mb-1">Description</label>
                <textarea
                  rows={2}
                  value={newRoutineDesc}
                  onChange={(e) => setNewRoutineDesc(e.target.value)}
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 outline-hidden focus:border-cyan-400"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Trigger Label</label>
                  <input
                    type="text"
                    value={newRoutineTrigger}
                    onChange={(e) => setNewRoutineTrigger(e.target.value)}
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Category</label>
                  <select
                    value={newRoutineCat}
                    onChange={(e) => setNewRoutineCat(e.target.value as any)}
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100"
                  >
                    <option value="Morning">Morning</option>
                    <option value="Security">Security</option>
                    <option value="Focus">Focus</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-slate-300 font-medium mb-1">Action Directive</label>
                <input
                  type="text"
                  value={newRoutineAction}
                  onChange={(e) => setNewRoutineAction(e.target.value)}
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsRoutineModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-slate-400 hover:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold"
                >
                  Save Protocol
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal */}
      {confirmModal && (
        <ConfirmActionModal
          isOpen={confirmModal.open}
          title={confirmModal.title}
          description={confirmModal.description}
          impactSummary={confirmModal.impactSummary}
          confirmLabel={confirmModal.confirmLabel}
          danger={confirmModal.danger}
          onCancel={() => setConfirmModal(null)}
          onConfirm={confirmModal.onConfirm}
        />
      )}
    </div>
  );
};
