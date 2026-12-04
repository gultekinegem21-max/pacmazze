import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Cloud,
  UserPlus,
  Check,
  X,
  LogOut,
  RefreshCw,
  Trash2,
  Users,
  Send,
  AlertCircle,
  Globe,
  ArrowLeftRight,
  Table as TableIcon,
} from 'lucide-react';
import { CloudFriendRequest } from '../firebase';
import { ActionResult, CloudUserProfile } from '../hooks/useCloudFriends';
import { DeviceActionResult, DeviceFriendRequest } from '../hooks/useDeviceFriends';

interface SkinPreview {
  id: string;
  emoji: string;
  style: string;
}

export interface LocalPlayerSummary {
  id: string;
  username: string;
  displayName: string;
  selectedSkin: string;
}

interface AcceptedFriendItem {
  requestId: string;
  uid: string;
  username: string;
  displayName: string;
  skinId: string;
}

interface CloudFriendsViewProps {
  cloudUser: User | null;
  authReady: boolean;
  cloudProfile: CloudUserProfile | null;
  syncingProfile: boolean;
  handleConflict: string | null;
  currentDeviceId: string;
  activePlayerId: string;
  activeUsername: string;
  activeDisplayName: string;
  activeSkin: SkinPreview;
  localPlayers: LocalPlayerSummary[];
  deviceRequests: DeviceFriendRequest[];
  deviceLoading: boolean;
  pendingIncoming: CloudFriendRequest[];
  pendingOutgoing: CloudFriendRequest[];
  acceptedFriends: AcceptedFriendItem[];
  getSkinPreview: (skinId: string) => SkinPreview;
  onBackToLobby: () => void;
  onGoToPlayers: () => void;
  onSwitchLocalPlayer: (playerId: string) => void;
  onRefreshDeviceRequests: () => Promise<void>;
  onSendDeviceRequest: (username: string) => Promise<DeviceActionResult>;
  onRespondDeviceRequest: (requestId: string, decision: 'accepted' | 'declined') => Promise<ActionResult>;
  onRemoveDeviceRequest: (requestId: string) => Promise<ActionResult>;
  onLinkToCloud: () => Promise<ActionResult>;
  onUnlinkCloud: () => Promise<ActionResult>;
  onSyncProfile: () => Promise<ActionResult>;
  onSendRequest: (username: string) => Promise<ActionResult>;
  onRespondRequest: (requestId: string, decision: 'accepted' | 'declined') => Promise<ActionResult>;
  onRemoveRequest: (requestId: string) => Promise<ActionResult>;
  onNotify: (msg: string) => void;
}

type FriendsTab = 'table' | 'cloud';
type TableFilter = 'all' | 'incoming' | 'sent' | 'friends';

function normalizeAtHandle(raw: string): string {
  const body = raw.trim().replace(/^@+/, '').trim().slice(0, 24);
  return body ? `@${body}` : '@';
}

function formatShortTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function CloudFriendsView({
  cloudUser,
  authReady,
  cloudProfile,
  syncingProfile,
  handleConflict,
  currentDeviceId,
  activePlayerId,
  activeUsername,
  activeDisplayName,
  activeSkin,
  localPlayers,
  deviceRequests,
  deviceLoading,
  pendingIncoming,
  pendingOutgoing,
  acceptedFriends,
  getSkinPreview,
  onBackToLobby,
  onGoToPlayers,
  onSwitchLocalPlayer,
  onRefreshDeviceRequests,
  onSendDeviceRequest,
  onRespondDeviceRequest,
  onRemoveDeviceRequest,
  onLinkToCloud,
  onUnlinkCloud,
  onSyncProfile,
  onSendRequest,
  onRespondRequest,
  onRemoveRequest,
  onNotify,
}: CloudFriendsViewProps) {
  const [activeTab, setActiveTab] = useState<FriendsTab>(() => (cloudUser ? 'cloud' : 'table'));
  const [tableFilter, setTableFilter] = useState<TableFilter>('all');

  const [tableTargetUsername, setTableTargetUsername] = useState<string>('@');
  const [tableFeedback, setTableFeedback] = useState<DeviceActionResult | null>(null);
  const [tableBusy, setTableBusy] = useState<boolean>(false);

  const [targetUsername, setTargetUsername] = useState<string>('@');
  const [busy, setBusy] = useState<boolean>(false);
  const [statusFeedback, setStatusFeedback] = useState<ActionResult | null>(null);

  useEffect(() => {
    if (cloudUser) {
      setActiveTab('cloud');
    }
  }, [cloudUser]);

  const isRequestIncomingToMe = (req: DeviceFriendRequest) =>
    req.toDeviceId === currentDeviceId && req.toPlayerId === activePlayerId;

  const isRequestFromMe = (req: DeviceFriendRequest) =>
    req.fromDeviceId === currentDeviceId && req.fromPlayerId === activePlayerId;

  const incomingPendingCount = useMemo(
    () =>
      deviceRequests.filter(
        req => req.status === 'pending' && req.toDeviceId === currentDeviceId && req.toPlayerId === activePlayerId
      ).length,
    [deviceRequests, currentDeviceId, activePlayerId]
  );

  const sentCount = useMemo(
    () =>
      deviceRequests.filter(
        req => req.fromDeviceId === currentDeviceId && req.fromPlayerId === activePlayerId
      ).length,
    [deviceRequests, currentDeviceId, activePlayerId]
  );

  const acceptedCount = useMemo(
    () => deviceRequests.filter(req => req.status === 'accepted').length,
    [deviceRequests]
  );

  const filteredRequests = useMemo(() => {
    const sorted = [...deviceRequests].sort((a, b) => b.createdAt - a.createdAt);
    if (tableFilter === 'incoming') {
      return sorted.filter(req => req.toDeviceId === currentDeviceId && req.toPlayerId === activePlayerId);
    }
    if (tableFilter === 'sent') {
      return sorted.filter(req => req.fromDeviceId === currentDeviceId && req.fromPlayerId === activePlayerId);
    }
    if (tableFilter === 'friends') {
      return sorted.filter(req => req.status === 'accepted');
    }
    return sorted;
  }, [deviceRequests, tableFilter, currentDeviceId, activePlayerId]);

  const handleProtectedAtKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const input = e.currentTarget;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? 0;
    const isBackspace = e.key === 'Backspace';
    const isDelete = e.key === 'Delete';

    if ((isBackspace && start <= 1 && end <= 1) || ((isBackspace || isDelete) && start === 0)) {
      e.preventDefault();
      if (end > 1) {
        const remaining = input.value.slice(end);
        setter(`@${remaining.replace(/^@+/, '')}`);
      }
      requestAnimationFrame(() => {
        input.setSelectionRange(1, 1);
      });
      onNotify("You can't delete @");
    }
  };

  const handleProtectedAtChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const raw = e.target.value;
    const input = e.currentTarget;
    if (!raw.startsWith('@')) {
      const atIdx = raw.indexOf('@');
      if (atIdx > 0) {
        const moved = `@${raw.slice(0, atIdx)}${raw.slice(atIdx + 1)}`.replace(/^@+/, '@');
        setter(moved);
        return;
      }
      onNotify("You can't delete @");
      setter(`@${raw.replace(/^@+/, '')}`);
      requestAnimationFrame(() => {
        input.setSelectionRange(1, 1);
      });
      return;
    }
    setter(`@${raw.slice(1).replace(/^@+/, '')}`);
  };

  const handleSendTableRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tableTargetUsername.replace(/^@+/, '').trim();
    if (!cleaned) {
      const err: DeviceActionResult = { ok: false, message: 'Enter a @username to send a request.' };
      setTableFeedback(err);
      onNotify(err.message);
      return;
    }
    setTableBusy(true);
    setTableFeedback(null);
    const res = await onSendDeviceRequest(normalizeAtHandle(tableTargetUsername));
    setTableFeedback(res);
    onNotify(res.message);
    if (res.ok) {
      setTableTargetUsername('@');
    }
    setTableBusy(false);
  };

  const handleConnect = async () => {
    setBusy(true);
    setStatusFeedback(null);
    const res = await onLinkToCloud();
    setStatusFeedback(res);
    onNotify(res.message);
    setBusy(false);
  };

  const handleSendCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = targetUsername.replace(/^@+/, '').trim();
    if (!cleaned) return;
    setBusy(true);
    setStatusFeedback(null);
    const res = await onSendRequest(normalizeAtHandle(targetUsername));
    setStatusFeedback(res);
    onNotify(res.message);
    if (res.ok) {
      setTargetUsername('@');
    }
    setBusy(false);
  };

  return (
    <div className="w-full max-w-4xl bg-stone-900 border border-stone-800 rounded-3xl p-6 md:p-8 shadow-2xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/20 flex items-center justify-center">
            {activeTab === 'table' ? (
              <TableIcon className="w-6 h-6 text-emerald-400" />
            ) : (
              <Cloud className="w-6 h-6 text-sky-400" />
            )}
          </div>
          <div>
            <h2 className="text-2xl font-black">Friends &amp; Requests</h2>
            <p className="text-xs text-stone-400">
              Send friend requests across any device without Cloud Sign-In in the table, or link with Google in Cloud Friends.
            </p>
          </div>
        </div>
        <button
          onClick={onBackToLobby}
          className="px-4 py-2 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
        >
          Back to Lobby
        </button>
      </div>

      {/* Mode Switcher: Friends Table (No Cloud) vs Cloud Friends */}
      <div className="grid grid-cols-2 gap-2 p-1.5 bg-stone-950 border border-stone-800 rounded-2xl">
        <button
          type="button"
          onClick={() => setActiveTab('table')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
            activeTab === 'table'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 shadow-sm'
              : 'text-stone-400 hover:text-stone-200 border border-transparent'
          }`}
        >
          <Globe className="w-4 h-4 shrink-0" />
          <span>Friends Table (No Cloud)</span>
          {incomingPendingCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-emerald-400 text-stone-950 text-[10px] font-black leading-none">
              {incomingPendingCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('cloud')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
            activeTab === 'cloud'
              ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40 shadow-sm'
              : 'text-stone-400 hover:text-stone-200 border border-transparent'
          }`}
        >
          <Cloud className="w-4 h-4 shrink-0" />
          <span>Cloud Friends</span>
          {pendingIncoming.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-sky-400 text-stone-950 text-[10px] font-black leading-none">
              {pendingIncoming.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'table' ? (
        <div className="space-y-5">
          {/* Active Profile Bar */}
          <div className="bg-stone-950/80 border border-emerald-400/25 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-11 h-11 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-center text-2xl shrink-0 ${activeSkin.style}`}
              >
                {activeSkin.emoji}
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  Active Player (Cross-Device Ready)
                </div>
                <div className="text-sm font-extrabold text-stone-100 truncate">
                  {activeDisplayName}{' '}
                  <span className="text-stone-400 font-semibold text-xs">{activeUsername}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void onRefreshDeviceRequests()}
                className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold flex items-center gap-1.5"
                title="Refresh requests from any device"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${deviceLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={onGoToPlayers}
                className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold flex items-center gap-1.5"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-yellow-400" />
                <span>Players</span>
              </button>
            </div>
          </div>

          {/* Send Request Without Cloud Form */}
          <form
            onSubmit={handleSendTableRequest}
            className="bg-stone-950/80 border border-stone-800 rounded-2xl p-5 space-y-3.5"
          >
            <label className="text-xs font-semibold uppercase tracking-wider text-stone-300 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-emerald-400" />
              <span>Send Request Without Cloud (Any Device)</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={tableTargetUsername}
                maxLength={25}
                onKeyDown={e => handleProtectedAtKeyDown(e, setTableTargetUsername)}
                onChange={e => handleProtectedAtChange(e, setTableTargetUsername)}
                placeholder="@username (e.g. @RNX)"
                className="flex-1 bg-stone-900 border border-stone-800 rounded-xl px-4 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:outline-none focus:border-emerald-400 transition-colors"
              />
              <button
                type="submit"
                disabled={tableBusy || deviceLoading || !tableTargetUsername.replace(/^@+/, '').trim()}
                className="px-5 py-2.5 bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 disabled:opacity-50 text-stone-950 font-extrabold rounded-xl text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>{tableBusy || deviceLoading ? 'Checking...' : 'Send Request'}</span>
              </button>
            </div>

            {tableFeedback && (
              <div className="space-y-2">
                <p
                  className={`text-xs font-semibold ${
                    tableFeedback.ok ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {tableFeedback.message}
                </p>
                {!tableFeedback.ok && tableFeedback.cloudUserFound && (
                  <button
                    type="button"
                    onClick={() => {
                      setTargetUsername(normalizeAtHandle(tableTargetUsername));
                      setActiveTab('cloud');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-300 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    <span>Open Cloud Friends</span>
                  </button>
                )}
              </div>
            )}
          </form>

          {/* Table Filter Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-2">
              <TableIcon className="w-4 h-4 text-emerald-400" />
              <span>Friend Requests Table ({deviceRequests.length})</span>
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${deviceRequests.length})` },
                  { id: 'incoming', label: `Incoming (${incomingPendingCount})` },
                  { id: 'sent', label: `Sent (${sentCount})` },
                  { id: 'friends', label: `Accepted (${acceptedCount})` },
                ] as { id: TableFilter; label: string }[]
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTableFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                    tableFilter === tab.id
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                      : 'bg-stone-950 text-stone-400 hover:text-stone-200 border border-stone-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Cross-Device Friend Requests HTML Table */}
          <div className="overflow-x-auto rounded-2xl border border-stone-800 bg-stone-950/70">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b border-stone-800 bg-stone-950 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  <th className="py-3 px-4">From</th>
                  <th className="py-3 px-4">To</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Sent</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/70 text-xs">
                {filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-stone-500">
                      No requests in this table yet. Enter any active player&apos;s @username above and click Send Request!
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map(req => {
                    const fromSkin = getSkinPreview(req.fromSkin);
                    const toSkin = getSkinPreview(req.toSkin);
                    const incoming = isRequestIncomingToMe(req);
                    const outgoing = isRequestFromMe(req);
                    const recipientIsAnotherProfileHere =
                      req.toDeviceId === currentDeviceId &&
                      req.toPlayerId !== activePlayerId &&
                      localPlayers.some(p => p.id === req.toPlayerId);

                    return (
                      <tr key={req.id} className="hover:bg-stone-900/60 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-lg bg-stone-900 border border-stone-800 flex items-center justify-center text-base shrink-0 ${fromSkin.style}`}
                            >
                              {fromSkin.emoji}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold text-stone-100 truncate flex items-center gap-1.5">
                                <span>{req.fromDisplayName}</span>
                                {outgoing && (
                                  <span className="px-1.5 py-0.5 rounded bg-stone-800 text-stone-300 text-[10px] font-semibold">
                                    You
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-stone-400 truncate">{req.fromUsername}</div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-lg bg-stone-900 border border-stone-800 flex items-center justify-center text-base shrink-0 ${toSkin.style}`}
                            >
                              {toSkin.emoji}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold text-stone-100 truncate flex items-center gap-1.5">
                                <span>{req.toDisplayName}</span>
                                {incoming && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">
                                    You
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-stone-400 truncate">{req.toUsername}</div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          {req.status === 'pending' && (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 font-bold text-[11px]">
                              {incoming ? 'Incoming' : 'Pending'}
                            </span>
                          )}
                          {req.status === 'accepted' && (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-bold text-[11px]">
                              Accepted
                            </span>
                          )}
                          {req.status === 'declined' && (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-stone-800 border border-stone-700 text-stone-400 font-bold text-[11px]">
                              Declined
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-stone-400 whitespace-nowrap">
                          {formatShortTime(req.createdAt)}
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            {req.status === 'pending' && incoming && (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await onRespondDeviceRequest(req.id, 'accepted');
                                    onNotify(res.message);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-bold text-[11px] inline-flex items-center gap-1"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Accept</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await onRespondDeviceRequest(req.id, 'declined');
                                    onNotify(res.message);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold text-[11px] inline-flex items-center gap-1"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Decline</span>
                                </button>
                              </>
                            )}

                            {req.status === 'pending' && !incoming && recipientIsAnotherProfileHere && (
                              <button
                                type="button"
                                onClick={() => onSwitchLocalPlayer(req.toPlayerId)}
                                className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-300 font-semibold text-[11px] inline-flex items-center gap-1"
                                title={`Switch to ${req.toUsername} to respond`}
                              >
                                <ArrowLeftRight className="w-3 h-3" />
                                <span>Switch &amp; Reply</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={async () => {
                                const res = await onRemoveDeviceRequest(req.id);
                                onNotify(res.message);
                              }}
                              className="p-1.5 rounded-lg bg-stone-800 hover:bg-red-500/20 hover:text-red-400 text-stone-400 transition-colors"
                              title={req.status === 'pending' && outgoing ? 'Cancel request' : 'Remove row'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : !authReady ? (
        <div className="bg-stone-950/80 border border-stone-800 rounded-2xl p-6 text-center text-sm text-stone-400">
          Connecting to cloud...
        </div>
      ) : !cloudUser ? (
        <div className="bg-stone-950/80 border border-sky-400/30 rounded-2xl p-6 space-y-5 text-center">
          <div className="flex flex-col items-center gap-3">
            <div
              className={`w-16 h-16 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-center text-3xl ${activeSkin.style}`}
            >
              {activeSkin.emoji}
            </div>
            <div>
              <div className="text-base font-extrabold text-stone-100">{activeDisplayName}</div>
              <div className="text-xs font-semibold text-stone-400">{activeUsername}</div>
            </div>
          </div>

          <p className="text-xs text-stone-300 max-w-md mx-auto leading-relaxed">
            Sign in with Google to publish your <span className="text-sky-300 font-bold">{activeUsername}</span> handle to Cloud Friends, or switch to the{' '}
            <button
              type="button"
              onClick={() => setActiveTab('table')}
              className="text-emerald-300 font-bold underline underline-offset-2 hover:text-emerald-200"
            >
              Friends Table
            </button>{' '}
            to send requests without Cloud Sign-In.
          </p>

          {statusFeedback && !statusFeedback.ok && (
            <div className="text-xs font-semibold text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-2.5">
              {statusFeedback.message}
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={handleConnect}
            className="px-6 py-3 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-400 hover:from-sky-300 hover:to-cyan-300 disabled:opacity-60 text-stone-950 font-extrabold text-sm inline-flex items-center gap-2 shadow-lg"
          >
            <Cloud className="w-4 h-4" />
            <span>{busy ? 'Linking...' : 'Link to Cloud (Google Sign-In)'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Cloud Linked Profile Summary */}
          <div className="bg-stone-950/80 border border-sky-400/30 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-12 h-12 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-center text-2xl shrink-0 ${activeSkin.style}`}
              >
                {activeSkin.emoji}
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                  Cloud Linked
                </div>
                <div className="text-sm font-extrabold text-stone-100 truncate">
                  {cloudProfile?.displayName || activeDisplayName}
                </div>
                <div className="text-xs text-stone-400 truncate">
                  {cloudProfile?.username || activeUsername}
                  {cloudUser.email ? ` · ${cloudUser.email}` : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={syncingProfile}
                onClick={async () => {
                  const res = await onSyncProfile();
                  setStatusFeedback(res);
                  onNotify(res.message);
                }}
                className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold flex items-center gap-1.5"
                title="Sync active player to cloud"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${syncingProfile ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await onUnlinkCloud();
                  onNotify(res.message);
                }}
                className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-red-500/20 hover:text-red-300 text-stone-300 text-xs font-semibold flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {handleConflict && (
            <div className="bg-amber-500/10 border border-amber-400/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-200">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{handleConflict}</span>
              </div>
              <button
                type="button"
                onClick={onGoToPlayers}
                className="px-3 py-1.5 rounded-lg bg-amber-400 text-stone-950 font-bold text-xs shrink-0"
              >
                Change @username
              </button>
            </div>
          )}

          {/* Send Friend Request by Username */}
          <form
            onSubmit={handleSendCloud}
            className="bg-stone-950/80 border border-stone-800 rounded-2xl p-5 space-y-3"
          >
            <label className="text-xs font-semibold uppercase tracking-wider text-stone-300 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-yellow-400" />
              <span>Send Friend Request by Username</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={targetUsername}
                maxLength={25}
                onKeyDown={e => handleProtectedAtKeyDown(e, setTargetUsername)}
                onChange={e => handleProtectedAtChange(e, setTargetUsername)}
                placeholder="@username (e.g. @Player 2)"
                className="flex-1 bg-stone-900 border border-stone-800 rounded-xl px-4 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:outline-none focus:border-sky-400 transition-colors"
              />
              <button
                type="submit"
                disabled={busy || !targetUsername.replace(/^@+/, '').trim()}
                className="px-5 py-2.5 bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 disabled:opacity-50 text-stone-950 font-bold rounded-xl text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Send Request</span>
              </button>
            </div>
            {statusFeedback && (
              <p
                className={`text-xs font-semibold ${
                  statusFeedback.ok ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {statusFeedback.message}
              </p>
            )}
          </form>

          {/* Incoming Friend Requests */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400">
              Incoming Friend Requests ({pendingIncoming.length})
            </h3>
            {pendingIncoming.length === 0 ? (
              <div className="bg-stone-950/50 border border-stone-800/80 rounded-2xl p-4 text-xs text-stone-500">
                No incoming friend requests right now.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingIncoming.map(req => {
                  const skin = getSkinPreview(req.fromSkin);
                  return (
                    <div
                      key={req.id}
                      className="p-3.5 rounded-2xl border border-sky-400/30 bg-sky-500/10 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl bg-stone-900 flex items-center justify-center text-xl shrink-0 ${skin.style}`}
                        >
                          {skin.emoji}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-stone-100 truncate">
                            {req.fromDisplayName}
                          </div>
                          <div className="text-xs text-stone-400 truncate">
                            {req.fromUsername}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await onRespondRequest(req.id, 'accepted');
                            onNotify(res.message);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-bold text-xs flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Accept</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await onRespondRequest(req.id, 'declined');
                            onNotify(res.message);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-semibold text-xs flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Decline</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Friends List */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              <span>Friends ({acceptedFriends.length})</span>
            </h3>
            {acceptedFriends.length === 0 ? (
              <div className="bg-stone-950/50 border border-stone-800/80 rounded-2xl p-4 text-xs text-stone-500">
                No friends added yet. Type someone&apos;s @username above to send a friend request!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {acceptedFriends.map(friend => {
                  const skin = getSkinPreview(friend.skinId);
                  return (
                    <div
                      key={friend.requestId}
                      className="p-3.5 rounded-2xl border border-stone-800 bg-stone-950/70 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl bg-stone-900 flex items-center justify-center text-xl shrink-0 ${skin.style}`}
                        >
                          {skin.emoji}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-stone-100 truncate">
                            {friend.displayName}
                          </div>
                          <div className="text-xs text-stone-400 truncate">
                            {friend.username}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await onRemoveRequest(friend.requestId);
                          onNotify(res.message);
                        }}
                        className="p-2 rounded-xl bg-stone-800 hover:bg-red-500/20 hover:text-red-400 text-stone-400 transition-colors shrink-0"
                        title="Remove friend"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Sent Outgoing Requests */}
          {pendingOutgoing.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                Sent Requests ({pendingOutgoing.length})
              </h3>
              <div className="space-y-2">
                {pendingOutgoing.map(req => {
                  const skin = getSkinPreview(req.toSkin);
                  return (
                    <div
                      key={req.id}
                      className="p-3 rounded-2xl border border-stone-800 bg-stone-950/50 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl bg-stone-900 flex items-center justify-center text-lg shrink-0 ${skin.style}`}
                        >
                          {skin.emoji}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-stone-200 truncate">
                            {req.toDisplayName}{' '}
                            <span className="text-stone-400 font-normal">({req.toUsername})</span>
                          </div>
                          <div className="text-[11px] text-amber-400 font-semibold">Pending</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await onRemoveRequest(req.id);
                          onNotify(res.message);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-semibold shrink-0"
                      >
                        Cancel
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
