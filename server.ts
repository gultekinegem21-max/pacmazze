/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import http from 'http';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json());

  // Initialize Gemini AI client
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  // API endpoint for AI-generated custom maze / story / lore
  app.post('/api/ai-maze', async (req, res) => {
    try {
      const { prompt, difficulty } = req.body;
      if (!prompt) {
        return res.status(400).json({ error: 'Prompt is required' });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Create an immersive maze adventure setting based on this theme/prompt: "${prompt}". Difficulty level: ${difficulty || 'medium'}.`,
        config: {
          systemInstruction: `You are a master dungeon master and game designer. Generate a creative maze theme, backstory, guardian monster name, exit riddle, and power-up flavor text in JSON format.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Catchy title for this maze adventure' },
              description: { type: Type.STRING, description: 'Atmospheric lore description of the maze' },
              monsterName: { type: Type.STRING, description: 'Name of the guardian or creature in the maze' },
              exitRiddle: { type: Type.STRING, description: 'A riddle or clue needed to unlock the exit' },
              powerUpName: { type: Type.STRING, description: 'The thematic name for power-ups in this maze' },
              wallColor: { type: Type.STRING, description: 'Tailwind color class or hex suggestion for walls, e.g. bg-stone-800' },
              floorColor: { type: Type.STRING, description: 'Tailwind color class or hex suggestion for floor' }
            },
            required: ['title', 'description', 'monsterName', 'exitRiddle', 'powerUpName']
          }
        }
      });

      const jsonText = response.text || '{}';
      const mazeData = JSON.parse(jsonText);
      res.json(mazeData);
    } catch (error: any) {
      console.error('Gemini AI error:', error);
      res.status(500).json({ error: error.message || 'Failed to generate AI maze' });
    }
  });

  let pendingStandaloneBuild: Promise<void> | null = null;

  app.get('/api/download-game', async (_req, res) => {
    try {
      const distDir = path.resolve(__dirname, 'dist');
      const standalonePath = path.join(distDir, 'PACMAZZE.html');

      if (!fs.existsSync(standalonePath)) {
        if (!pendingStandaloneBuild) {
          const { build } = await import('vite');
          pendingStandaloneBuild = build().then(() => undefined).finally(() => {
            pendingStandaloneBuild = null;
          });
        }
        await pendingStandaloneBuild;
      }

      if (!fs.existsSync(standalonePath)) {
        return res.status(500).json({ error: 'Standalone game package not available' });
      }

      res.setHeader('Content-Disposition', 'attachment; filename="PACMAZZE.html"');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.sendFile(standalonePath);
    } catch (error: any) {
      console.error('Download game error:', error);
      res.status(500).json({ error: error.message || 'Failed to prepare game download' });
    }
  });

  // --- Cross-Device No-Cloud Friend Requests Store & API ---
  interface DeviceAuthRecord {
    deviceId: string;
    secretHash: string;
    updatedAt: number;
  }

  interface DevicePlayerRecord {
    key: string;
    deviceId: string;
    playerId: string;
    username: string;
    usernameLower: string;
    displayName: string;
    displayNameLower: string;
    selectedSkin: string;
    updatedAt: number;
  }

  interface ServerFriendRequest {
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
    updatedAt: number;
  }

  interface FriendsStore {
    devices: Record<string, DeviceAuthRecord>;
    players: Record<string, DevicePlayerRecord>;
    requests: ServerFriendRequest[];
  }

  const FRIENDS_STORE_PATH = path.join(__dirname, '.pacmazze-friends.json');

  function loadFriendsStore(): FriendsStore {
    try {
      if (fs.existsSync(FRIENDS_STORE_PATH)) {
        const raw = fs.readFileSync(FRIENDS_STORE_PATH, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            devices: parsed.devices && typeof parsed.devices === 'object' ? parsed.devices : {},
            players: parsed.players && typeof parsed.players === 'object' ? parsed.players : {},
            requests: Array.isArray(parsed.requests) ? parsed.requests : [],
          };
        }
      }
    } catch (err) {
      console.error('Failed to read friends store:', err);
    }
    return { devices: {}, players: {}, requests: [] };
  }

  const friendsStore: FriendsStore = loadFriendsStore();

  function saveFriendsStore() {
    try {
      fs.writeFileSync(FRIENDS_STORE_PATH, JSON.stringify(friendsStore), 'utf-8');
    } catch (err) {
      console.error('Failed to save friends store:', err);
    }
  }

  function hashSecret(secret: string): string {
    return crypto.createHash('sha256').update(secret).digest('hex');
  }

  function isValidTokenId(val: unknown, min = 4, max = 80): val is string {
    return typeof val === 'string' && val.length >= min && val.length <= max && /^[a-zA-Z0-9_-]+$/.test(val);
  }

  function formatServerAtHandle(raw: string): string {
    const body = raw.trim().replace(/^@+/, '').trim().slice(0, 24);
    return body ? `@${body}` : '';
  }

  function verifyOrRegisterDevice(deviceId: unknown, deviceSecret: unknown, createIfMissing: boolean): boolean {
    if (!isValidTokenId(deviceId, 4, 80) || !isValidTokenId(deviceSecret, 16, 128)) {
      return false;
    }
    const incomingHash = hashSecret(deviceSecret);
    const existing = friendsStore.devices[deviceId];
    if (!existing) {
      if (!createIfMissing) return false;
      friendsStore.devices[deviceId] = {
        deviceId,
        secretHash: incomingHash,
        updatedAt: Date.now(),
      };
      return true;
    }
    const a = Buffer.from(existing.secretHash, 'hex');
    const b = Buffer.from(incomingHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return false;
    }
    existing.updatedAt = Date.now();
    return true;
  }

  app.post('/api/friends/register', (req, res) => {
    const { deviceId, deviceSecret, players } = req.body || {};
    if (!verifyOrRegisterDevice(deviceId, deviceSecret, true)) {
      return res.status(403).json({ ok: false, message: 'Invalid device credentials.' });
    }
    if (!Array.isArray(players)) {
      return res.status(400).json({ ok: false, message: 'Invalid players list.' });
    }

    const now = Date.now();
    // Remove stale players previously owned by this deviceId so deletions/renames stay synced
    for (const key of Object.keys(friendsStore.players)) {
      if (friendsStore.players[key].deviceId === deviceId) {
        delete friendsStore.players[key];
      }
    }

    for (const p of players.slice(0, 50)) {
      if (!p || typeof p !== 'object') continue;
      if (!isValidTokenId(p.id, 1, 64)) continue;
      const handle = typeof p.username === 'string' ? formatServerAtHandle(p.username) : '';
      if (!handle) continue;
      const display =
        typeof p.displayName === 'string' && p.displayName.trim()
          ? p.displayName.trim().slice(0, 24)
          : handle.slice(1);
      const skin =
        typeof p.selectedSkin === 'string' && p.selectedSkin.trim()
          ? p.selectedSkin.trim().slice(0, 32)
          : 'skin_0';

      const key = `${deviceId}::${p.id}`;
      friendsStore.players[key] = {
        key,
        deviceId,
        playerId: p.id,
        username: handle,
        usernameLower: handle.toLowerCase(),
        displayName: display,
        displayNameLower: display.toLowerCase(),
        selectedSkin: skin,
        updatedAt: now,
      };
    }

    saveFriendsStore();
    return res.json({ ok: true });
  });

  app.get('/api/friends/requests', (req, res) => {
    const deviceId = req.query.deviceId;
    const deviceSecret = req.header('x-device-secret');
    if (!verifyOrRegisterDevice(deviceId, deviceSecret, false)) {
      return res.json({ ok: true, requests: [] });
    }
    const mine = friendsStore.requests
      .filter(r => r.fromDeviceId === deviceId || r.toDeviceId === deviceId)
      .sort((a, b) => b.createdAt - a.createdAt);
    return res.json({ ok: true, requests: mine });
  });

  app.post('/api/friends/request', (req, res) => {
    const { deviceId, deviceSecret, fromPlayerId, toUsername } = req.body || {};
    if (!verifyOrRegisterDevice(deviceId, deviceSecret, true)) {
      return res.status(403).json({ ok: false, message: 'Invalid device credentials.' });
    }
    if (!isValidTokenId(fromPlayerId, 1, 64) || typeof toUsername !== 'string') {
      return res.status(400).json({ ok: false, message: 'Invalid request payload.' });
    }

    const senderKey = `${deviceId}::${fromPlayerId}`;
    const sender = friendsStore.players[senderKey];
    if (!sender) {
      return res.status(400).json({ ok: false, message: 'Active player profile is still syncing. Try again.' });
    }

    const cleanBody = toUsername.trim().replace(/^@+/, '').trim().slice(0, 24);
    if (!cleanBody) {
      return res.status(400).json({ ok: false, message: 'Enter a @username to send a request.' });
    }
    const targetHandle = `@${cleanBody}`;
    const targetLower = targetHandle.toLowerCase();
    const cleanBodyLower = cleanBody.toLowerCase();

    if (targetLower === sender.usernameLower || cleanBodyLower === sender.displayNameLower) {
      return res.status(400).json({ ok: false, message: 'You cannot send a friend request to yourself.' });
    }

    const candidates = Object.values(friendsStore.players).filter(
      p => !(p.deviceId === deviceId && p.playerId === fromPlayerId)
    );
    const exactUsernameMatches = candidates
      .filter(p => p.usernameLower === targetLower)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const displayMatches = candidates
      .filter(p => p.displayNameLower === cleanBodyLower)
      .sort((a, b) => b.updatedAt - a.updatedAt);

    const target = exactUsernameMatches[0] || displayMatches[0];
    if (!target) {
      return res.status(404).json({
        ok: false,
        notFound: true,
        message: `Player "${targetHandle}" was not found on any active device.`,
      });
    }

    const existing = friendsStore.requests.find(r => {
      const forward =
        r.fromDeviceId === sender.deviceId &&
        r.fromPlayerId === sender.playerId &&
        r.toDeviceId === target.deviceId &&
        r.toPlayerId === target.playerId;
      const reverse =
        r.fromDeviceId === target.deviceId &&
        r.fromPlayerId === target.playerId &&
        r.toDeviceId === sender.deviceId &&
        r.toPlayerId === sender.playerId;
      return (forward || reverse) && r.status !== 'declined';
    });

    if (existing) {
      if (existing.status === 'accepted') {
        return res.status(409).json({
          ok: false,
          message: `You are already friends with ${target.username}.`,
        });
      }
      if (existing.toDeviceId === sender.deviceId && existing.toPlayerId === sender.playerId) {
        existing.status = 'accepted';
        existing.updatedAt = Date.now();
        saveFriendsStore();
        return res.json({
          ok: true,
          message: `${target.username} already requested you — now friends!`,
          request: existing,
        });
      }
      return res.status(409).json({
        ok: false,
        message: `There is already a pending request with ${target.username}.`,
      });
    }

    const now = Date.now();
    const created: ServerFriendRequest = {
      id: `srv_req_${now}_${crypto.randomBytes(4).toString('hex')}`,
      fromDeviceId: sender.deviceId,
      fromPlayerId: sender.playerId,
      fromUsername: sender.username,
      fromDisplayName: sender.displayName,
      fromSkin: sender.selectedSkin,
      toDeviceId: target.deviceId,
      toPlayerId: target.playerId,
      toUsername: target.username,
      toDisplayName: target.displayName,
      toSkin: target.selectedSkin,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };

    friendsStore.requests.unshift(created);
    saveFriendsStore();
    return res.json({
      ok: true,
      message: `Request sent to ${target.username}!`,
      request: created,
    });
  });

  app.post('/api/friends/respond', (req, res) => {
    const { deviceId, deviceSecret, requestId, decision } = req.body || {};
    if (!verifyOrRegisterDevice(deviceId, deviceSecret, false)) {
      return res.status(403).json({ ok: false, message: 'Invalid device credentials.' });
    }
    if (typeof requestId !== 'string' || (decision !== 'accepted' && decision !== 'declined')) {
      return res.status(400).json({ ok: false, message: 'Invalid response payload.' });
    }
    const targetReq = friendsStore.requests.find(r => r.id === requestId);
    if (!targetReq) {
      return res.status(404).json({ ok: false, message: 'Friend request not found.' });
    }
    if (targetReq.toDeviceId !== deviceId) {
      return res.status(403).json({ ok: false, message: 'Only the recipient can respond to this request.' });
    }
    if (targetReq.status !== 'pending') {
      return res.status(400).json({ ok: false, message: 'This request has already been handled.' });
    }
    targetReq.status = decision;
    targetReq.updatedAt = Date.now();
    saveFriendsStore();
    return res.json({
      ok: true,
      message: decision === 'accepted' ? 'Friend request accepted!' : 'Friend request declined.',
      request: targetReq,
    });
  });

  app.delete('/api/friends/request/:requestId', (req, res) => {
    const deviceId = req.query.deviceId;
    const deviceSecret = req.header('x-device-secret');
    if (!verifyOrRegisterDevice(deviceId, deviceSecret, false)) {
      return res.status(403).json({ ok: false, message: 'Invalid device credentials.' });
    }
    const { requestId } = req.params;
    const idx = friendsStore.requests.findIndex(r => r.id === requestId);
    if (idx === -1) {
      return res.status(404).json({ ok: false, message: 'Request not found.' });
    }
    const entry = friendsStore.requests[idx];
    if (entry.fromDeviceId !== deviceId && entry.toDeviceId !== deviceId) {
      return res.status(403).json({ ok: false, message: 'Not authorized to remove this request.' });
    }
    friendsStore.requests.splice(idx, 1);
    saveFriendsStore();
    return res.json({ ok: true, message: 'Removed from requests table.' });
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const PORT = Number(process.env.PORT || 3000);
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
