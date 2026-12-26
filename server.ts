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
      app.get('/.well-known/assetlinks.json', (_req, res) => {
        const assetLinksPath = path.join(distPath, '.well-known', 'assetlinks.json');
        if (fs.existsSync(assetLinksPath)) {
          res.type('application/json').sendFile(assetLinksPath);
        } else {
          res.status(404).end();
        }
      });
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
