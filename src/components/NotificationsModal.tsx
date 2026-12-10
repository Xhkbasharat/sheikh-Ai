import React from 'react';
import {
  Bell,
  CheckCheck,
  X,
  ShieldAlert,
  CheckCircle2,
  Info,
  AlertTriangle,
  ThumbsUp,
  ThumbsDown,
  Smartphone,
} from 'lucide-react';
import { SystemNotification, UserNotificationItem } from '../types/database';
import { audioService } from '../services/audio';

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: SystemNotification[];
  onMarkAllRead: () => void;
  serverNotifications?: UserNotificationItem[];
  onMarkServerRead?: (id: number) => void;
  onDecideServerApproval?: (id: number, decision: 'approved' | 'rejected') => void;
  onOpenAutomation?: () => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  notifications,
  onMarkAllRead,
  serverNotifications = [],
  onMarkServerRead,
  onDecideServerApproval,
  onOpenAutomation,
}) => {
  if (!isOpen) return null;

  const getTypeIcon = (type: SystemNotification['type']) => {
    switch (type) {
      case 'alert':
        return <AlertTriangle size={15} className="text-amber-400" />;
      case 'success':
        return <CheckCircle2 size={15} className="text-emerald-400" />;
      case 'task':
        return <ShieldAlert size={15} className="text-rose-400" />;
      case 'info':
      default:
        return <Info size={15} className="text-cyan-400" />;
    }
  };

  const getServerIcon = (severity: UserNotificationItem['severity']) => {
    switch (severity) {
      case 'warning':
        return <AlertTriangle size={15} className="text-amber-400" />;
      case 'error':
        return <ShieldAlert size={15} className="text-rose-400" />;
      case 'success':
        return <CheckCircle2 size={15} className="text-emerald-400" />;
      default:
        return <Info size={15} className="text-cyan-400" />;
    }
  };

  const totalCount = serverNotifications.length + notifications.length;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-end p-4 sm:p-6 bg-black/60 backdrop-blur-xs">
      <div onClick={onClose} className="fixed inset-0" />

      <div className="relative w-full max-w-md rounded-2xl titanium-panel p-5 border border-cyan-500/30 shadow-2xl space-y-4 z-10 animate-fadeIn">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Bell size={16} className="text-cyan-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Notification Center</h3>
              <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                {totalCount} notification{totalCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onOpenAutomation && (
              <button
                onClick={() => {
                  onClose();
                  onOpenAutomation();
                }}
                className="text-[11px] font-mono px-2 py-1 rounded-md border border-slate-700 text-cyan-300 hover:border-cyan-400 transition-colors"
              >
                Push Settings
              </button>
            )}
            <button
              onClick={() => {
                audioService.playClick();
                onMarkAllRead();
              }}
              className="text-xs text-slate-400 hover:text-cyan-300 p-1 rounded"
              title="Mark all as read"
            >
              <CheckCheck size={16} />
            </button>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-200 p-1 rounded"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
          {totalCount === 0 ? (
            <div className="text-center py-8 text-xs text-slate-400">
              No pending alerts or proactive briefings.
            </div>
          ) : (
            <>
              {serverNotifications.map((sn) => (
                <div
                  key={`srv_${sn.id}`}
                  className={`p-3 rounded-xl border transition-colors ${
                    sn.isRead
                      ? 'bg-slate-900/40 border-slate-800/60 opacity-75'
                      : 'bg-slate-900/95 border-cyan-500/25'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 shrink-0">{getServerIcon(sn.severity)}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {sn.title}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 tabular-nums shrink-0">
                          {new Date(sn.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-1 leading-relaxed break-words">
                        {sn.message}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-slate-800/70">
                        <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
                          <span className="uppercase">{sn.category.replace('_', ' ')}</span>
                          <span className="flex items-center gap-1 text-slate-500">
                            <Smartphone size={11} />
                            {sn.pushDeliveryStatus}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {sn.requiresApproval && sn.approvalStatus === 'pending' && onDecideServerApproval && (
                            <>
                              <button
                                onClick={() => onDecideServerApproval(sn.id, 'approved')}
                                className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30 text-[10px] font-mono"
                              >
                                <ThumbsUp size={10} />
                                Approve
                              </button>
                              <button
                                onClick={() => onDecideServerApproval(sn.id, 'rejected')}
                                className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-300 hover:bg-rose-500/30 text-[10px] font-mono"
                              >
                                <ThumbsDown size={10} />
                                Reject
                              </button>
                            </>
                          )}
                          {sn.requiresApproval && sn.approvalStatus !== 'pending' && (
                            <span className="text-[10px] font-mono uppercase text-slate-400">
                              {sn.approvalStatus}
                            </span>
                          )}
                          {!sn.isRead && onMarkServerRead && (
                            <button
                              onClick={() => onMarkServerRead(sn.id)}
                              className="text-[10px] font-mono text-cyan-400 hover:text-cyan-300"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-3 rounded-xl border transition-colors ${
                    n.read
                      ? 'bg-slate-900/40 border-slate-800/60 opacity-70'
                      : 'bg-slate-900/90 border-cyan-500/20'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5">{getTypeIcon(n.type)}</span>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-100">{n.title}</span>
                        <span className="text-[10px] font-mono text-slate-400 tabular-nums">{n.timestamp}</span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                        {n.message}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
