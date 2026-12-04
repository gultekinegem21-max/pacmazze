import { useCallback, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, toHandleKey } from '../firebase';
import { ActionResult } from './useCloudFriends';

export interface DeviceFriendRequest {
  id: string;
  fromDeviceId: string;
  fromPlayerId: string;
  fromUsername: string;
  fromDisplayName: string;
  fromSkin: string;
  toDeviceId: string;
  toPlayerId: string;
  toUsername: string;
  toDisplayName: string;
  toSkin: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
  updatedAt?: number;
}

export interface DevicePlayerInput {
  id: string;
  username: string;
  displayName: string;
  selectedSkin: string;
}

export interface DeviceActionResult extends ActionResult {
  cloudUserFound?: boolean;
  notFound?: boolean;
}

const STORAGE_DEVICE_ID_KEY = 'pac_device_id';
const STORAGE_DEVICE_SECRET_KEY = 'pac_device_secret';

function randomToken(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
}

function getOrCreateDeviceCredentials(): { deviceId: string; deviceSecret: string } {
  if (typeof window === 'undefined') {
    return { deviceId: 'dev_ssr', deviceSecret: 'ssr_placeholder_secret_0000' };
  }
  try {
    let deviceId = localStorage.getItem(STORAGE_DEVICE_ID_KEY) || '';
    let deviceSecret = localStorage.getItem(STORAGE_DEVICE_SECRET_KEY) || '';
    if (!/^[a-zA-Z0-9_-]{4,80}$/.test(deviceId)) {
      deviceId = `dev_${randomToken(8)}`;
      localStorage.setItem(STORAGE_DEVICE_ID_KEY, deviceId);
    }
    if (!/^[a-zA-Z0-9_-]{16,128}$/.test(deviceSecret)) {
      deviceSecret = randomToken(16);
      localStorage.setItem(STORAGE_DEVICE_SECRET_KEY, deviceSecret);
    }
    return { deviceId, deviceSecret };
  } catch {
    return { deviceId: `dev_${randomToken(8)}`, deviceSecret: randomToken(16) };
  }
}

export function useDeviceFriends(
  players: DevicePlayerInput[],
  isFriendsScreenOpen: boolean
) {
  const [{ deviceId, deviceSecret }] = useState(getOrCreateDeviceCredentials);
  const [requests, setRequests] = useState<DeviceFriendRequest[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const isWebHttp =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:');

  const syncPlayers = useCallback(async () => {
    if (!isWebHttp || players.length === 0) return;
    try {
      await fetch('/api/friends/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId,
          deviceSecret,
          players: players.map(p => ({
            id: p.id,
            username: p.username,
            displayName: p.displayName,
            selectedSkin: p.selectedSkin,
          })),
        }),
      });
    } catch {
      // Ignore transient network failures during background sync
    }
  }, [isWebHttp, deviceId, deviceSecret, players]);

  const refreshRequests = useCallback(async () => {
    if (!isWebHttp) return;
    try {
      const res = await fetch(
        `/api/friends/requests?deviceId=${encodeURIComponent(deviceId)}`,
        {
          headers: { 'x-device-secret': deviceSecret },
        }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data?.ok && Array.isArray(data.requests)) {
        setRequests(data.requests);
      }
    } catch {
      // Ignore transient network errors
    }
  }, [isWebHttp, deviceId, deviceSecret]);

  // Register device players whenever players change
  useEffect(() => {
    void syncPlayers().then(() => refreshRequests());
  }, [syncPlayers, refreshRequests]);

  // Poll for incoming cross-device requests
  useEffect(() => {
    if (!isWebHttp) return;
    const intervalMs = isFriendsScreenOpen ? 4000 : 15000;
    const timer = window.setInterval(() => {
      void refreshRequests();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isWebHttp, isFriendsScreenOpen, refreshRequests]);

  const sendRequest = async (
    rawUsername: string,
    activePlayerId: string
  ): Promise<DeviceActionResult> => {
    const cleanBody = rawUsername.trim().replace(/^@+/, '').trim().slice(0, 24);
    if (!cleanBody) {
      return { ok: false, message: 'Enter a @username to send a request.' };
    }
    const targetHandle = `@${cleanBody}`;

    setLoading(true);
    try {
      // Ensure latest active player list is registered before lookup
      await syncPlayers();

      if (isWebHttp) {
        try {
          const res = await fetch('/api/friends/request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              deviceId,
              deviceSecret,
              fromPlayerId: activePlayerId,
              toUsername: targetHandle,
            }),
          });
          const data = await res.json().catch(() => null);
          if (res.ok && data?.ok) {
            await refreshRequests();
            return { ok: true, message: data.message || `Request sent to ${targetHandle}!` };
          }
          if (res.status !== 404 && data?.message) {
            return { ok: false, message: data.message };
          }
        } catch {
          // Fall through to Cloud check if server endpoint unreachable
        }
      }

      // Also check global Cloud public handle directory (exact get, zero PII)
      const handleKey = toHandleKey(cleanBody);
      let cloudExists = false;
      try {
        const snap = await getDoc(doc(db, 'usernames', handleKey));
        cloudExists = snap.exists();
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `usernames/${handleKey}`);
      }

      if (cloudExists) {
        return {
          ok: false,
          cloudUserFound: true,
          message: `Found "${targetHandle}" in Cloud Friends! Sign in with Google on the Cloud Friends tab to send them a request.`,
        };
      }

      return {
        ok: false,
        notFound: true,
        message: `Player "${targetHandle}" does not exist on any active device or in Cloud.`,
      };
    } finally {
      setLoading(false);
    }
  };

  const respondRequest = async (
    requestId: string,
    decision: 'accepted' | 'declined'
  ): Promise<ActionResult> => {
    if (!isWebHttp) {
      return { ok: false, message: 'Network connection required to respond.' };
    }
    try {
      const res = await fetch('/api/friends/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId,
          deviceSecret,
          requestId,
          decision,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        await refreshRequests();
        return { ok: true, message: data.message };
      }
      return { ok: false, message: data?.message || 'Could not update request.' };
    } catch {
      return { ok: false, message: 'Network error updating request.' };
    }
  };

  const removeRequest = async (requestId: string): Promise<ActionResult> => {
    if (!isWebHttp) {
      return { ok: false, message: 'Network connection required to remove request.' };
    }
    try {
      const res = await fetch(
        `/api/friends/request/${encodeURIComponent(requestId)}?deviceId=${encodeURIComponent(deviceId)}`,
        {
          method: 'DELETE',
          headers: { 'x-device-secret': deviceSecret },
        }
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setRequests(prev => prev.filter(r => r.id !== requestId));
        return { ok: true, message: data.message || 'Removed from requests table.' };
      }
      return { ok: false, message: data?.message || 'Could not remove request.' };
    } catch {
      return { ok: false, message: 'Network error removing request.' };
    }
  };

  return {
    deviceId,
    requests,
    loading,
    refreshRequests,
    sendRequest,
    respondRequest,
    removeRequest,
  };
}
