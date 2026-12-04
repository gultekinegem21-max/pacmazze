import { useEffect, useState, useCallback } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  OperationType,
  handleFirestoreError,
  toHandleKey,
  clampText,
  CloudFriendRequest,
  CloudPublicHandle,
} from '../firebase';

export interface LocalPlayerSnapshot {
  username: string;
  displayName: string;
  selectedSkin: string;
  wins: number;
  highScore: number;
}

export interface CloudUserProfile {
  uid: string;
  handleKey: string;
  username: string;
  displayName: string;
  selectedSkin: string;
  wins: number;
  highScore: number;
}

export interface ActionResult {
  ok: boolean;
  message: string;
}

function formatCloudErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('Quota exceeded')) {
    return 'Cloud database daily free quota exceeded. Please try again tomorrow.';
  }
  if (raw.includes('popup-closed-by-user')) {
    return 'Sign-in window was closed before completing.';
  }
  if (raw.includes('popup-blocked')) {
    return 'Sign-in popup was blocked. Please allow popups and try again.';
  }
  return fallback;
}

export function useCloudFriends(activePlayer: LocalPlayerSnapshot) {
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudProfile, setCloudProfile] = useState<CloudUserProfile | null>(null);
  const [incomingRequests, setIncomingRequests] = useState<CloudFriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<CloudFriendRequest[]>([]);
  const [syncingProfile, setSyncingProfile] = useState<boolean>(false);
  const [handleConflict, setHandleConflict] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, user => {
      setCloudUser(user);
      setAuthReady(true);
      if (!user) {
        setCloudProfile(null);
        setIncomingRequests([]);
        setOutgoingRequests([]);
        setHandleConflict(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !cloudUser) return;

    const userPath = `users/${cloudUser.uid}`;
    const unsubUser = onSnapshot(
      doc(db, 'users', cloudUser.uid),
      snap => {
        if (snap.exists()) {
          setCloudProfile(snap.data() as CloudUserProfile);
        } else {
          setCloudProfile(null);
        }
      },
      error => {
        handleFirestoreError(error, OperationType.GET, userPath);
      }
    );

    const incomingQuery = query(
      collection(db, 'friendRequests'),
      where('toUid', '==', cloudUser.uid)
    );
    const unsubIncoming = onSnapshot(
      incomingQuery,
      snap => {
        const list: CloudFriendRequest[] = snap.docs.map(d => ({
          id: d.id,
          ...(d.data() as Omit<CloudFriendRequest, 'id'>),
        }));
        setIncomingRequests(list);
      },
      error => {
        handleFirestoreError(error, OperationType.LIST, 'friendRequests');
      }
    );

    const outgoingQuery = query(
      collection(db, 'friendRequests'),
      where('fromUid', '==', cloudUser.uid)
    );
    const unsubOutgoing = onSnapshot(
      outgoingQuery,
      snap => {
        const list: CloudFriendRequest[] = snap.docs.map(d => ({
          id: d.id,
          ...(d.data() as Omit<CloudFriendRequest, 'id'>),
        }));
        setOutgoingRequests(list);
      },
      error => {
        handleFirestoreError(error, OperationType.LIST, 'friendRequests');
      }
    );

    return () => {
      unsubUser();
      unsubIncoming();
      unsubOutgoing();
    };
  }, [authReady, cloudUser]);

  const syncProfileToCloud = useCallback(
    async (player: LocalPlayerSnapshot): Promise<ActionResult> => {
      const user = auth.currentUser;
      if (!user) {
        return { ok: false, message: 'Sign in with Google first to link to the cloud.' };
      }

      const cleanUsernameBody = player.username.trim().replace(/^@+/, '').trim() || 'Player 1';
      const formattedUsername = clampText(`@${cleanUsernameBody}`, 25, '@Player 1');
      const cleanDisplay = clampText(player.displayName || cleanUsernameBody, 24, 'Player 1');
      const cleanSkin = clampText(player.selectedSkin, 32, 'skin_0');
      const cleanWins = Math.max(0, Math.floor(player.wins || 0));
      const cleanHighScore = Math.max(0, Math.floor(player.highScore || 0));
      const newHandleKey = toHandleKey(formattedUsername);

      setSyncingProfile(true);
      setHandleConflict(null);

      try {
        const userRef = doc(db, 'users', user.uid);
        const newHandleRef = doc(db, 'usernames', newHandleKey);

        let userSnap;
        try {
          userSnap = await getDoc(userRef);
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        }

        let newHandleSnap;
        try {
          newHandleSnap = await getDoc(newHandleRef);
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `usernames/${newHandleKey}`);
        }

        if (newHandleSnap.exists()) {
          const existingOwner = newHandleSnap.data()?.uid;
          if (existingOwner && existingOwner !== user.uid) {
            const msg = `The username "${formattedUsername}" is already claimed in the cloud by another player. Change your @username on the Players page to sync.`;
            setHandleConflict(msg);
            return { ok: false, message: msg };
          }
        }

        const batch = writeBatch(db);
        const publicPayload = {
          uid: user.uid,
          username: formattedUsername,
          usernameLower: formattedUsername.toLowerCase(),
          displayName: cleanDisplay,
          selectedSkin: cleanSkin,
          wins: cleanWins,
          highScore: cleanHighScore,
          updatedAt: serverTimestamp(),
        };

        if (!userSnap.exists()) {
          batch.set(userRef, {
            uid: user.uid,
            handleKey: newHandleKey,
            username: formattedUsername,
            displayName: cleanDisplay,
            selectedSkin: cleanSkin,
            wins: cleanWins,
            highScore: cleanHighScore,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(newHandleRef, publicPayload);
        } else {
          const prevData = userSnap.data() as CloudUserProfile;
          const oldHandleKey = prevData.handleKey;

          batch.update(userRef, {
            handleKey: newHandleKey,
            username: formattedUsername,
            displayName: cleanDisplay,
            selectedSkin: cleanSkin,
            wins: cleanWins,
            highScore: cleanHighScore,
            updatedAt: serverTimestamp(),
          });

          if (oldHandleKey && oldHandleKey !== newHandleKey) {
            batch.delete(doc(db, 'usernames', oldHandleKey));
            batch.set(newHandleRef, publicPayload);
          } else if (newHandleSnap.exists()) {
            batch.update(newHandleRef, {
              username: formattedUsername,
              usernameLower: formattedUsername.toLowerCase(),
              displayName: cleanDisplay,
              selectedSkin: cleanSkin,
              wins: cleanWins,
              highScore: cleanHighScore,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(newHandleRef, publicPayload);
          }
        }

        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
        }

        return { ok: true, message: `Cloud profile synced as ${formattedUsername}!` };
      } catch (err) {
        return {
          ok: false,
          message: formatCloudErrorMessage(err, 'Could not sync profile to cloud.'),
        };
      } finally {
        setSyncingProfile(false);
      }
    },
    []
  );

  // Auto-sync active player info whenever user is linked and profile stats/name change
  useEffect(() => {
    if (!authReady || !cloudUser) return;
    syncProfileToCloud(activePlayer);
  }, [
    authReady,
    cloudUser?.uid,
    activePlayer.username,
    activePlayer.displayName,
    activePlayer.selectedSkin,
    activePlayer.wins,
    activePlayer.highScore,
    syncProfileToCloud,
  ]);

  const linkToCloud = async (): Promise<ActionResult> => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        const syncRes = await syncProfileToCloud(activePlayer);
        if (!syncRes.ok) return syncRes;
        return { ok: true, message: `Linked to cloud as ${activePlayer.username}!` };
      }
      return { ok: false, message: 'Sign-in did not complete.' };
    } catch (err) {
      return {
        ok: false,
        message: formatCloudErrorMessage(err, 'Could not sign in with Google.'),
      };
    }
  };

  const unlinkCloud = async (): Promise<ActionResult> => {
    try {
      await signOut(auth);
      return { ok: true, message: 'Signed out from cloud.' };
    } catch (err) {
      return { ok: false, message: 'Could not sign out cleanly.' };
    }
  };

  const respondToFriendRequest = async (
    requestId: string,
    decision: 'accepted' | 'declined'
  ): Promise<ActionResult> => {
    const user = auth.currentUser;
    if (!user) {
      return { ok: false, message: 'Sign in to respond to friend requests.' };
    }

    const cleanUsernameBody = activePlayer.username.trim().replace(/^@+/, '').trim() || 'Player 1';
    const formattedUsername = clampText(`@${cleanUsernameBody}`, 25, '@Player 1');
    const cleanDisplay = clampText(activePlayer.displayName || cleanUsernameBody, 24, 'Player 1');
    const cleanSkin = clampText(activePlayer.selectedSkin, 32, 'skin_0');

    try {
      const reqRef = doc(db, 'friendRequests', requestId);
      try {
        await updateDoc(reqRef, {
          status: decision,
          toDisplayName: cleanDisplay,
          toUsername: formattedUsername,
          toSkin: cleanSkin,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `friendRequests/${requestId}`);
      }
      return {
        ok: true,
        message:
          decision === 'accepted' ? 'Friend request accepted!' : 'Friend request declined.',
      };
    } catch (err) {
      return {
        ok: false,
        message: formatCloudErrorMessage(err, 'Could not update friend request.'),
      };
    }
  };

  const sendFriendRequestByUsername = async (rawTargetUsername: string): Promise<ActionResult> => {
    const user = auth.currentUser;
    if (!user) {
      return { ok: false, message: 'Link to the cloud first to send friend requests.' };
    }

    const cleanTargetBody = rawTargetUsername.trim().replace(/^@+/, '').trim();
    if (!cleanTargetBody) {
      return { ok: false, message: 'Enter a player @username to send a friend request.' };
    }

    if (!cloudProfile) {
      const syncRes = await syncProfileToCloud(activePlayer);
      if (!syncRes.ok) return syncRes;
    }

    const targetHandleKey = toHandleKey(cleanTargetBody);
    try {
      const targetHandleRef = doc(db, 'usernames', targetHandleKey);
      let targetSnap;
      try {
        targetSnap = await getDoc(targetHandleRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `usernames/${targetHandleKey}`);
      }

      if (!targetSnap.exists()) {
        return {
          ok: false,
          message: `No cloud player found for "@${cleanTargetBody}". Make sure they linked to the cloud first!`,
        };
      }

      const target = targetSnap.data() as CloudPublicHandle;
      if (target.uid === user.uid) {
        return { ok: false, message: "You can't send a friend request to yourself." };
      }

      const alreadyAccepted =
        incomingRequests.some(r => r.fromUid === target.uid && r.status === 'accepted') ||
        outgoingRequests.some(r => r.toUid === target.uid && r.status === 'accepted');
      if (alreadyAccepted) {
        return {
          ok: false,
          message: `You and ${target.displayName} (${target.username}) are already friends!`,
        };
      }

      const incomingPending = incomingRequests.find(
        r => r.fromUid === target.uid && r.status === 'pending'
      );
      if (incomingPending) {
        const res = await respondToFriendRequest(incomingPending.id, 'accepted');
        if (!res.ok) return res;
        return {
          ok: true,
          message: `${target.displayName} (${target.username}) already requested you — now friends!`,
        };
      }

      const existingOutgoing = outgoingRequests.find(r => r.toUid === target.uid);
      const requestId = `${user.uid}__${target.uid}`;
      const reqRef = doc(db, 'friendRequests', requestId);

      if (existingOutgoing) {
        if (existingOutgoing.status === 'pending') {
          return {
            ok: false,
            message: `Friend request already pending for ${target.username}.`,
          };
        }
        // Clean up a previously declined entry before sending a new request
        try {
          await deleteDoc(reqRef);
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `friendRequests/${requestId}`);
        }
      }

      const cleanSenderBody = activePlayer.username.trim().replace(/^@+/, '').trim() || 'Player 1';
      const fromUsername = clampText(`@${cleanSenderBody}`, 25, '@Player 1');
      const fromDisplayName = clampText(activePlayer.displayName || cleanSenderBody, 24, 'Player 1');
      const fromSkin = clampText(activePlayer.selectedSkin, 32, 'skin_0');

      try {
        await setDoc(reqRef, {
          fromUid: user.uid,
          toUid: target.uid,
          fromUsername,
          fromDisplayName,
          fromSkin,
          toUsername: clampText(target.username, 25, `@${targetHandleKey}`),
          toDisplayName: clampText(target.displayName, 24, targetHandleKey),
          toSkin: clampText(target.selectedSkin, 32, 'skin_0'),
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `friendRequests/${requestId}`);
      }

      return {
        ok: true,
        message: `Friend request sent to ${target.displayName} (${target.username})!`,
      };
    } catch (err) {
      return {
        ok: false,
        message: formatCloudErrorMessage(err, 'Could not send friend request.'),
      };
    }
  };

  const removeFriendRequest = async (requestId: string): Promise<ActionResult> => {
    if (!auth.currentUser) {
      return { ok: false, message: 'Sign in first.' };
    }
    try {
      try {
        await deleteDoc(doc(db, 'friendRequests', requestId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `friendRequests/${requestId}`);
      }
      return { ok: true, message: 'Removed from friends list.' };
    } catch (err) {
      return {
        ok: false,
        message: formatCloudErrorMessage(err, 'Could not remove friend entry.'),
      };
    }
  };

  const pendingIncoming = incomingRequests.filter(r => r.status === 'pending');
  const pendingOutgoing = outgoingRequests.filter(r => r.status === 'pending');
  const acceptedFriends = [
    ...incomingRequests
      .filter(r => r.status === 'accepted')
      .map(r => ({
        requestId: r.id,
        uid: r.fromUid,
        username: r.fromUsername,
        displayName: r.fromDisplayName,
        skinId: r.fromSkin,
      })),
    ...outgoingRequests
      .filter(r => r.status === 'accepted')
      .map(r => ({
        requestId: r.id,
        uid: r.toUid,
        username: r.toUsername,
        displayName: r.toDisplayName,
        skinId: r.toSkin,
      })),
  ];

  return {
    cloudUser,
    authReady,
    cloudProfile,
    syncingProfile,
    handleConflict,
    pendingIncoming,
    pendingOutgoing,
    acceptedFriends,
    linkToCloud,
    unlinkCloud,
    syncProfileToCloud,
    sendFriendRequestByUsername,
    respondToFriendRequest,
    removeFriendRequest,
  };
}
