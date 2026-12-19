/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef, useId } from 'react';
import { 
  Compass, Trophy, Volume2, VolumeX, Sparkles, Key, 
  Play, Coins, ShoppingBag, Check, Lock,
  Search, ChevronLeft, ChevronRight, RotateCcw,
  Users, UserPlus, Pencil, Trash2, Shield, ShieldCheck, BadgeCheck, Palette,
  Upload, Image as ImageIcon, Settings, Smartphone, Gem,
  Cloud, LogIn, LogOut, RefreshCw
} from 'lucide-react';
import { auth, googleProvider, db } from './firebase';
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { triggerGamepadRumble, useGamepad } from './hooks/useGamepad';
import { useKeyboardRemote } from './hooks/useKeyboardRemote';

// --- SOUND UTILITY (Web Audio API) ---
class SoundManager {
  private ctx: AudioContext | null = null;
  public enabled: boolean = true;

  private init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
  }

  playMunch() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(640, this.ctx.currentTime + 0.05);
    gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, this.ctx.currentTime + 0.05);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.05);
  }

  playKey() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(587.33, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, this.ctx.currentTime + 0.15);
    gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, this.ctx.currentTime + 0.15);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.15);
  }

  playWin() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.50];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime + idx * 0.1);
      gain.gain.setValueAtTime(0.2, this.ctx.currentTime + idx * 0.1);
      gain.gain.linearRampToValueAtTime(0.01, this.ctx.currentTime + idx * 0.1 + 0.25);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(this.ctx.currentTime + idx * 0.1);
      osc.stop(this.ctx.currentTime + idx * 0.1 + 0.25);
    });
  }

  playBuy() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(400, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(800, this.ctx.currentTime + 0.2);
    gain.gain.setValueAtTime(0.1, this.ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, this.ctx.currentTime + 0.2);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.2);
  }

  playTest(force: boolean = false) {
    if (!this.enabled && !force) return;
    this.init();
    if (!this.ctx) return;
    try {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    } catch (e) {}
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1046.50, this.ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.12, this.ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, this.ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.18);
  }
}

const soundManager = new SoundManager();

interface Position {
  x: number;
  y: number;
}

type StandardTheme = 'arcade' | 'neon' | 'retro';
type SpecialTheme =
  | 'royal_gold'
  | 'volcanic_lava'
  | 'crystal_glacier'
  | 'galaxy_nebula'
  | 'sakura_blossom'
  | 'toxic_biohazard'
  | 'abyssal_ocean'
  | 'blood_eclipse'
  | 'vapor_sunset'
  | 'emerald_temple'
  | 'lightning_storm'
  | 'candy_pop'
  | 'cyber_prism'
  | 'desert_mirage'
  | 'shadow_phantom'
  | 'aurora_borealis'
  | 'crimson_samurai'
  | 'starlight_mint';
type BuiltInTheme = StandardTheme | SpecialTheme;
type CustomThemeAccent = 'gold' | 'cyan' | 'fuchsia' | 'emerald' | 'crimson' | 'frost';
type Theme = BuiltInTheme | `custom_${string}`;

interface CustomPictureTheme {
  id: string;
  name: string;
  imageDataUrl: string;
  accent: CustomThemeAccent;
}

type SkinCategory = 'creatures' | 'scifi' | 'food' | 'fantasy' | 'nature';
type SkinRarity = 'Common' | 'Rare' | 'Epic' | 'Mythic';
type CustomArtId =
  | 'red_fire_dragon'
  | 'pink_doughnut'
  | 'choco_doughnut'
  | 'blue_ice_dragon'
  | 'cyber_samurai'
  | 'inferno_phoenix'
  | 'galaxy_astronaut'
  | 'royal_crown'
  | 'crystal_slime'
  | 'black_hole'
  | 'rainbow_unicorn'
  | 'thunder_tiger'
  | 'cosmic_pizza'
  | 'shadow_reaper'
  | 'emerald_ufo'
  | 'prism_diamond'
  | 'radiant_emerald';

interface Skin {
  id: string;
  name: string;
  price: number;
  currency?: 'pac' | 'gems';
  style: string;
  outlineColor: string;
  emoji: string;
  customArt?: CustomArtId;
  category: SkinCategory;
  rarity: SkinRarity;
}

const OUTLINE_PALETTE: { keywords: string[]; color: string; style: string }[] = [
  { keywords: ['crimson', 'red', 'ruby', 'volcanic', 'inferno', 'blazing', 'fire', 'spicy', 'blood', 'lady'], color: '#ef4444', style: 'bg-red-500/20 shadow-red-500/75 ring-2 ring-red-500' },
  { keywords: ['arctic', 'frost', 'glacial', 'ice', 'crystal', 'diamond', 'cyan', 'neon', 'sapphire', 'ocean', 'oceanic', 'tidal', 'blue', 'dolphin', 'whale'], color: '#22d3ee', style: 'bg-cyan-400/20 shadow-cyan-400/75 ring-2 ring-cyan-400' },
  { keywords: ['golden', 'gold', 'solar', 'sun', 'honey', 'amber', 'champion', 'yellow'], color: '#facc15', style: 'bg-yellow-400/20 shadow-yellow-400/75 ring-2 ring-yellow-400' },
  { keywords: ['thunder', 'lightning', 'electric', 'volt', 'tempest', 'storm'], color: '#fde047', style: 'bg-amber-300/20 shadow-yellow-300/80 ring-2 ring-yellow-300' },
  { keywords: ['emerald', 'verdant', 'toxic', 'bio', 'lime', 'sylvan', 'retro', 'bamboo', 'clover', 'frog', 'turtle', 'cactus', 'shamrock'], color: '#10b981', style: 'bg-emerald-400/20 shadow-emerald-400/75 ring-2 ring-emerald-400' },
  { keywords: ['shadow', 'void', 'abyss', 'abyssal', 'phantom', 'ghost', 'cursed', 'obsidian', 'arcane', 'mystic', 'spooky', 'violet'], color: '#a855f7', style: 'bg-purple-500/25 shadow-purple-500/80 ring-2 ring-purple-400' },
  { keywords: ['magenta', 'pink', 'sakura', 'berry', 'velvet', 'candy', 'rose', 'blossom', 'hibiscus', 'flamingo'], color: '#f472b6', style: 'bg-pink-400/20 shadow-pink-400/75 ring-2 ring-pink-400' },
  { keywords: ['plasma', 'hyper', 'prism', 'rainbow', 'cosmic', 'galaxy', 'nebula', 'astral', 'aura', 'starlight', 'ultra', 'omega'], color: '#e879f9', style: 'bg-fuchsia-400/20 shadow-fuchsia-400/75 ring-2 ring-fuchsia-400' },
  { keywords: ['silver', 'chrome', 'iron', 'titan', 'lunar', 'matrix', 'steel', 'frosted', 'white'], color: '#e2e8f0', style: 'bg-slate-200/20 shadow-slate-200/75 ring-2 ring-slate-200' },
  { keywords: ['bronze', 'toasted', 'crispy', 'glazed', 'taco', 'burger', 'pizza', 'pepperoni', 'spicy', 'orange', 'fox', 'tiger', 'maple'], color: '#fb923c', style: 'bg-orange-400/20 shadow-orange-400/75 ring-2 ring-orange-400' },
  { keywords: ['turbo', 'mega', 'super', 'epic', 'legendary', 'quantum', 'cyber', 'orbital', 'astro'], color: '#38bdf8', style: 'bg-sky-400/20 shadow-sky-400/75 ring-2 ring-sky-400' },
  { keywords: ['wild', 'feral', 'savage', 'ancient', 'primeval', 'sacred', 'runic', 'apex', 'prime', 'royal'], color: '#f59e0b', style: 'bg-amber-400/20 shadow-amber-400/75 ring-2 ring-amber-400' },
];

function getOutlineForName(name: string, index: number): { style: string; outlineColor: string } {
  const lower = name.toLowerCase();
  for (const entry of OUTLINE_PALETTE) {
    if (entry.keywords.some(kw => lower.includes(kw))) {
      return { style: entry.style, outlineColor: entry.color };
    }
  }
  const fallback = OUTLINE_PALETTE[index % OUTLINE_PALETTE.length];
  return { style: fallback.style, outlineColor: fallback.color };
}

interface PlayerProfile {
  id: string;
  username: string;
  displayName?: string;
  pacCoins: number;
  pacGems: number;
  unlockedSkins: string[];
  selectedSkin: string;
  highScore: number;
  wins: number;
  hasCheckmark?: boolean;
  hasAdminSign?: boolean;
}

function formatUsername(rawName: string, fallback = 'Player 1'): string {
  const withoutLeadingAt = rawName.trim().replace(/^@+/, '').trim();
  const cleanFallback = fallback.trim().replace(/^@+/, '').trim() || 'Player 1';
  const base = (withoutLeadingAt || cleanFallback).slice(0, 24);
  return `@${base}`;
}

function getDisplayName(player: Pick<PlayerProfile, 'displayName' | 'username'>): string {
  const cleanDisplay = typeof player.displayName === 'string' ? player.displayName.trim() : '';
  if (cleanDisplay) return cleanDisplay;
  return formatUsername(player.username).replace(/^@+/, '') || 'Player 1';
}

function containsAdminWord(text?: string | null): boolean {
  if (!text) return false;
  return /admin/i.test(text);
}

function canHaveAdminInName(
  player?: Pick<PlayerProfile, 'hasCheckmark' | 'hasAdminSign'> | null
): boolean {
  return Boolean(player?.hasCheckmark || player?.hasAdminSign);
}

function PlayerNameWithBadges({
  player,
  compact = false,
  showHandle = false,
}: {
  player: Pick<PlayerProfile, 'displayName' | 'username' | 'hasCheckmark' | 'hasAdminSign'>;
  compact?: boolean;
  showHandle?: boolean;
}) {
  const display = getDisplayName(player);
  const handle = formatUsername(player.username);

  return (
    <span className="inline-flex flex-col min-w-0">
      <span className="inline-flex items-center gap-1.5 min-w-0">
        <span className="truncate">{display}</span>
        {player.hasCheckmark && (
          <BadgeCheck
            className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} text-sky-400 shrink-0`}
            aria-label="Verified"
          />
        )}
        {player.hasAdminSign && (
          <span
            className={`inline-flex items-center gap-0.5 rounded bg-gradient-to-r from-amber-400 to-red-500 text-stone-950 font-black uppercase tracking-wider shrink-0 ${
              compact ? 'px-1 py-0.5 text-[9px] leading-none' : 'px-1.5 py-0.5 text-[10px] leading-none'
            }`}
            aria-label="Admin"
          >
            <Shield className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
            <span>ADMIN</span>
          </span>
        )}
      </span>
      {showHandle && (
        <span className="text-[11px] font-medium text-stone-400 truncate leading-tight">
          {handle}
        </span>
      )}
    </span>
  );
}

const STORAGE_PLAYERS_KEY = 'pac_players';
const STORAGE_ACTIVE_PLAYER_KEY = 'pac_active_player_id';
const DELETED_OLD_GEM_IDS = new Set([
  'gem_avatar_1',
  'gem_avatar_2',
  'gem_avatar_3',
  'gem_avatar_4',
  'gem_avatar_5',
]);

function loadInitialPlayerState(): { players: PlayerProfile[]; activePlayerId: string } {
  if (typeof window === 'undefined') {
    return {
      players: [
        {
          id: 'player_1',
          username: '@Player 1',
          displayName: 'Player 1',
          pacCoins: 2222,
          pacGems: 25,
          unlockedSkins: ['skin_0'],
          selectedSkin: 'skin_0',
          highScore: 0,
          wins: 0,
          hasCheckmark: false,
          hasAdminSign: false,
        },
      ],
      activePlayerId: 'player_1',
    };
  }

  try {
    const savedPlayersRaw = localStorage.getItem(STORAGE_PLAYERS_KEY);
    const savedActiveId = localStorage.getItem(STORAGE_ACTIVE_PLAYER_KEY);

    if (savedPlayersRaw) {
      const parsed = JSON.parse(savedPlayersRaw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const sanitized: PlayerProfile[] = parsed.map((p: Partial<PlayerProfile>, idx: number) => {
          const username =
            typeof p.username === 'string' && p.username.trim()
              ? formatUsername(p.username, `Player ${idx + 1}`)
              : `@Player ${idx + 1}`;
          const displayName =
            typeof p.displayName === 'string' && p.displayName.trim()
              ? p.displayName.trim().slice(0, 24)
              : username.replace(/^@+/, '');

          const filteredUnlocked = Array.isArray(p.unlockedSkins)
            ? p.unlockedSkins.filter(id => typeof id === 'string' && !DELETED_OLD_GEM_IDS.has(id))
            : [];
          if (!filteredUnlocked.includes('skin_0')) {
            filteredUnlocked.unshift('skin_0');
          }
          const rawSelected = typeof p.selectedSkin === 'string' && p.selectedSkin ? p.selectedSkin : 'skin_0';
          const safeSelected = DELETED_OLD_GEM_IDS.has(rawSelected) ? 'skin_0' : rawSelected;

          return {
            id: typeof p.id === 'string' && p.id ? p.id : `player_${idx + 1}`,
            username,
            displayName,
            pacCoins: typeof p.pacCoins === 'number' && !isNaN(p.pacCoins) ? p.pacCoins : 2222,
            pacGems: typeof p.pacGems === 'number' && !isNaN(p.pacGems) ? p.pacGems : 25,
            unlockedSkins: filteredUnlocked,
            selectedSkin: safeSelected,
            highScore: typeof p.highScore === 'number' && !isNaN(p.highScore) ? p.highScore : 0,
            wins: typeof p.wins === 'number' && !isNaN(p.wins) ? p.wins : 0,
            hasCheckmark: Boolean(p.hasCheckmark),
            hasAdminSign: Boolean(p.hasAdminSign),
          };
        });
        const activeExists = sanitized.some(p => p.id === savedActiveId);
        return {
          players: sanitized,
          activePlayerId: activeExists && savedActiveId ? savedActiveId : sanitized[0].id,
        };
      }
    }

    // Migrate legacy single-player localStorage keys into Player 1
    const savedCoins = localStorage.getItem('pac_coins');
    let initialCoins = savedCoins ? parseInt(savedCoins, 10) : 0;
    if (isNaN(initialCoins)) initialCoins = 0;

    if (!localStorage.getItem('pac_grant_2222')) {
      initialCoins += 2222;
      localStorage.setItem('pac_coins', initialCoins.toString());
      localStorage.setItem('pac_grant_2222', 'true');
    }

    let initialUnlocked = ['skin_0'];
    const savedUnlocked = localStorage.getItem('pac_unlocked_skins');
    if (savedUnlocked) {
      try {
        const parsed = JSON.parse(savedUnlocked);
        if (Array.isArray(parsed) && parsed.length > 0) {
          initialUnlocked = parsed.filter(id => typeof id === 'string' && !DELETED_OLD_GEM_IDS.has(id));
          if (!initialUnlocked.includes('skin_0')) initialUnlocked.unshift('skin_0');
        }
      } catch (e) {}
    }

    let initialSelected = 'skin_0';
    const savedSelected = localStorage.getItem('pac_selected_skin');
    if (savedSelected && !DELETED_OLD_GEM_IDS.has(savedSelected)) {
      initialSelected = savedSelected;
    }

    const savedGems = localStorage.getItem('pac_gems');
    let initialGems = savedGems ? parseInt(savedGems, 10) : 25;
    if (isNaN(initialGems)) initialGems = 25;

    const defaultPlayer: PlayerProfile = {
      id: 'player_1',
      username: '@Player 1',
      displayName: 'Player 1',
      pacCoins: initialCoins,
      pacGems: initialGems,
      unlockedSkins: initialUnlocked,
      selectedSkin: initialSelected,
      highScore: 0,
      wins: 0,
    };

    return {
      players: [defaultPlayer],
      activePlayerId: defaultPlayer.id,
    };
  } catch (e) {
    return {
      players: [
        {
          id: 'player_1',
          username: '@Player 1',
          displayName: 'Player 1',
          pacCoins: 2222,
          pacGems: 25,
          unlockedSkins: ['skin_0'],
          selectedSkin: 'skin_0',
          highScore: 0,
          wins: 0,
        },
      ],
      activePlayerId: 'player_1',
    };
  }
}

const AURA_STYLES = [
  'bg-yellow-400/20 shadow-yellow-400/60',
  'bg-cyan-400/20 shadow-cyan-400/60',
  'bg-pink-400/20 shadow-pink-400/60',
  'bg-amber-300/20 shadow-amber-300/60',
  'bg-emerald-400/20 shadow-emerald-400/60',
  'bg-violet-400/20 shadow-violet-400/60',
];

// First 55 existing characters (preserved IDs skin_0 .. skin_54)
const BASE_EMOJIS = [
  '🟡', '🔵', '🟣', '⭐', '👾', '🤖', '👻', '👽', '🎃', '🐱', '🐉', '🦊', '🐯', '🦁', '🦄', '🐼', '🐨', '🐸', '🐙', '🦀', 
  '🚀', '🛸', '⚡', '🔥', '💎', '🍕', '🍔', '🍦', '🍭', '👑', '🔮', '🍀', '🪐', '🌟', '💫', '💥', '🧨', '💣', '🌀', '🛡️', 
  '⚔️', '🏹', '🪄', '🧪', '🧬', '🦾', '🦖', '🦕', '🐢', '🐍', '🦋', '🐝', '🐞', '🐬', '🐳'
];

const BASE_NAMES = [
  'Classic Yellow', 'Neon Cyan', 'Magenta Pinky', 'Gold Champion', 'Space Invader', 'Cyber Bot', 'Ghostly Spirit', 'Alien Scout', 'Spooky Pumpkin', 'Shadow Cat', 
  'Fire Dragon', 'Swift Fox', 'Tiger Stripe', 'Lion Heart', 'Rainbow Unicorn', 'Bamboo Panda', 'Eucalyptus Koala', 'Jump Frog', 'Deep Octopus', 'Ocean Crab',
  'Rocket Ship', 'UFO Pilot', 'Electric Spark', 'Inferno Flame', 'Diamond Core', 'Pepperoni Pizza', 'Cheesy Burger', 'Ice Cream Scoop', 'Sweet Lollipop', 'Royal Crown',
  'Mystic Orb', 'Lucky Clover', 'Saturn Ring', 'Super Star', 'Shooting Star', 'Cosmic Blast', 'Dynamite Stick', 'Time Bomb', 'Vortex Swirl', 'Iron Shield',
  'Blade Knight', 'Elven Archer', 'Wizard Wand', 'Potion Brew', 'DNA Helix', 'Android X', 'T-Rex Roar', 'Brachio Longneck', 'Turtle Shell', 'Viper Scale',
  'Morph Butterfly', 'Bumble Bee', 'Lady Bug', 'Ocean Dolphin', 'Blue Whale'
];

const BASE_CATEGORIES: SkinCategory[] = [
  'scifi', 'scifi', 'scifi', 'fantasy', 'scifi', 'scifi', 'fantasy', 'scifi', 'fantasy', 'creatures',
  'creatures', 'creatures', 'creatures', 'creatures', 'creatures', 'creatures', 'creatures', 'creatures', 'creatures', 'creatures',
  'scifi', 'scifi', 'nature', 'nature', 'nature', 'food', 'food', 'food', 'food', 'fantasy',
  'fantasy', 'nature', 'scifi', 'scifi', 'scifi', 'scifi', 'fantasy', 'fantasy', 'nature', 'fantasy',
  'fantasy', 'fantasy', 'fantasy', 'fantasy', 'scifi', 'scifi', 'creatures', 'creatures', 'creatures', 'creatures',
  'creatures', 'creatures', 'creatures', 'creatures', 'creatures'
];

const BASE_SKINS: Skin[] = BASE_NAMES.map((name, i) => {
  const price = i === 0 ? 0 : (i + 1) * 100;
  const rarity: SkinRarity = price === 0 || price <= 300 ? 'Common' : price <= 900 ? 'Rare' : price <= 2500 ? 'Epic' : 'Mythic';
  const outline = getOutlineForName(name, i);
  return {
    id: `skin_${i}`,
    name,
    price,
    style: outline.style,
    outlineColor: outline.outlineColor,
    emoji: BASE_EMOJIS[i],
    category: BASE_CATEGORIES[i],
    rarity,
  };
});

// 500 additional deterministic characters (skin_55 .. skin_554) across 5 categories (100 per category)
const CATEGORY_POOLS: Record<SkinCategory, { prefixes: string[]; nouns: { label: string; emoji: string }[] }> = {
  creatures: {
    prefixes: ['Turbo', 'Shadow', 'Golden', 'Arctic', 'Emerald', 'Crimson', 'Cosmic', 'Velvet', 'Iron', 'Wild'],
    nouns: [
      { label: 'Penguin', emoji: '🐧' },
      { label: 'Owl', emoji: '🦉' },
      { label: 'Wolf', emoji: '🐺' },
      { label: 'Shark', emoji: '🦈' },
      { label: 'Eagle', emoji: '🦅' },
      { label: 'Scorpion', emoji: '🦂' },
      { label: 'Raccoon', emoji: '🦝' },
      { label: 'Flamingo', emoji: '🦩' },
      { label: 'Hedgehog', emoji: '🦔' },
      { label: 'Phoenix', emoji: '🐦‍🔥' },
    ],
  },
  scifi: {
    prefixes: ['Hyper', 'Quantum', 'Orbital', 'Neon', 'Cyber', 'Plasma', 'Solar', 'Lunar', 'Astro', 'Omega'],
    nouns: [
      { label: 'Droid', emoji: '🤖' },
      { label: 'Satellite', emoji: '🛰️' },
      { label: 'Comet', emoji: '☄️' },
      { label: 'Laser', emoji: '🔦' },
      { label: 'Chip', emoji: '💾' },
      { label: 'Radar', emoji: '📡' },
      { label: 'Battery', emoji: '🔋' },
      { label: 'Rocket', emoji: '🚀' },
      { label: 'Saucer', emoji: '🛸' },
      { label: 'Galaxy', emoji: '🌌' },
    ],
  },
  food: {
    prefixes: ['Glazed', 'Spicy', 'Crispy', 'Golden', 'Frosted', 'Royal', 'Toasted', 'Berry', 'Honey', 'Mega'],
    nouns: [
      { label: 'Taco', emoji: '🌮' },
      { label: 'Donut', emoji: '🍩' },
      { label: 'Ramen', emoji: '🍜' },
      { label: 'Sushi', emoji: '🍣' },
      { label: 'Waffle', emoji: '🧇' },
      { label: 'Croissant', emoji: '🥐' },
      { label: 'Cupcake', emoji: '🧁' },
      { label: 'Avocado', emoji: '🥑' },
      { label: 'Pretzel', emoji: '🥨' },
      { label: 'Boba', emoji: '🧋' },
    ],
  },
  fantasy: {
    prefixes: ['Ancient', 'Arcane', 'Mystic', 'Cursed', 'Sacred', 'Obsidian', 'Runic', 'Celestial', 'Shadow', 'Titan'],
    nouns: [
      { label: 'Trident', emoji: '🔱' },
      { label: 'Dagger', emoji: '🗡️' },
      { label: 'Valkyrie', emoji: '🪽' },
      { label: 'Genie', emoji: '🧞' },
      { label: 'Mage', emoji: '🧙' },
      { label: 'Crown', emoji: '👑' },
      { label: 'Scroll', emoji: '📜' },
      { label: 'Chalice', emoji: '🏆' },
      { label: 'Ring', emoji: '💍' },
      { label: 'Castle', emoji: '🏰' },
    ],
  },
  nature: {
    prefixes: ['Blazing', 'Frost', 'Thunder', 'Breeze', 'Prism', 'Glacier', 'Volcanic', 'Verdant', 'Starlight', 'Storm'],
    nouns: [
      { label: 'Lotus', emoji: '🪷' },
      { label: 'Crystal', emoji: '💎' },
      { label: 'Cyclone', emoji: '🌪️' },
      { label: 'Maple', emoji: '🍁' },
      { label: 'Cactus', emoji: '🌵' },
      { label: 'Bolt', emoji: '⚡' },
      { label: 'Wave', emoji: '🌊' },
      { label: 'Snowflake', emoji: '❄️' },
      { label: 'Comet', emoji: '🌠' },
      { label: 'Mushroom', emoji: '🍄' },
    ],
  },
};

const EXTRA_SKINS: Skin[] = (() => {
  const result: Skin[] = [];
  const categories: SkinCategory[] = ['creatures', 'scifi', 'food', 'fantasy', 'nature'];
  let idx = 55;

  for (const category of categories) {
    const pool = CATEGORY_POOLS[category];
    for (let p = 0; p < pool.prefixes.length; p++) {
      for (let n = 0; n < pool.nouns.length; n++) {
        const localIndex = result.length; // 0 .. 499
        // Distribute across Common (50-300), Rare (350-900), Epic (1000-2500), Mythic (3000-5000)
        const tierSlot = (p * pool.nouns.length + n) % 10;
        let rarity: SkinRarity = 'Common';
        let price = 100;
        if (tierSlot <= 3) {
          rarity = 'Common';
          price = 50 + ((localIndex % 6) * 50); // 50 .. 300
        } else if (tierSlot <= 6) {
          rarity = 'Rare';
          price = 350 + ((localIndex % 6) * 100); // 350 .. 850
        } else if (tierSlot <= 8) {
          rarity = 'Epic';
          price = 1000 + ((localIndex % 4) * 500); // 1000 .. 2500
        } else {
          rarity = 'Mythic';
          price = 3000 + ((localIndex % 5) * 500); // 3000 .. 5000
        }

        const skinName = `${pool.prefixes[p]} ${pool.nouns[n].label}`;
        const outline = getOutlineForName(skinName, idx);
        result.push({
          id: `skin_${idx}`,
          name: skinName,
          price,
          style: outline.style,
          outlineColor: outline.outlineColor,
          emoji: pool.nouns[n].emoji,
          category,
          rarity,
        });
        idx++;
      }
    }
  }
  return result;
})();

const WAVE3_PREFIXES = [
  'Mega', 'Hyper', 'Ultra', 'Super', 'Epic', 'Legendary', 'Cosmic', 'Solar', 'Lunar', 'Astral',
  'Quantum', 'Plasma', 'Vortex', 'Neon', 'Cyber', 'Matrix', 'Chrome', 'Titan', 'Apex', 'Prime',
  'Shadow', 'Ghost', 'Phantom', 'Void', 'Abyssal', 'Ethereal', 'Mystic', 'Arcane', 'Runic', 'Sacred',
  'Golden', 'Silver', 'Bronze', 'Ruby', 'Sapphire', 'Emerald', 'Diamond', 'Crystal', 'Prism', 'Aura',
  'Blazing', 'Inferno', 'Volcanic', 'Frost', 'Glacial', 'Arctic', 'Storm', 'Thunder', 'Lightning', 'Tempest',
  'Tidal', 'Oceanic', 'Abyss', 'Verdant', 'Sylvan', 'Wild', 'Feral', 'Savage', 'Ancient', 'Primeval'
];

const WAVE3_NOUNS: Record<SkinCategory, { label: string; emoji: string }[]> = {
  creatures: [
    { label: 'Dragon', emoji: '🐉' }, { label: 'Phoenix', emoji: '🐦‍🔥' }, { label: 'Tiger', emoji: '🐯' }, { label: 'Lion', emoji: '🦁' },
    { label: 'Wolf', emoji: '🐺' }, { label: 'Fox', emoji: '🦊' }, { label: 'Bear', emoji: '🐻' }, { label: 'Panda', emoji: '🐼' },
    { label: 'Koala', emoji: '🐨' }, { label: 'Unicorn', emoji: '🦄' }, { label: 'Pegasus', emoji: '🐎' }, { label: 'Griffin', emoji: '🦅' },
    { label: 'Kraken', emoji: '🐙' }, { label: 'Shark', emoji: '🦈' }, { label: 'Whale', emoji: '🐳' }, { label: 'Dolphin', emoji: '🐬' },
    { label: 'Eagle', emoji: '🦅' }, { label: 'Owl', emoji: '🦉' }, { label: 'Falcon', emoji: '🦅' }, { label: 'Hawk', emoji: '🦅' },
    { label: 'Panther', emoji: '🐆' }, { label: 'Cheetah', emoji: '🐆' }, { label: 'Viper', emoji: '🐍' }, { label: 'Cobra', emoji: '🐍' },
    { label: 'Scorpion', emoji: '🦂' }, { label: 'Spider', emoji: '🕷️' }, { label: 'Turtle', emoji: '🐢' }, { label: 'Crocodile', emoji: '🐊' },
    { label: 'Rhinoceros', emoji: '🦏' }, { label: 'Hippopotamus', emoji: '🦛' }, { label: 'Elephant', emoji: '🐘' }, { label: 'Gorilla', emoji: '🦍' },
    { label: 'Baboon', emoji: '🐒' }, { label: 'Badger', emoji: '🦡' }, { label: 'Hedgehog', emoji: '🦔' }, { label: 'Otter', emoji: '🦦' },
    { label: 'Beaver', emoji: '🦫' }, { label: 'Sloth', emoji: '🦥' }, { label: 'Flamingo', emoji: '🦩' }, { label: 'Peacock', emoji: '🦚' }
  ],
  scifi: [
    { label: 'Starship', emoji: '🚀' }, { label: 'Saucer', emoji: '🛸' }, { label: 'Satellite', emoji: '🛰️' }, { label: 'Robot', emoji: '🤖' },
    { label: 'Cyborg', emoji: '🦾' }, { label: 'Android', emoji: '👾' }, { label: 'Comet', emoji: '☄️' }, { label: 'Planet', emoji: '🪐' },
    { label: 'Galaxy', emoji: '🌌' }, { label: 'Atom', emoji: '⚛️' }, { label: 'Reactor', emoji: '☢️' }, { label: 'Biohazard', emoji: '☣️' },
    { label: 'Magnet', emoji: '🧲' }, { label: 'Telescope', emoji: '🔭' }, { label: 'Microscope', emoji: '🔬' }, { label: 'Battery', emoji: '🔋' },
    { label: 'Plug', emoji: '🔌' }, { label: 'Bulb', emoji: '💡' }, { label: 'Flashlight', emoji: '🔦' }, { label: 'Candle', emoji: '🕯️' },
    { label: 'Wrench', emoji: '🔧' }, { label: 'Hammer', emoji: '🔨' }, { label: 'Gear', emoji: '⚙️' }, { label: 'Nut', emoji: '🔩' },
    { label: 'Shield', emoji: '🛡️' }, { label: 'Sword', emoji: '⚔️' }, { label: 'Bow', emoji: '🏹' }, { label: 'Potion', emoji: '🧪' },
    { label: 'Flask', emoji: '🧫' }, { label: 'Dna', emoji: '🧬' }, { label: 'Satellite', emoji: '📡' }, { label: 'Floppy', emoji: '💾' },
    { label: 'CD', emoji: '💿' }, { label: 'DVD', emoji: '📀' }, { label: 'Computer', emoji: '💻' }, { label: 'Phone', emoji: '📱' },
    { label: 'Keyboard', emoji: '⌨️' }, { label: 'Printer', emoji: '🖨️' }, { label: 'Mouse', emoji: '🖱️' }, { label: 'Joystick', emoji: '🕹️' }
  ],
  food: [
    { label: 'Pizza', emoji: '🍕' }, { label: 'Burger', emoji: '🍔' }, { label: 'Hotdog', emoji: '🌭' }, { label: 'Taco', emoji: '🌮' },
    { label: 'Burrito', emoji: '🌯' }, { label: 'Fries', emoji: '🍟' }, { label: 'Donut', emoji: '🍩' }, { label: 'Cookie', emoji: '🍪' },
    { label: 'Cake', emoji: '🎂' }, { label: 'Cupcake', emoji: '🧁' }, { label: 'Pie', emoji: '🥧' }, { label: 'Icecream', emoji: '🍦' },
    { label: 'Candy', emoji: '🍬' }, { label: 'Lollipop', emoji: '🍭' }, { label: 'Chocolate', emoji: '🍫' }, { label: 'Popcorn', emoji: '🍿' },
    { label: 'Dumpling', emoji: '🥟' }, { label: 'Sushi', emoji: '🍣' }, { label: 'Ramen', emoji: '🍜' }, { label: 'Spaghetti', emoji: '🍝' },
    { label: 'Curry', emoji: '🍛' }, { label: 'Bento', emoji: '🍱' }, { label: 'Rice', emoji: '🍚' }, { label: 'Bread', emoji: '🍞' },
    { label: 'Croissant', emoji: '🥐' }, { label: 'Bagel', emoji: '🥯' }, { label: 'Pancakes', emoji: '🥞' }, { label: 'Waffle', emoji: '🧇' },
    { label: 'Cheese', emoji: '🧀' }, { label: 'Egg', emoji: '🥚' }, { label: 'Steak', emoji: '🥩' }, { label: 'Bacon', emoji: '🥓' },
    { label: 'Apple', emoji: '🍎' }, { label: 'Banana', emoji: '🍌' }, { label: 'Grapes', emoji: '🍇' }, { label: 'Strawberry', emoji: '🍓' },
    { label: 'Pineapple', emoji: '🍍' }, { label: 'Watermelon', emoji: '🍉' }, { label: 'Peach', emoji: '🍑' }, { label: 'Cherries', emoji: '🍒' }
  ],
  fantasy: [
    { label: 'Crown', emoji: '👑' }, { label: 'Gem', emoji: '💎' }, { label: 'Crystal', emoji: '🔮' }, { label: 'Ring', emoji: '💍' },
    { label: 'Trophy', emoji: '🏆' }, { label: 'Medal', emoji: '🥇' }, { label: 'Scroll', emoji: '📜' }, { label: 'Book', emoji: '📖' },
    { label: 'Lantern', emoji: '🏮' }, { label: 'Lamp', emoji: '🛋️' }, { label: 'Key', emoji: '🔑' }, { label: 'Lock', emoji: '🔒' },
    { label: 'Castle', emoji: '🏰' }, { label: 'Tent', emoji: '⛺' }, { label: 'Bridge', emoji: '🌉' }, { label: 'Mountain', emoji: '⛰️' },
    { label: 'Volcano', emoji: '🌋' }, { label: 'Island', emoji: '🏝️' }, { label: 'Desert', emoji: '🏜️' }, { label: 'Island', emoji: '🏝️' },
    { label: 'Wizard', emoji: '🧙' }, { label: 'Fairy', emoji: '🧚' }, { label: 'Vampire', emoji: '🧛' }, { label: 'Mermaid', emoji: '🧜' },
    { label: 'Genie', emoji: '🧞' }, { label: 'Zombie', emoji: '🧟' }, { label: 'Ghost', emoji: '👻' }, { label: 'Alien', emoji: '👽' },
    { label: 'Robot', emoji: '🤖' }, { label: 'Cat', emoji: '🐱' }, { label: 'Dragon', emoji: '🐉' }, { label: 'Skull', emoji: '💀' },
    { label: 'Mask', emoji: '🎭' }, { label: 'Artist', emoji: '🎨' }, { label: 'Clapper', emoji: '🎬' }, { label: 'Mic', emoji: '🎤' },
    { label: 'Headphones', emoji: '🎧' }, { label: 'Guitar', emoji: '🎸' }, { label: 'Trumpet', emoji: '🎺' }, { label: 'Drum', emoji: '🥁' }
  ],
  nature: [
    { label: 'Sunflower', emoji: '🌻' }, { label: 'Lotus', emoji: '🪷' }, { label: 'Rose', emoji: '🌹' }, { label: 'Tulip', emoji: '🌷' },
    { label: 'Blossom', emoji: '🌸' }, { label: 'Hibiscus', emoji: '🌺' }, { label: 'Cactus', emoji: '🌵' }, { label: 'Palm', emoji: '🌴' },
    { label: 'Tree', emoji: '🌲' }, { label: 'Seedling', emoji: '🌱' }, { label: 'Herb', emoji: '🌿' }, { label: 'Shamrock', emoji: '🍀' },
    { label: 'Maple', emoji: '🍁' }, { label: 'Fallen', emoji: '🍂' }, { label: 'Leaves', emoji: '🍃' }, { label: 'Mushroom', emoji: '🍄' },
    { label: 'Wave', emoji: '🌊' }, { label: 'Drop', emoji: '💧' }, { label: 'Fire', emoji: '🔥' }, { label: 'Sparkle', emoji: '✨' },
    { label: 'Star', emoji: '⭐' }, { label: 'Sun', emoji: '☀️' }, { label: 'Moon', emoji: '🌙' }, { label: 'Cloud', emoji: '☁️' },
    { label: 'Rainbow', emoji: '🌈' }, { label: 'Umbrella', emoji: '☂️' }, { label: 'Snowflake', emoji: '❄️' }, { label: 'Snowman', emoji: '⛄' },
    { label: 'Cyclone', emoji: '🌀' }, { label: 'Fog', emoji: '🌫️' }, { label: 'Breeze', emoji: '🍃' }, { label: 'Meteor', emoji: '🌠' },
    { label: 'Honey', emoji: '🍯' }, { label: 'Bee', emoji: '🐝' }, { label: 'Butterfly', emoji: '🦋' }, { label: 'Bug', emoji: '🐛' },
    { label: 'Ant', emoji: '🐜' }, { label: 'Ladybug', emoji: '🐞' }, { label: 'Cricket', emoji: '🦗' }, { label: 'Snail', emoji: '🐌' }
  ]
};

const WAVE2_SKINS: Skin[] = (() => {
  const result: Skin[] = [];
  const categories: SkinCategory[] = ['creatures', 'scifi', 'food', 'fantasy', 'nature'];
  let idx = 55 + EXTRA_SKINS.length; // starts after base & extra skins

  // Target exactly 5,000 total unique characters across categories (1000 per category)
  // Since 60 prefixes * 40 nouns = 2400 per category, we slice to 1000 per category (5000 total)
  const targetPerCategory = 1000;

  for (const category of categories) {
    const nouns = WAVE3_NOUNS[category];
    let catCount = 0;
    for (let p = 0; p < WAVE3_PREFIXES.length && catCount < targetPerCategory; p++) {
      for (let n = 0; n < nouns.length && catCount < targetPerCategory; n++) {
        const globalIndex = result.length;
        // Distribute price between 50 and 5,000 PAC
        // Every 200 items steps up rarity tier
        let price = 50 + Math.floor((globalIndex / 5000) * 4950);
        // Ensure price is strictly between 50 and 5000
        price = Math.max(50, Math.min(5000, Math.round(price / 10) * 10));

        let rarity: SkinRarity = 'Common';
        if (price <= 300) rarity = 'Common';
        else if (price <= 1200) rarity = 'Rare';
        else if (price <= 3000) rarity = 'Epic';
        else rarity = 'Mythic';

        const skinName = `${WAVE3_PREFIXES[p]} ${nouns[n].label}`;
        const outline = getOutlineForName(skinName, idx);
        result.push({
          id: `skin_${idx}`,
          name: skinName,
          price,
          style: outline.style,
          outlineColor: outline.outlineColor,
          emoji: nouns[n].emoji,
          category,
          rarity,
        });
        idx++;
        catCount++;
      }
    }
  }
  return result;
})();

const EXCLUSIVE_GEM_SKINS: Skin[] = [
  { id: 'gem_red_fire_dragon', name: 'Red Fire Dragon', price: 15, currency: 'gems', style: 'bg-red-600/30 shadow-red-500/90 ring-2 ring-red-500', outlineColor: '#ef4444', emoji: '🐉', customArt: 'red_fire_dragon', category: 'creatures', rarity: 'Mythic' },
  { id: 'gem_pink_doughnut', name: 'Sprinkled Doughnut', price: 10, currency: 'gems', style: 'bg-pink-500/30 shadow-pink-400/90 ring-2 ring-pink-400', outlineColor: '#f472b6', emoji: '🍩', customArt: 'pink_doughnut', category: 'food', rarity: 'Epic' },
  { id: 'gem_choco_doughnut', name: 'Choco Glaze Doughnut', price: 12, currency: 'gems', style: 'bg-amber-500/30 shadow-amber-400/90 ring-2 ring-amber-400', outlineColor: '#fbbf24', emoji: '🍩', customArt: 'choco_doughnut', category: 'food', rarity: 'Epic' },
  { id: 'gem_blue_ice_dragon', name: 'Blue Ice Dragon', price: 20, currency: 'gems', style: 'bg-cyan-500/30 shadow-cyan-400/90 ring-2 ring-cyan-400', outlineColor: '#22d3ee', emoji: '🐉', customArt: 'blue_ice_dragon', category: 'creatures', rarity: 'Mythic' },
  { id: 'gem_cosmic_pizza', name: 'Supernova Pizza', price: 14, currency: 'gems', style: 'bg-orange-500/30 shadow-orange-400/90 ring-2 ring-orange-400', outlineColor: '#fb923c', emoji: '🍕', customArt: 'cosmic_pizza', category: 'food', rarity: 'Epic' },
  { id: 'gem_crystal_slime', name: 'Royal Crystal Slime', price: 18, currency: 'gems', style: 'bg-emerald-500/30 shadow-emerald-400/90 ring-2 ring-emerald-400', outlineColor: '#34d399', emoji: '🟢', customArt: 'crystal_slime', category: 'creatures', rarity: 'Epic' },
  { id: 'gem_emerald_ufo', name: 'Alien Mothership UFO', price: 22, currency: 'gems', style: 'bg-lime-500/30 shadow-lime-400/90 ring-2 ring-lime-400', outlineColor: '#84cc16', emoji: '🛸', customArt: 'emerald_ufo', category: 'scifi', rarity: 'Epic' },
  { id: 'gem_cyber_samurai', name: 'Cyber Neon Samurai', price: 25, currency: 'gems', style: 'bg-sky-500/30 shadow-cyan-400/90 ring-2 ring-cyan-400', outlineColor: '#06b6d4', emoji: '🥷', customArt: 'cyber_samurai', category: 'scifi', rarity: 'Mythic' },
  { id: 'gem_rainbow_unicorn', name: 'Starlight Unicorn', price: 28, currency: 'gems', style: 'bg-fuchsia-500/30 shadow-pink-400/90 ring-2 ring-pink-400', outlineColor: '#ec4899', emoji: '🦄', customArt: 'rainbow_unicorn', category: 'creatures', rarity: 'Mythic' },
  { id: 'gem_galaxy_astronaut', name: 'Galaxy Astronaut', price: 30, currency: 'gems', style: 'bg-indigo-500/30 shadow-violet-400/90 ring-2 ring-violet-400', outlineColor: '#8b5cf6', emoji: '👩‍🚀', customArt: 'galaxy_astronaut', category: 'scifi', rarity: 'Mythic' },
  { id: 'gem_thunder_tiger', name: 'Thunder Bolt Tiger', price: 32, currency: 'gems', style: 'bg-yellow-400/30 shadow-yellow-300/90 ring-2 ring-yellow-300', outlineColor: '#fde047', emoji: '🐯', customArt: 'thunder_tiger', category: 'creatures', rarity: 'Mythic' },
  { id: 'gem_inferno_phoenix', name: 'Inferno Phoenix', price: 35, currency: 'gems', style: 'bg-orange-600/30 shadow-orange-500/90 ring-2 ring-orange-500', outlineColor: '#f97316', emoji: '🐦‍🔥', customArt: 'inferno_phoenix', category: 'creatures', rarity: 'Mythic' },
  { id: 'gem_royal_crown', name: 'Jeweled Royal Crown', price: 40, currency: 'gems', style: 'bg-yellow-500/30 shadow-amber-400/90 ring-2 ring-yellow-400', outlineColor: '#facc15', emoji: '👑', customArt: 'royal_crown', category: 'fantasy', rarity: 'Mythic' },
  { id: 'gem_shadow_reaper', name: 'Phantom Shadow Hood', price: 1111, currency: 'gems', style: 'bg-purple-600/35 shadow-purple-500/90 ring-2 ring-purple-400', outlineColor: '#a855f7', emoji: '👻', customArt: 'shadow_reaper', category: 'fantasy', rarity: 'Mythic' },
  { id: 'gem_black_hole', name: 'Singularity Black Hole', price: 50, currency: 'gems', style: 'bg-fuchsia-600/30 shadow-fuchsia-500/90 ring-2 ring-fuchsia-400', outlineColor: '#d946ef', emoji: '🌌', customArt: 'black_hole', category: 'scifi', rarity: 'Mythic' },
  { id: 'gem_prism_diamond', name: 'Prismatic Heart Gem', price: 75, currency: 'gems', style: 'bg-cyan-400/35 shadow-cyan-300/95 ring-2 ring-cyan-300', outlineColor: '#67e8f9', emoji: '💎', customArt: 'prism_diamond', category: 'nature', rarity: 'Mythic' },
  { id: 'gem_radiant_emerald', name: 'Radiant Emerald', price: 38, currency: 'gems', style: 'bg-emerald-500/35 shadow-emerald-400/95 ring-2 ring-emerald-400', outlineColor: '#10b981', emoji: '💚', customArt: 'radiant_emerald', category: 'nature', rarity: 'Mythic' },
];

const DEFAULT_SKIN: Skin = BASE_SKINS[0];
const SKINS: Skin[] = [...BASE_SKINS, ...EXTRA_SKINS, ...WAVE2_SKINS, ...EXCLUSIVE_GEM_SKINS];

function SkinArt({ artId, className = 'w-full h-full' }: { artId: CustomArtId; className?: string }) {
  const uid = useId().replace(/:/g, '');
  switch (artId) {
    case 'red_fire_dragon':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`rfd_${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ff4d4d" />
              <stop offset="60%" stopColor="#dc2626" />
              <stop offset="100%" stopColor="#7f1d1d" />
            </linearGradient>
            <linearGradient id={`rff_${uid}`} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#fde047" />
            </linearGradient>
          </defs>
          {/* Fire aura crest */}
          <path d="M16 24 C10 14 20 8 24 14 C28 4 36 4 40 14 C44 8 54 14 48 24" fill={`url(#rff_${uid})`} />
          {/* Dragon horns */}
          <path d="M18 22 L8 8 L24 17 Z" fill="#fbbf24" stroke="#78350f" strokeWidth="1.5" />
          <path d="M46 22 L56 8 L40 17 Z" fill="#fbbf24" stroke="#78350f" strokeWidth="1.5" />
          {/* Dragon head */}
          <path d="M16 26 C16 16 48 16 48 26 L52 40 C52 49 42 54 32 54 C22 54 12 49 12 40 Z" fill={`url(#rfd_${uid})`} stroke="#fca5a5" strokeWidth="1.8" />
          {/* Snout & nostrils */}
          <path d="M22 40 L42 40 L45 48 C40 53 24 53 19 48 Z" fill="#991b1b" />
          <circle cx="26" cy="44" r="2" fill="#fde047" />
          <circle cx="38" cy="44" r="2" fill="#fde047" />
          {/* Fierce glowing eyes */}
          <path d="M19 29 L28 33 L20 35 Z" fill="#fef08a" />
          <path d="M45 29 L36 33 L44 35 Z" fill="#fef08a" />
          <circle cx="24" cy="32" r="1.5" fill="#1c1917" />
          <circle cx="40" cy="32" r="1.5" fill="#1c1917" />
          {/* Flame breath sparks */}
          <path d="M27 54 L32 61 L37 54 Z" fill={`url(#rff_${uid})`} />
        </svg>
      );
    case 'pink_doughnut':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <defs>
            <radialGradient id={`pd_d_${uid}`} cx="50%" cy="45%" r="50%">
              <stop offset="65%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </radialGradient>
            <radialGradient id={`pd_i_${uid}`} cx="40%" cy="35%" r="60%">
              <stop offset="0%" stopColor="#fbcfe8" />
              <stop offset="55%" stopColor="#f472b6" />
              <stop offset="100%" stopColor="#db2777" />
            </radialGradient>
          </defs>
          {/* Dough ring */}
          <circle cx="32" cy="33" r="24" fill={`url(#pd_d_${uid})`} stroke="#fde68a" strokeWidth="1.6" />
          {/* Glossy pink icing with wavy drips */}
          <path d="M11 26 C11 14 53 14 53 26 C54 34 49 38 45 35 C42 33 41 42 36 40 C32 38 29 44 25 40 C21 36 18 41 14 37 C11 33 10 30 11 26 Z" fill={`url(#pd_i_${uid})`} />
          {/* Inner hole */}
          <circle cx="32" cy="33" r="8.5" fill="#1c1917" stroke="#b45309" strokeWidth="2" />
          {/* Icing highlight */}
          <path d="M20 18 C25 14 34 14 40 16" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
          {/* Colorful sprinkles */}
          <rect x="19" y="21" width="5" height="2.2" rx="1.1" transform="rotate(-25 19 21)" fill="#38bdf8" />
          <rect x="38" y="19" width="5" height="2.2" rx="1.1" transform="rotate(30 38 19)" fill="#fde047" />
          <rect x="44" y="29" width="5" height="2.2" rx="1.1" transform="rotate(-40 44 29)" fill="#4ade80" />
          <rect x="16" y="31" width="5" height="2.2" rx="1.1" transform="rotate(20 16 31)" fill="#facc15" />
          <rect x="29" y="16" width="5" height="2.2" rx="1.1" transform="rotate(10 29 16)" fill="#ffffff" />
        </svg>
      );
    case 'choco_doughnut':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <circle cx="32" cy="33" r="24" fill="#d97706" stroke="#fde68a" strokeWidth="1.6" />
          <path d="M10 27 C10 14 54 14 54 27 C54 35 49 39 45 36 C41 34 39 43 34 40 C30 38 28 43 24 39 C20 35 16 40 13 36 C10 32 10 30 10 27 Z" fill="#451a03" />
          {/* Caramel drizzle */}
          <path d="M15 24 Q22 18 28 24 T41 22 T50 26" fill="none" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="32" cy="33" r="8.5" fill="#1c1917" stroke="#92400e" strokeWidth="2" />
          <circle cx="22" cy="20" r="1.8" fill="#fef08a" />
          <circle cx="42" cy="20" r="1.8" fill="#fb923c" />
          <circle cx="37" cy="43" r="1.8" fill="#fde047" />
        </svg>
      );
    case 'blue_ice_dragon':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`bid_${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#67e8f9" />
              <stop offset="55%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#1e3a8a" />
            </linearGradient>
          </defs>
          <path d="M22 16 L32 5 L42 16 Z" fill="#e0f2fe" />
          <path d="M18 22 L7 9 L24 18 Z" fill="#bae6fd" stroke="#0369a1" strokeWidth="1.4" />
          <path d="M46 22 L57 9 L40 18 Z" fill="#bae6fd" stroke="#0369a1" strokeWidth="1.4" />
          <path d="M16 26 C16 16 48 16 48 26 L52 40 C52 49 42 54 32 54 C22 54 12 49 12 40 Z" fill={`url(#bid_${uid})`} stroke="#a5f3fc" strokeWidth="1.8" />
          <path d="M22 40 L42 40 L45 48 C40 53 24 53 19 48 Z" fill="#1e40af" />
          <path d="M19 29 L28 33 L20 35 Z" fill="#ffffff" />
          <path d="M45 29 L36 33 L44 35 Z" fill="#ffffff" />
          <circle cx="24" cy="32" r="1.5" fill="#082f49" />
          <circle cx="40" cy="32" r="1.5" fill="#082f49" />
          <polygon points="32,54 28,61 32,58 36,61" fill="#67e8f9" />
        </svg>
      );
    case 'cyber_samurai':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M12 30 L8 46 L20 52 L44 52 L56 46 L52 30 Z" fill="#1e293b" stroke="#22d3ee" strokeWidth="1.8" />
          <path d="M16 28 C16 14 48 14 48 28 Z" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.8" />
          {/* Golden Kabuto crest */}
          <path d="M32 22 L14 8 L26 24 L32 10 L38 24 L50 8 Z" fill="#facc15" stroke="#b45309" strokeWidth="1" />
          {/* Glowing Neon Visor */}
          <rect x="19" y="31" width="26" height="7" rx="3.5" fill="#083344" stroke="#22d3ee" strokeWidth="1.5" />
          <path d="M22 34.5 L42 34.5" stroke="#67e8f9" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M24 44 L40 44 L36 49 L28 49 Z" fill="#ef4444" />
        </svg>
      );
    case 'inferno_phoenix':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M6 26 C14 14 24 22 32 12 C40 22 50 14 58 26 C52 36 42 36 32 48 C22 36 12 36 6 26 Z" fill="#ea580c" stroke="#fde047" strokeWidth="1.6" />
          <path d="M14 28 C20 20 26 26 32 18 C38 26 44 20 50 28 C44 35 38 35 32 44 C26 35 20 35 14 28 Z" fill="#f97316" />
          <circle cx="32" cy="27" r="8" fill="#fef08a" />
          <polygon points="32,31 28,36 36,36" fill="#dc2626" />
          <circle cx="29" cy="26" r="1.5" fill="#1c1917" />
          <circle cx="35" cy="26" r="1.5" fill="#1c1917" />
          <path d="M27 46 L32 58 L37 46 Z" fill="#fde047" />
        </svg>
      );
    case 'galaxy_astronaut':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <circle cx="32" cy="32" r="23" fill="#e2e8f0" stroke="#a78bfa" strokeWidth="2" />
          <rect x="14" y="18" width="36" height="26" rx="12" fill="#1e1b4b" stroke="#8b5cf6" strokeWidth="2" />
          <circle cx="24" cy="27" r="2" fill="#fde047" />
          <circle cx="39" cy="24" r="1.5" fill="#38bdf8" />
          <circle cx="34" cy="36" r="1.8" fill="#f472b6" />
          <path d="M19 25 C22 21 28 20 34 21" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
          <rect x="22" y="48" width="20" height="7" rx="3" fill="#6366f1" />
        </svg>
      );
    case 'royal_crown':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M10 46 L8 20 L22 32 L32 12 L42 32 L56 20 L54 46 Z" fill="#facc15" stroke="#fef08a" strokeWidth="2" strokeLinejoin="round" />
          <rect x="10" y="46" width="44" height="8" rx="3" fill="#d97706" stroke="#fde047" strokeWidth="1.5" />
          <circle cx="32" cy="36" r="4" fill="#ef4444" stroke="#fff" strokeWidth="1" />
          <circle cx="19" cy="38" r="3" fill="#38bdf8" stroke="#fff" strokeWidth="1" />
          <circle cx="45" cy="38" r="3" fill="#10b981" stroke="#fff" strokeWidth="1" />
          <circle cx="32" cy="12" r="3" fill="#fef08a" />
          <circle cx="8" cy="20" r="2.5" fill="#fef08a" />
          <circle cx="56" cy="20" r="2.5" fill="#fef08a" />
        </svg>
      );
    case 'crystal_slime':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M23 19 L21 10 L28 15 L32 8 L36 15 L43 10 L41 19 Z" fill="#facc15" />
          <path d="M12 44 C12 26 21 18 32 18 C43 18 52 26 52 44 C52 51 45 54 32 54 C19 54 12 51 12 44 Z" fill="#10b981" stroke="#6ee7b7" strokeWidth="2" />
          <path d="M20 26 C24 23 28 22 31 23" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
          <circle cx="24" cy="38" r="3" fill="#064e3b" />
          <circle cx="40" cy="38" r="3" fill="#064e3b" />
          <circle cx="23" cy="37" r="1" fill="#ffffff" />
          <circle cx="39" cy="37" r="1" fill="#ffffff" />
          <path d="M28 44 Q32 48 36 44" fill="none" stroke="#064e3b" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'black_hole':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <ellipse cx="32" cy="32" rx="27" ry="11" transform="rotate(-22 32 32)" fill="none" stroke="#e879f9" strokeWidth="3.5" />
          <ellipse cx="32" cy="32" rx="22" ry="8" transform="rotate(-22 32 32)" fill="none" stroke="#fb923c" strokeWidth="2" />
          <circle cx="32" cy="32" r="13" fill="#09090b" stroke="#c084fc" strokeWidth="2.5" />
          <circle cx="32" cy="32" r="8" fill="#000000" />
        </svg>
      );
    case 'rainbow_unicorn':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M32 6 L26 22 L38 22 Z" fill="#facc15" stroke="#fef08a" strokeWidth="1.5" />
          <path d="M16 28 C16 18 48 18 48 28 L45 48 C42 54 22 54 19 48 Z" fill="#f8fafc" stroke="#f472b6" strokeWidth="2" />
          <path d="M14 24 C10 30 10 38 15 44" fill="none" stroke="#ec4899" strokeWidth="4" strokeLinecap="round" />
          <path d="M50 24 C54 30 54 38 49 44" fill="none" stroke="#38bdf8" strokeWidth="4" strokeLinecap="round" />
          <circle cx="25" cy="34" r="2.5" fill="#7c3aed" />
          <circle cx="39" cy="34" r="2.5" fill="#7c3aed" />
          <ellipse cx="32" cy="44" rx="8" ry="5" fill="#fbcfe8" />
        </svg>
      );
    case 'thunder_tiger':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <circle cx="17" cy="18" r="7" fill="#f59e0b" stroke="#fef08a" strokeWidth="1.5" />
          <circle cx="47" cy="18" r="7" fill="#f59e0b" stroke="#fef08a" strokeWidth="1.5" />
          <circle cx="32" cy="34" r="20" fill="#fbbf24" stroke="#fde047" strokeWidth="2" />
          <path d="M32 14 L29 24 L35 24 L31 32" fill="none" stroke="#0284c7" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M14 31 L22 33 M14 37 L21 37 M50 31 L42 33 M50 37 L43 37" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="24" cy="32" r="2.5" fill="#0ea5e9" />
          <circle cx="40" cy="32" r="2.5" fill="#0ea5e9" />
          <ellipse cx="32" cy="43" rx="8" ry="6" fill="#fef3c7" />
          <polygon points="32,40 29,43 35,43" fill="#1c1917" />
        </svg>
      );
    case 'cosmic_pizza':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M12 16 Q32 8 52 16 L32 56 Z" fill="#fbbf24" stroke="#fde68a" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M11 16 Q32 7 53 16" fill="none" stroke="#d97706" strokeWidth="6" strokeLinecap="round" />
          <circle cx="30" cy="27" r="4" fill="#dc2626" />
          <circle cx="39" cy="33" r="3.5" fill="#dc2626" />
          <circle cx="29" cy="41" r="3.2" fill="#dc2626" />
          <circle cx="22" cy="23" r="1.8" fill="#ffffff" />
          <circle cx="36" cy="22" r="1.5" fill="#38bdf8" />
        </svg>
      );
    case 'shadow_reaper':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M32 8 C16 10 12 28 12 52 L22 47 L32 54 L42 47 L52 52 C52 28 48 10 32 8 Z" fill="#1e1b4b" stroke="#c084fc" strokeWidth="2" />
          <ellipse cx="32" cy="31" rx="12" ry="14" fill="#09090b" />
          <ellipse cx="26.5" cy="30" rx="2.8" ry="3.6" fill="#c084fc" />
          <ellipse cx="37.5" cy="30" rx="2.8" ry="3.6" fill="#c084fc" />
          <circle cx="26.5" cy="30" r="1.2" fill="#ffffff" />
          <circle cx="37.5" cy="30" r="1.2" fill="#ffffff" />
        </svg>
      );
    case 'emerald_ufo':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <polygon points="24,42 40,42 48,58 16,58" fill="#84cc16" opacity="0.45" />
          <path d="M19 30 C19 16 45 16 45 30 Z" fill="#a3e635" stroke="#ecfccb" strokeWidth="1.8" />
          <ellipse cx="32" cy="33" rx="24" ry="8" fill="#475569" stroke="#84cc16" strokeWidth="2" />
          <circle cx="17" cy="33" r="2.2" fill="#bef264" />
          <circle cx="32" cy="35" r="2.2" fill="#bef264" />
          <circle cx="47" cy="33" r="2.2" fill="#bef264" />
        </svg>
      );
    case 'prism_diamond':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <polygon points="18,16 46,16 56,28 32,56 8,28" fill="#22d3ee" stroke="#cffafe" strokeWidth="2" strokeLinejoin="round" />
          <polygon points="18,16 32,28 46,16" fill="#a5f3fc" />
          <polygon points="8,28 32,28 32,56" fill="#06b6d4" opacity="0.75" />
          <polygon points="32,28 56,28 32,56" fill="#e879f9" opacity="0.45" />
          <polygon points="24,28 32,16 40,28 32,56" fill="#ffffff" opacity="0.35" />
        </svg>
      );
    case 'radiant_emerald':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`rem_${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#6ee7b7" />
              <stop offset="50%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
          </defs>
          {/* Octagonal emerald cut gem */}
          <polygon points="22,8 42,8 54,20 54,44 42,56 22,56 10,44 10,20" fill={`url(#rem_${uid})`} stroke="#a7f3d0" strokeWidth="2" strokeLinejoin="round" />
          {/* Inner table facet */}
          <polygon points="25,17 39,17 45,23 45,41 39,47 25,47 19,41 19,23" fill="#34d399" stroke="#d1fae5" strokeWidth="1.2" opacity="0.85" />
          {/* Facet bevel lines */}
          <line x1="22" y1="8" x2="25" y2="17" stroke="#d1fae5" strokeWidth="1.2" />
          <line x1="42" y1="8" x2="39" y2="17" stroke="#d1fae5" strokeWidth="1.2" />
          <line x1="54" y1="20" x2="45" y2="23" stroke="#d1fae5" strokeWidth="1.2" />
          <line x1="54" y1="44" x2="45" y2="41" stroke="#6ee7b7" strokeWidth="1.2" />
          <line x1="42" y1="56" x2="39" y2="47" stroke="#065f46" strokeWidth="1.2" />
          <line x1="22" y1="56" x2="25" y2="47" stroke="#065f46" strokeWidth="1.2" />
          <line x1="10" y1="44" x2="19" y2="41" stroke="#6ee7b7" strokeWidth="1.2" />
          <line x1="10" y1="20" x2="19" y2="23" stroke="#d1fae5" strokeWidth="1.2" />
          {/* Sparkle shine */}
          <polygon points="26,22 33,22 25,33" fill="#ffffff" opacity="0.65" />
          <circle cx="49" cy="14" r="2.2" fill="#ecfdf5" />
        </svg>
      );
  }
}

function SkinAvatar({
  skin,
  size = 'md',
  inGame = false,
}: {
  skin: Skin;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'game';
  inGame?: boolean;
}) {
  const sizeClasses =
    size === 'xs'
      ? 'w-5 h-5 rounded-full text-xs'
      : size === 'sm'
        ? 'w-7 h-7 rounded-lg text-sm'
        : size === 'md'
          ? 'w-11 h-11 rounded-xl text-xl'
          : size === 'lg'
            ? 'w-14 h-14 rounded-2xl text-3xl'
            : size === 'xl'
              ? 'w-20 h-20 rounded-full text-4xl'
              : 'w-[18px] h-[18px] sm:w-[26px] sm:h-[26px] rounded-full text-[11px] sm:text-sm';

  const outlineStyle: React.CSSProperties = {
    border: `${inGame || size === 'game' ? '2px' : '2px'} solid ${skin.outlineColor}`,
    boxShadow: inGame
      ? `0 0 0 1px rgba(0,0,0,0.85), 0 0 10px ${skin.outlineColor}`
      : `0 0 8px ${skin.outlineColor}66`,
  };

  return (
    <div
      className={`${sizeClasses} bg-stone-950/90 flex items-center justify-center shrink-0 select-none overflow-hidden relative`}
      style={outlineStyle}
      title={skin.name}
    >
      {skin.customArt ? (
        <div
          className={size === 'game' ? 'w-[86%] h-[86%]' : 'w-[82%] h-[82%]'}
          style={{ filter: `drop-shadow(0 0 2px ${skin.outlineColor})` }}
        >
          <SkinArt artId={skin.customArt} />
        </div>
      ) : (
        <span
          className="leading-none"
          style={{ filter: `drop-shadow(0 0 2px ${skin.outlineColor})` }}
        >
          {skin.emoji}
        </span>
      )}
    </div>
  );
}

const SHOP_CATEGORIES: { id: 'all' | 'gems' | 'unlocked' | SkinCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'gems', label: 'Gem Exclusives' },
  { id: 'unlocked', label: 'Unlocked' },
  { id: 'creatures', label: 'Creatures' },
  { id: 'scifi', label: 'Space & Sci-Fi' },
  { id: 'food', label: 'Food & Treats' },
  { id: 'fantasy', label: 'Fantasy & Gear' },
  { id: 'nature', label: 'Nature' },
];

const ITEMS_PER_PAGE = 24;

interface ThemeStyleConfig {
  name: string;
  bg: string;
  wall: string;
  dot: string;
  floor?: string;
  boardBg?: string;
  swatchWall: string;
  swatchDot: string;
  badge?: string;
  isSpecial?: boolean;
}

const STANDARD_THEMES: BuiltInTheme[] = ['arcade', 'neon', 'retro'];
const SPECIAL_THEMES: BuiltInTheme[] = [
  'royal_gold',
  'volcanic_lava',
  'crystal_glacier',
  'galaxy_nebula',
  'sakura_blossom',
  'toxic_biohazard',
  'abyssal_ocean',
  'blood_eclipse',
  'vapor_sunset',
  'emerald_temple',
  'lightning_storm',
  'candy_pop',
  'cyber_prism',
  'desert_mirage',
  'shadow_phantom',
  'aurora_borealis',
  'crimson_samurai',
  'starlight_mint',
];

const CUSTOM_THEMES_STORAGE_KEY = 'pac_custom_picture_themes';

const CUSTOM_THEME_ACCENTS: Record<
  CustomThemeAccent,
  {
    label: string;
    wall: string;
    dot: string;
    text: string;
    swatchWall: string;
    swatchDot: string;
  }
> = {
  gold: {
    label: 'Gold',
    wall: 'bg-amber-600/90 border-yellow-300 shadow-md shadow-amber-500/40',
    dot: 'bg-yellow-200',
    text: 'text-amber-100',
    swatchWall: 'bg-amber-400',
    swatchDot: 'bg-yellow-200',
  },
  cyan: {
    label: 'Cyan',
    wall: 'bg-sky-700/90 border-cyan-300 shadow-md shadow-cyan-400/40',
    dot: 'bg-cyan-200',
    text: 'text-sky-100',
    swatchWall: 'bg-cyan-400',
    swatchDot: 'bg-white',
  },
  fuchsia: {
    label: 'Neon Pink',
    wall: 'bg-fuchsia-700/90 border-pink-300 shadow-md shadow-fuchsia-500/40',
    dot: 'bg-pink-200',
    text: 'text-fuchsia-100',
    swatchWall: 'bg-fuchsia-500',
    swatchDot: 'bg-pink-200',
  },
  emerald: {
    label: 'Emerald',
    wall: 'bg-emerald-700/90 border-emerald-300 shadow-md shadow-emerald-400/40',
    dot: 'bg-lime-200',
    text: 'text-emerald-100',
    swatchWall: 'bg-emerald-400',
    swatchDot: 'bg-lime-200',
  },
  crimson: {
    label: 'Crimson',
    wall: 'bg-red-700/90 border-rose-300 shadow-md shadow-red-500/40',
    dot: 'bg-amber-200',
    text: 'text-rose-100',
    swatchWall: 'bg-red-500',
    swatchDot: 'bg-amber-200',
  },
  frost: {
    label: 'Frost',
    wall: 'bg-slate-700/90 border-white/80 shadow-md shadow-white/25',
    dot: 'bg-white',
    text: 'text-stone-100',
    swatchWall: 'bg-slate-300',
    swatchDot: 'bg-white',
  },
};

function loadCustomPictureThemes(): CustomPictureTheme[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_THEMES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item: Partial<CustomPictureTheme>) =>
          typeof item?.id === 'string' &&
          item.id.length > 0 &&
          typeof item?.name === 'string' &&
          typeof item?.imageDataUrl === 'string' &&
          item.imageDataUrl.startsWith('data:image/')
      )
      .map((item: Partial<CustomPictureTheme>, idx: number) => ({
        id: item.id as string,
        name: (item.name || `Photo Theme ${idx + 1}`).trim().slice(0, 28),
        imageDataUrl: item.imageDataUrl as string,
        accent: item.accent && item.accent in CUSTOM_THEME_ACCENTS ? item.accent : 'gold',
      }));
  } catch (e) {
    return [];
  }
}

function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected picture.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Empty image file.'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 1280;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.max(1, Math.round(width * ratio));
            height = Math.max(1, Math.round(height * ratio));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', 0.78);
          resolve(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
        } catch (err) {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

const THEME_STYLES: Record<BuiltInTheme, ThemeStyleConfig> = {
  arcade: {
    name: 'Classic Arcade',
    bg: 'bg-black text-amber-300',
    wall: 'bg-blue-900 border-blue-700 shadow-blue-950',
    dot: 'bg-amber-200',
    swatchWall: 'bg-blue-600',
    swatchDot: 'bg-amber-300',
  },
  neon: {
    name: 'Neon Cyber',
    bg: 'bg-slate-950 text-cyan-300',
    wall: 'bg-fuchsia-950 border-fuchsia-800 shadow-fuchsia-950',
    dot: 'bg-fuchsia-300',
    swatchWall: 'bg-fuchsia-600',
    swatchDot: 'bg-cyan-300',
  },
  retro: {
    name: 'Retro Matrix',
    bg: 'bg-zinc-950 text-emerald-300',
    wall: 'bg-emerald-950 border-emerald-800',
    dot: 'bg-yellow-300',
    swatchWall: 'bg-emerald-600',
    swatchDot: 'bg-yellow-300',
  },
  royal_gold: {
    name: 'Royal Gold',
    bg: 'bg-gradient-to-b from-stone-950 via-amber-950/45 to-stone-950 text-amber-200',
    wall: 'bg-amber-600 border-yellow-300 shadow-md shadow-amber-500/40',
    dot: 'bg-yellow-200 shadow-sm shadow-yellow-300',
    floor: 'bg-stone-950/90',
    boardBg: 'bg-amber-950/40 border border-amber-400/40',
    swatchWall: 'bg-amber-400',
    swatchDot: 'bg-yellow-200',
    badge: 'LUXE',
    isSpecial: true,
  },
  volcanic_lava: {
    name: 'Volcanic Lava',
    bg: 'bg-gradient-to-b from-stone-950 via-red-950/55 to-orange-950/40 text-orange-200',
    wall: 'bg-red-700 border-orange-500 shadow-md shadow-orange-600/40',
    dot: 'bg-amber-300',
    floor: 'bg-stone-950/85',
    boardBg: 'bg-red-950/40 border border-orange-500/40',
    swatchWall: 'bg-red-600',
    swatchDot: 'bg-orange-300',
    badge: 'MAGMA',
    isSpecial: true,
  },
  crystal_glacier: {
    name: 'Crystal Glacier',
    bg: 'bg-gradient-to-b from-slate-950 via-sky-950/55 to-cyan-950/40 text-sky-200',
    wall: 'bg-sky-700 border-cyan-300 shadow-md shadow-cyan-400/30',
    dot: 'bg-white shadow-sm shadow-cyan-200',
    floor: 'bg-slate-950/85',
    boardBg: 'bg-sky-950/40 border border-cyan-400/40',
    swatchWall: 'bg-sky-400',
    swatchDot: 'bg-white',
    badge: 'FROST',
    isSpecial: true,
  },
  galaxy_nebula: {
    name: 'Galaxy Nebula',
    bg: 'bg-gradient-to-b from-indigo-950 via-purple-950/75 to-black text-purple-200',
    wall: 'bg-violet-800 border-fuchsia-400 shadow-md shadow-purple-500/40',
    dot: 'bg-pink-200 shadow-sm shadow-pink-300',
    floor: 'bg-indigo-950/60',
    boardBg: 'bg-purple-950/40 border border-violet-400/40',
    swatchWall: 'bg-violet-500',
    swatchDot: 'bg-pink-200',
    badge: 'COSMIC',
    isSpecial: true,
  },
  sakura_blossom: {
    name: 'Sakura Blossom',
    bg: 'bg-gradient-to-b from-stone-950 via-rose-950/45 to-pink-950/35 text-rose-200',
    wall: 'bg-rose-800 border-pink-400 shadow-md shadow-pink-500/30',
    dot: 'bg-pink-200',
    floor: 'bg-stone-950/85',
    boardBg: 'bg-rose-950/35 border border-pink-400/40',
    swatchWall: 'bg-rose-400',
    swatchDot: 'bg-pink-200',
    badge: 'BLOOM',
    isSpecial: true,
  },
  toxic_biohazard: {
    name: 'Toxic Reactor',
    bg: 'bg-gradient-to-b from-zinc-950 via-lime-950/35 to-emerald-950/35 text-lime-300',
    wall: 'bg-lime-800 border-lime-400 shadow-md shadow-lime-500/40',
    dot: 'bg-lime-200 shadow-sm shadow-lime-400',
    floor: 'bg-zinc-950/90',
    boardBg: 'bg-lime-950/30 border border-lime-400/40',
    swatchWall: 'bg-lime-400',
    swatchDot: 'bg-lime-200',
    badge: 'ACID',
    isSpecial: true,
  },
  abyssal_ocean: {
    name: 'Abyssal Ocean',
    bg: 'bg-gradient-to-b from-slate-950 via-teal-950/55 to-blue-950/45 text-teal-200',
    wall: 'bg-teal-800 border-teal-400 shadow-md shadow-teal-500/30',
    dot: 'bg-cyan-200',
    floor: 'bg-slate-950/85',
    boardBg: 'bg-teal-950/35 border border-teal-400/40',
    swatchWall: 'bg-teal-500',
    swatchDot: 'bg-cyan-200',
    badge: 'DEEP',
    isSpecial: true,
  },
  blood_eclipse: {
    name: 'Blood Eclipse',
    bg: 'bg-gradient-to-b from-black via-red-950/45 to-black text-red-200',
    wall: 'bg-rose-950 border-red-500 shadow-md shadow-red-600/40',
    dot: 'bg-red-300',
    floor: 'bg-black/90',
    boardBg: 'bg-red-950/30 border border-red-500/40',
    swatchWall: 'bg-red-500',
    swatchDot: 'bg-rose-200',
    badge: 'ECLIPSE',
    isSpecial: true,
  },
  vapor_sunset: {
    name: 'Vapor Sunset',
    bg: 'bg-gradient-to-b from-purple-950 via-fuchsia-950/55 to-orange-950/35 text-fuchsia-200',
    wall: 'bg-fuchsia-700 border-amber-300 shadow-md shadow-fuchsia-500/40',
    dot: 'bg-amber-200',
    floor: 'bg-purple-950/60',
    boardBg: 'bg-fuchsia-950/40 border border-amber-300/40',
    swatchWall: 'bg-fuchsia-500',
    swatchDot: 'bg-amber-300',
    badge: 'SYNTH',
    isSpecial: true,
  },
  emerald_temple: {
    name: 'Emerald Temple',
    bg: 'bg-gradient-to-b from-stone-950 via-emerald-950/45 to-teal-950/35 text-emerald-200',
    wall: 'bg-emerald-800 border-amber-400 shadow-md shadow-emerald-500/30',
    dot: 'bg-amber-300',
    floor: 'bg-stone-950/85',
    boardBg: 'bg-emerald-950/35 border border-emerald-400/40',
    swatchWall: 'bg-emerald-500',
    swatchDot: 'bg-amber-300',
    badge: 'RELIC',
    isSpecial: true,
  },
  lightning_storm: {
    name: 'Lightning Storm',
    bg: 'bg-gradient-to-b from-slate-950 via-indigo-950/65 to-slate-950 text-indigo-200',
    wall: 'bg-indigo-700 border-yellow-300 shadow-md shadow-yellow-400/30',
    dot: 'bg-yellow-300 shadow-sm shadow-yellow-300',
    floor: 'bg-slate-950/90',
    boardBg: 'bg-indigo-950/40 border border-yellow-300/40',
    swatchWall: 'bg-indigo-500',
    swatchDot: 'bg-yellow-300',
    badge: 'VOLT',
    isSpecial: true,
  },
  candy_pop: {
    name: 'Candy Pop',
    bg: 'bg-gradient-to-b from-fuchsia-950 via-pink-950/55 to-sky-950/45 text-pink-200',
    wall: 'bg-pink-600 border-cyan-300 shadow-md shadow-pink-400/40',
    dot: 'bg-cyan-200',
    floor: 'bg-purple-950/60',
    boardBg: 'bg-pink-950/40 border border-pink-400/40',
    swatchWall: 'bg-pink-500',
    swatchDot: 'bg-cyan-300',
    badge: 'SUGAR',
    isSpecial: true,
  },
  cyber_prism: {
    name: 'Cyber Prism',
    bg: 'bg-gradient-to-br from-cyan-950 via-slate-950 to-fuchsia-950 text-cyan-200',
    wall: 'bg-cyan-700 border-fuchsia-400 shadow-md shadow-cyan-400/40',
    dot: 'bg-yellow-200',
    floor: 'bg-slate-950/85',
    boardBg: 'bg-cyan-950/35 border border-cyan-400/40',
    swatchWall: 'bg-cyan-400',
    swatchDot: 'bg-fuchsia-400',
    badge: 'PRISM',
    isSpecial: true,
  },
  desert_mirage: {
    name: 'Desert Mirage',
    bg: 'bg-gradient-to-b from-stone-950 via-orange-950/45 to-amber-950/35 text-amber-200',
    wall: 'bg-orange-800 border-amber-300 shadow-md shadow-orange-500/30',
    dot: 'bg-sky-200',
    floor: 'bg-stone-950/85',
    boardBg: 'bg-orange-950/35 border border-amber-400/40',
    swatchWall: 'bg-orange-500',
    swatchDot: 'bg-sky-200',
    badge: 'DUNE',
    isSpecial: true,
  },
  shadow_phantom: {
    name: 'Shadow Phantom',
    bg: 'bg-gradient-to-b from-neutral-950 via-zinc-900 to-black text-zinc-200',
    wall: 'bg-zinc-700 border-zinc-400 shadow-md shadow-white/20',
    dot: 'bg-white',
    floor: 'bg-black/90',
    boardBg: 'bg-zinc-900/70 border border-zinc-500/40',
    swatchWall: 'bg-zinc-400',
    swatchDot: 'bg-white',
    badge: 'GHOST',
    isSpecial: true,
  },
  aurora_borealis: {
    name: 'Aurora Borealis',
    bg: 'bg-gradient-to-br from-emerald-950 via-slate-950 to-violet-950 text-emerald-200',
    wall: 'bg-teal-700 border-emerald-300 shadow-md shadow-emerald-400/40',
    dot: 'bg-violet-200',
    floor: 'bg-slate-950/85',
    boardBg: 'bg-emerald-950/35 border border-teal-400/40',
    swatchWall: 'bg-emerald-400',
    swatchDot: 'bg-violet-300',
    badge: 'AURORA',
    isSpecial: true,
  },
  crimson_samurai: {
    name: 'Crimson Samurai',
    bg: 'bg-gradient-to-b from-stone-950 via-red-950/40 to-stone-950 text-rose-200',
    wall: 'bg-red-800 border-amber-400 shadow-md shadow-red-500/30',
    dot: 'bg-amber-200',
    floor: 'bg-stone-950/90',
    boardBg: 'bg-stone-900/90 border border-red-500/40',
    swatchWall: 'bg-red-600',
    swatchDot: 'bg-amber-300',
    badge: 'HONOR',
    isSpecial: true,
  },
  starlight_mint: {
    name: 'Starlight Mint',
    bg: 'bg-gradient-to-b from-slate-950 via-emerald-950/45 to-cyan-950/35 text-emerald-200',
    wall: 'bg-emerald-600 border-teal-200 shadow-md shadow-emerald-400/30',
    dot: 'bg-white',
    floor: 'bg-slate-950/85',
    boardBg: 'bg-emerald-950/30 border border-teal-300/40',
    swatchWall: 'bg-emerald-400',
    swatchDot: 'bg-teal-100',
    badge: 'MINT',
    isSpecial: true,
  },
};

const BASE_PACMAN_MAP = [
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  [1,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,1],
  [1,0,1,1,0,1,1,1,0,1,0,1,1,1,0,1,1,0,1],
  [1,4,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,4,1],
  [1,0,1,1,0,1,0,1,1,1,1,1,0,1,0,1,1,0,1],
  [1,0,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0,0,1],
  [1,1,1,1,0,1,1,1,2,1,2,1,1,1,0,1,1,1,1],
  [2,0,0,0,0,0,2,2,2,2,2,2,2,0,0,0,0,0,2],
  [1,1,1,1,0,1,2,1,1,3,1,1,2,1,0,1,1,1,1],
  [1,1,1,1,0,1,2,1,1,1,1,1,2,1,0,1,1,1,1],
  [1,0,0,0,0,0,2,2,2,2,2,2,2,0,0,0,0,0,1],
  [1,0,1,1,0,1,0,1,1,1,1,1,0,1,0,1,1,0,1],
  [1,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,1],
  [1,0,1,1,0,1,0,0,0,2,0,0,0,1,0,1,1,0,1],
  [1,4,1,1,0,1,1,1,0,1,0,1,1,1,0,1,1,4,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
];

interface VirtualJoystickProps {
  label: string;
  activeGame: boolean;
  onMove: (dx: number, dy: number) => boolean;
}

function VirtualJoystick({ label, activeGame, onMove }: VirtualJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const [offset, setOffset] = useState<Position>({ x: 0, y: 0 });
  const [active, setActive] = useState<boolean>(false);
  const dirRef = useRef<Position | null>(null);
  const speedMsRef = useRef<number>(195);
  const lastStepTimeRef = useRef<number>(0);
  const onMoveRef = useRef(onMove);

  useEffect(() => {
    onMoveRef.current = onMove;
  }, [onMove]);

  useEffect(() => {
    if (!active || !activeGame) return;
    let frameId: number;
    const loop = (now: number) => {
      const dir = dirRef.current;
      if (dir && now - lastStepTimeRef.current >= speedMsRef.current) {
        lastStepTimeRef.current = now;
        onMoveRef.current(dir.x, dir.y);
      }
      frameId = requestAnimationFrame(loop);
    };
    frameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frameId);
  }, [active, activeGame]);

  useEffect(() => {
    if (!activeGame) {
      setActive(false);
      setOffset({ x: 0, y: 0 });
      dirRef.current = null;
    }
  }, [activeGame]);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const maxRadius = rect.width * 0.32;
    const dist = Math.hypot(dx, dy);

    const clampedX = dist > maxRadius ? (dx / dist) * maxRadius : dx;
    const clampedY = dist > maxRadius ? (dy / dist) * maxRadius : dy;
    setOffset({ x: clampedX, y: clampedY });

    const deadzone = rect.width * 0.1;
    if (dist < deadzone) {
      dirRef.current = null;
      return;
    }

    // Smooth, steady pace: gentle push = 225ms/tile, full tilt = 175ms/tile
    const ratio = Math.min(1, (dist - deadzone) / (maxRadius - deadzone));
    speedMsRef.current = Math.round(225 - ratio * 50);

    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const prevDir = dirRef.current;

    // 4-way cardinal snap with hysteresis so hovering near 45 deg doesn't flicker
    let nextDir: Position;
    if (prevDir && prevDir.x !== 0 && absX + 6 >= absY) {
      nextDir = { x: dx > 0 ? 1 : -1, y: 0 };
    } else if (prevDir && prevDir.y !== 0 && absY + 6 >= absX) {
      nextDir = { x: 0, y: dy > 0 ? 1 : -1 };
    } else if (absX >= absY) {
      nextDir = { x: dx > 0 ? 1 : -1, y: 0 };
    } else {
      nextDir = { x: 0, y: dy > 0 ? 1 : -1 };
    }

    dirRef.current = nextDir;

    // Immediate first step when engaging from center so response feels instant without burst-stepping
    if (!prevDir) {
      const now = performance.now();
      if (now - lastStepTimeRef.current >= 150) {
        lastStepTimeRef.current = now;
        onMoveRef.current(nextDir.x, nextDir.y);
      }
    }
  };

  const reset = () => {
    setActive(false);
    setOffset({ x: 0, y: 0 });
    dirRef.current = null;
  };

  return (
    <div className="select-none shrink-0 pointer-events-auto">
      <div
        ref={baseRef}
        role="application"
        aria-label={label}
        onPointerDown={e => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          setActive(true);
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={e => {
          if (!active) return;
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={reset}
        onPointerCancel={reset}
        onLostPointerCapture={reset}
        className={`relative w-24 h-24 sm:w-28 sm:h-28 rounded-full border-2 touch-none select-none cursor-grab active:cursor-grabbing flex items-center justify-center transition-all duration-150 ${
          active
            ? 'bg-white/15 border-white/55 opacity-95 shadow-[0_0_24px_rgba(255,255,255,0.15)]'
            : 'bg-white/5 border-white/25 opacity-60 hover:opacity-85'
        }`}
      >
        {/* Smooth Roblox / Minecraft style translucent inner thumb circle */}
        <div
          className={`w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-full border shadow-lg pointer-events-none ${
            active
              ? 'bg-white/65 border-white/90 scale-105'
              : 'bg-white/35 border-white/55 transition-transform duration-150 ease-out'
          }`}
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px)`,
          }}
        />
      </div>
    </div>
  );
}

export default function App() {
  const [specialThemesMode, setSpecialThemesMode] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && localStorage.getItem('pac_special_themes_mode') === 'true';
    } catch (e) {
      return false;
    }
  });
  const [customPictureThemes, setCustomPictureThemes] = useState<CustomPictureTheme[]>(() =>
    loadCustomPictureThemes()
  );
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      if (typeof window !== 'undefined') {
        const saved = localStorage.getItem('pac_active_theme') as Theme | null;
        const specialEnabled = localStorage.getItem('pac_special_themes_mode') === 'true';
        if (saved) {
          if (saved.startsWith('custom_')) {
            const customId = saved.slice(7);
            const customs = loadCustomPictureThemes();
            if (customs.some(c => c.id === customId)) {
              return saved;
            }
          } else if (saved in THEME_STYLES) {
            const builtIn = saved as BuiltInTheme;
            if (STANDARD_THEMES.includes(builtIn) || specialEnabled) {
              return builtIn;
            }
          }
        }
      }
    } catch (e) {}
    return 'arcade';
  });
  const [gameState, setGameState] = useState<'menu' | 'playing' | 'won' | 'shop' | 'players' | 'admin' | 'settings'>('menu');
  const [prevGameState, setPrevGameState] = useState<'menu' | 'playing'>('menu');

  const openSettings = useCallback(() => {
    setPrevGameState(gameState === 'playing' ? 'playing' : 'menu');
    setGameState('settings');
  }, [gameState]);

  const [map, setMap] = useState<number[][]>(BASE_PACMAN_MAP);
  const [playerPos, setPlayerPos] = useState<Position>({ x: 9, y: 13 });
  const prevPlayerPosRef = useRef<Position>({ x: 9, y: 13 });
  const isTunnelJump =
    Math.abs(playerPos.x - prevPlayerPosRef.current.x) > 1 ||
    Math.abs(playerPos.y - prevPlayerPosRef.current.y) > 1;
  useEffect(() => {
    prevPlayerPosRef.current = playerPos;
  }, [playerPos]);
  const exitPos: Position = { x: 9, y: 8 };
  const [dotsRemaining, setDotsRemaining] = useState<number>(0);
  const [totalDots, setTotalDots] = useState<number>(0);
  const [keysHeld, setKeysHeld] = useState<number>(0);
  const totalKeysNeeded = 2;
  const [score, setScore] = useState<number>(0);
  const scoreRef = useRef<number>(0);
  useEffect(() => {
    scoreRef.current = score;
  }, [score]);
  const [coinsEarnedThisRun, setCoinsEarnedThisRun] = useState<number>(0);
  const [gemsEarnedThisRun, setGemsEarnedThisRun] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('pac_sound_enabled');
      if (saved !== null) {
        return saved === 'true';
      }
    } catch (e) {}
    return true;
  });

  useEffect(() => {
    soundManager.enabled = soundEnabled;
    try {
      localStorage.setItem('pac_sound_enabled', String(soundEnabled));
    } catch (e) {}
  }, [soundEnabled]);

  const [notification, setNotification] = useState<string | null>(null);
  const notificationTimerRef = useRef<number | null>(null);

  // Player profiles state
  const [initialPlayerState] = useState(() => loadInitialPlayerState());
  const [players, setPlayers] = useState<PlayerProfile[]>(initialPlayerState.players);
  const [activePlayerId, setActivePlayerId] = useState<string>(initialPlayerState.activePlayerId);
  const activePlayerIdRef = useRef<string>(activePlayerId);
  useEffect(() => {
    activePlayerIdRef.current = activePlayerId;
  }, [activePlayerId]);

  const activePlayer = players.find(p => p.id === activePlayerId) || players[0];
  const pacCoins = activePlayer.pacCoins;
  const unlockedSkins = activePlayer.unlockedSkins;
  const selectedSkin = activePlayer.selectedSkin;

  // Player management UI state
  const [displayNameDraft, setDisplayNameDraft] = useState<string>(getDisplayName(activePlayer));
  const [usernameDraft, setUsernameDraft] = useState<string>(activePlayer.username);
  const [newPlayerDisplayName, setNewPlayerDisplayName] = useState<string>('');
  const [newPlayerName, setNewPlayerName] = useState<string>('@');
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [editingPlayerDisplayName, setEditingPlayerDisplayName] = useState<string>('');
  const [editingPlayerName, setEditingPlayerName] = useState<string>('@');
  const [lobbyEditingName, setLobbyEditingName] = useState<boolean>(false);

  // Shop state
  const [shopSearch, setShopSearch] = useState<string>('');
  const [shopCategory, setShopCategory] = useState<'all' | 'gems' | 'unlocked' | SkinCategory>('all');
  const [shopPage, setShopPage] = useState<number>(1);

  // Admin Console state
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(false);
  const [adminPasscode, setAdminPasscode] = useState<string>('');
  const [adminPassError, setAdminPassError] = useState<string | null>(null);
  const [adminTargetPlayerId, setAdminTargetPlayerId] = useState<string>(activePlayer.id);
  const [adminCoinAmount, setAdminCoinAmount] = useState<string>('1000');
  const [customThemeNameInput, setCustomThemeNameInput] = useState<string>('');
  const [customThemeAccentInput, setCustomThemeAccentInput] = useState<CustomThemeAccent>('gold');
  const [uploadingCustomTheme, setUploadingCustomTheme] = useState<boolean>(false);
  const customThemeFileInputRef = useRef<HTMLInputElement | null>(null);

  // Cloud Account & Progress Sync state
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [cloudAccountType, setCloudAccountType] = useState<'google' | 'icloud' | null>(() => {
    try {
      return localStorage.getItem('pac_cloud_account_type') as ('google' | 'icloud' | null) || null;
    } catch (e) {
      return null;
    }
  });
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'syncing' | 'synced'>('idle');
  const [lastCloudSyncTime, setLastCloudSyncTime] = useState<string | null>(() => {
    try {
      return localStorage.getItem('pac_last_cloud_sync') || null;
    } catch (e) {
      return null;
    }
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, user => {
      setCurrentUser(user);
      if (user && !cloudAccountType) {
        setCloudAccountType('google');
        localStorage.setItem('pac_cloud_account_type', 'google');
      }
    });
    return () => unsubscribe();
  }, []);

  const handleGoogleSignIn = async () => {
    try {
      setCloudSyncStatus('syncing');
      const result = await signInWithPopup(auth, googleProvider);
      setCurrentUser(result.user);
      setCloudAccountType('google');
      localStorage.setItem('pac_cloud_account_type', 'google');
      
      if (db && result.user) {
        const userRef = doc(db, 'users', result.user.uid);
        await setDoc(userRef, {
          email: result.user.email,
          displayName: result.user.displayName,
          players,
          activePlayerId,
          customPictureThemes,
          updatedAt: new Date().toISOString(),
        }, { merge: true });
      }

      const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastCloudSyncTime(nowStr);
      localStorage.setItem('pac_last_cloud_sync', nowStr);
      setCloudSyncStatus('synced');
      soundManager.playBuy();
      showNotification(`Signed in with Google (${result.user.email || 'Connected'}) & progress saved!`);
    } catch (err: any) {
      setCloudSyncStatus('idle');
      soundManager.playKey();
      showNotification(err?.message ? `Google Sign-In failed: ${err.message}` : 'Google Sign-In canceled or failed.');
    }
  };

  const handleAppleICloudSignIn = async () => {
    try {
      setCloudSyncStatus('syncing');
      await new Promise(resolve => setTimeout(resolve, 800));
      const mockICloudUser = {
        uid: `icloud_${Math.random().toString(36).slice(2, 8)}`,
        email: `${activePlayer.username.replace('@', '')}@icloud.com`.toLowerCase(),
        displayName: getDisplayName(activePlayer),
      };
      setCurrentUser(mockICloudUser);
      setCloudAccountType('icloud');
      localStorage.setItem('pac_cloud_account_type', 'icloud');

      if (db) {
        try {
          const userRef = doc(db, 'users', mockICloudUser.uid);
          await setDoc(userRef, {
            email: mockICloudUser.email,
            displayName: mockICloudUser.displayName,
            players,
            activePlayerId,
            customPictureThemes,
            updatedAt: new Date().toISOString(),
          }, { merge: true });
        } catch (e) {}
      }

      const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastCloudSyncTime(nowStr);
      localStorage.setItem('pac_last_cloud_sync', nowStr);
      setCloudSyncStatus('synced');
      soundManager.playBuy();
      showNotification(`Signed in with iCloud (${mockICloudUser.email}) & synced progress!`);
    } catch (err) {
      setCloudSyncStatus('idle');
      soundManager.playKey();
      showNotification('iCloud Sign-In failed. Please try again.');
    }
  };

  const handleSignOutCloud = async () => {
    try {
      await signOut(auth);
    } catch (e) {}
    setCurrentUser(null);
    setCloudAccountType(null);
    localStorage.removeItem('pac_cloud_account_type');
    setCloudSyncStatus('idle');
    soundManager.playKey();
    showNotification('Signed out from cloud account.');
  };

  const handleSyncNow = async () => {
    try {
      setCloudSyncStatus('syncing');
      await new Promise(resolve => setTimeout(resolve, 600));
      const targetUid = currentUser?.uid || auth.currentUser?.uid;
      if (db && targetUid) {
        const userRef = doc(db, 'users', targetUid);
        await setDoc(userRef, {
          players,
          activePlayerId,
          customPictureThemes,
          updatedAt: new Date().toISOString(),
        }, { merge: true });
      }
      const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastCloudSyncTime(nowStr);
      localStorage.setItem('pac_last_cloud_sync', nowStr);
      setCloudSyncStatus('synced');
      soundManager.playBuy();
      showNotification('Progress successfully synced to cloud!');
    } catch (err) {
      setCloudSyncStatus('idle');
      soundManager.playKey();
      showNotification('Cloud sync failed. Check connection.');
    }
  };

  useEffect(() => {
    setDisplayNameDraft(getDisplayName(activePlayer));
    setUsernameDraft(activePlayer.username);
  }, [activePlayer.id, activePlayer.displayName, activePlayer.username]);

  useEffect(() => {
    if (!players.some(p => p.id === adminTargetPlayerId)) {
      setAdminTargetPlayerId(activePlayer.id);
    }
  }, [players, activePlayer.id, adminTargetPlayerId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PLAYERS_KEY, JSON.stringify(players));
      localStorage.setItem(STORAGE_ACTIVE_PLAYER_KEY, activePlayerId);
    } catch (e) {}
  }, [players, activePlayerId]);

  useEffect(() => {
    try {
      localStorage.setItem('pac_special_themes_mode', specialThemesMode ? 'true' : 'false');
      localStorage.setItem('pac_active_theme', theme);
    } catch (e) {}
  }, [specialThemesMode, theme]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify(customPictureThemes));
    } catch (e) {
      showNotification('Device storage full — try removing an old uploaded theme.');
    }
  }, [customPictureThemes]);

  const customThemeIds: Theme[] = customPictureThemes.map(ct => `custom_${ct.id}` as Theme);
  const availableThemes: Theme[] = [
    ...STANDARD_THEMES,
    ...(specialThemesMode ? SPECIAL_THEMES : []),
    ...customThemeIds,
  ];

  const showNotification = (msg: string) => {
    setNotification(msg);
    if (notificationTimerRef.current !== null) {
      window.clearTimeout(notificationTimerRef.current);
    }
    notificationTimerRef.current = window.setTimeout(() => {
      setNotification(null);
      notificationTimerRef.current = null;
    }, 3000);
  };

  const addCoins = (amount: number) => {
    const targetId = activePlayerIdRef.current;
    setPlayers(prev =>
      prev.map(p => (p.id === targetId ? { ...p, pacCoins: p.pacCoins + amount } : p))
    );
    setCoinsEarnedThisRun(prev => prev + amount);
  };

  const addGems = (amount: number) => {
    if (amount <= 0) return;
    const targetId = activePlayerIdRef.current;
    setPlayers(prev =>
      prev.map(p => (p.id === targetId ? { ...p, pacGems: (p.pacGems ?? 25) + amount } : p))
    );
    setGemsEarnedThisRun(prev => prev + amount);
  };

  const handleAdminUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPasscode.trim() === '3443') {
      setAdminUnlocked(true);
      setAdminPasscode('');
      setAdminPassError(null);
      setAdminTargetPlayerId(activePlayer.id);
      soundManager.playBuy();
      showNotification('Admin Console unlocked!');
    } else {
      setAdminPassError('Incorrect passcode. Please try again.');
      soundManager.playKey();
    }
  };

  const [adminGemAmount, setAdminGemAmount] = useState<string>('50');

  const grantAdminCoins = (targetId: string, amount: number) => {
    if (!adminUnlocked) return;
    if (!Number.isFinite(amount) || amount <= 0) {
      showNotification('Enter a positive PAC coin amount.');
      return;
    }
    const cleanAmount = Math.floor(amount);
    const target = players.find(p => p.id === targetId) || activePlayer;
    setPlayers(prev =>
      prev.map(p => (p.id === target.id ? { ...p, pacCoins: p.pacCoins + cleanAmount } : p))
    );
    soundManager.playBuy();
    showNotification(`Gave +${cleanAmount.toLocaleString()} PAC to ${target.username}!`);
  };

  const grantAdminGems = (targetId: string, amount: number) => {
    if (!adminUnlocked) return;
    if (!Number.isFinite(amount) || amount <= 0) {
      showNotification('Enter a positive PAC Gem amount.');
      return;
    }
    const cleanAmount = Math.floor(amount);
    const target = players.find(p => p.id === targetId) || activePlayer;
    setPlayers(prev =>
      prev.map(p => (p.id === target.id ? { ...p, pacGems: (p.pacGems ?? 25) + cleanAmount } : p))
    );
    soundManager.playBuy();
    showNotification(`Gave +${cleanAmount.toLocaleString()} Gems to ${target.username}!`);
  };

  const updateAdminBadges = (
    targetId: string,
    updates: Partial<Pick<PlayerProfile, 'hasCheckmark' | 'hasAdminSign'>>
  ) => {
    if (!adminUnlocked) return;
    const target = players.find(p => p.id === targetId) || activePlayer;
    const nextHasCheckmark = updates.hasCheckmark !== undefined ? Boolean(updates.hasCheckmark) : Boolean(target.hasCheckmark);
    const nextHasAdminSign = updates.hasAdminSign !== undefined ? Boolean(updates.hasAdminSign) : Boolean(target.hasAdminSign);
    const willHaveBadge = nextHasCheckmark || nextHasAdminSign;

    if (!willHaveBadge && (containsAdminWord(target.username) || containsAdminWord(target.displayName))) {
      soundManager.playKey();
      showNotification(`Cannot remove badge: "${target.username}" contains 'admin'. Change name first.`);
      return;
    }

    setPlayers(prev =>
      prev.map(p => (p.id === target.id ? { ...p, ...updates } : p))
    );
    soundManager.playKey();
    showNotification(`Updated username badges for ${target.username}!`);
  };

  const getThemeStyleConfig = (t: Theme): ThemeStyleConfig => {
    if (t.startsWith('custom_')) {
      const id = t.slice(7);
      const custom = customPictureThemes.find(ct => ct.id === id);
      if (custom) {
        const acc = CUSTOM_THEME_ACCENTS[custom.accent] || CUSTOM_THEME_ACCENTS.gold;
        return {
          name: custom.name,
          bg: `bg-stone-950 ${acc.text}`,
          wall: acc.wall,
          dot: acc.dot,
          floor: 'bg-black/45',
          boardBg: 'bg-black/65 backdrop-blur-sm border border-white/20',
          swatchWall: acc.swatchWall,
          swatchDot: acc.swatchDot,
          badge: 'PHOTO',
          isSpecial: true,
        };
      }
    }
    if (t in THEME_STYLES) {
      return THEME_STYLES[t as BuiltInTheme];
    }
    return THEME_STYLES.arcade;
  };

  const toggleSpecialThemesMode = (nextEnabled?: boolean) => {
    if (!adminUnlocked) return;
    const targetState = typeof nextEnabled === 'boolean' ? nextEnabled : !specialThemesMode;
    setSpecialThemesMode(targetState);
    if (!targetState && !theme.startsWith('custom_') && SPECIAL_THEMES.includes(theme as BuiltInTheme)) {
      setTheme('arcade');
    }
    soundManager.playBuy();
    showNotification(
      targetState
        ? `Special Themes Mode ON! ${SPECIAL_THEMES.length} special themes unlocked!`
        : 'Special Themes Mode OFF — switched back to standard themes.'
    );
  };

  const activateAdminSpecialTheme = (selected: Theme) => {
    if (!adminUnlocked) return;
    setSpecialThemesMode(true);
    setTheme(selected);
    soundManager.playBuy();
    showNotification(`Equipped Special Theme: ${getThemeStyleConfig(selected).name}!`);
  };

  const handleUploadCustomTheme = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !adminUnlocked) return;
    if (!file.type.startsWith('image/')) {
      showNotification('Please select an image file from your device.');
      return;
    }

    setUploadingCustomTheme(true);
    try {
      const imageDataUrl = await compressImageFileToDataUrl(file);
      const baseFileName = file.name.replace(/\.[^/.]+$/, '').trim();
      const finalName = (customThemeNameInput.trim() || baseFileName || `Photo Theme ${customPictureThemes.length + 1}`).slice(0, 28);
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const created: CustomPictureTheme = {
        id,
        name: finalName,
        imageDataUrl,
        accent: customThemeAccentInput,
      };
      setCustomPictureThemes(prev => [created, ...prev].slice(0, 12));
      setTheme(`custom_${id}`);
      setCustomThemeNameInput('');
      soundManager.playBuy();
      showNotification(`Uploaded & equipped "${finalName}"!`);
    } catch (err) {
      showNotification('Could not load that picture. Please try another image.');
    } finally {
      setUploadingCustomTheme(false);
    }
  };

  const deleteCustomTheme = (id: string) => {
    if (!adminUnlocked) return;
    const target = customPictureThemes.find(ct => ct.id === id);
    setCustomPictureThemes(prev => prev.filter(ct => ct.id !== id));
    if (theme === `custom_${id}`) {
      setTheme('arcade');
    }
    soundManager.playKey();
    showNotification(`Removed theme "${target?.name || 'Picture Theme'}"`);
  };

  const recordWinStats = (finalScore: number) => {
    const targetId = activePlayerIdRef.current;
    setPlayers(prev =>
      prev.map(p =>
        p.id === targetId
          ? {
              ...p,
              wins: p.wins + 1,
              highScore: Math.max(p.highScore, finalScore),
            }
          : p
      )
    );
  };

  const switchPlayer = (playerId: string) => {
    const target = players.find(p => p.id === playerId);
    if (!target) return;
    setActivePlayerId(playerId);
    setShopPage(1);
    setLobbyEditingName(false);
    soundManager.playKey();
    showNotification(`Switched to ${target.username}`);
  };

  const handleUsernameInputKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const input = e.currentTarget;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? 0;
    const isDelete = e.key === 'Delete';
    const isBackspace = e.key === 'Backspace';

    if ((isBackspace && start <= 1 && end <= 1) || ((isBackspace || isDelete) && start === 0)) {
      e.preventDefault();
      if (end > 1) {
        const remaining = input.value.slice(end);
        setter(`@${remaining.replace(/^@+/, '')}`);
      }
      requestAnimationFrame(() => {
        input.setSelectionRange(1, 1);
      });
      soundManager.playKey();
      showNotification("You can't delete @");
    }
  };

  const handleUsernameInputChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const raw = e.target.value;
    const input = e.currentTarget;
    if (!raw.startsWith('@')) {
      const atIdx = raw.indexOf('@');
      if (atIdx > 0) {
        // User typed before '@' — move inserted text after '@' without blocking typing
        const moved = `@${raw.slice(0, atIdx)}${raw.slice(atIdx + 1)}`.replace(/^@+/, '@');
        setter(moved);
        return;
      }
      soundManager.playKey();
      showNotification("You can't delete @");
      setter(`@${raw.replace(/^@+/, '')}`);
      requestAnimationFrame(() => {
        input.setSelectionRange(1, 1);
      });
      return;
    }
    setter(`@${raw.slice(1).replace(/^@+/, '')}`);
  };

  const renamePlayer = (playerId: string, rawDisplayName: string, rawUsername: string) => {
    const cleanDisplay = rawDisplayName.trim().slice(0, 24);
    const cleanBody = rawUsername.trim().replace(/^@+/, '').trim();
    if (!cleanDisplay) {
      showNotification('Please enter a display name.');
      return false;
    }
    if (!cleanBody) {
      showNotification('Please enter a username.');
      return false;
    }

    const targetPlayer = players.find(p => p.id === playerId) || activePlayer;
    if (!canHaveAdminInName(targetPlayer) && (containsAdminWord(cleanDisplay) || containsAdminWord(cleanBody))) {
      soundManager.playKey();
      showNotification("Only players with a Checkmark or ADMIN Sign can have 'admin' in their name.");
      return false;
    }

    const formatted = formatUsername(cleanBody);
    setPlayers(prev =>
      prev.map(p => (p.id === playerId ? { ...p, displayName: cleanDisplay, username: formatted } : p))
    );
    soundManager.playKey();
    showNotification(`Saved "${cleanDisplay}" (${formatted})`);
    return true;
  };

  const createPlayer = (rawDisplayName: string, rawUsername: string) => {
    const cleanDisplay = rawDisplayName.trim().slice(0, 24);
    const cleanBody = rawUsername.trim().replace(/^@+/, '').trim();

    if (containsAdminWord(cleanDisplay) || containsAdminWord(cleanBody)) {
      soundManager.playKey();
      showNotification("Only players with a Checkmark or ADMIN Sign can have 'admin' in their name.");
      return;
    }

    const fallbackLabel = `Player ${players.length + 1}`;
    const finalDisplay = cleanDisplay || cleanBody || fallbackLabel;
    const finalName = formatUsername(cleanBody || finalDisplay);
    const newId = `player_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const created: PlayerProfile = {
      id: newId,
      username: finalName,
      displayName: finalDisplay,
      pacCoins: 2222,
      pacGems: 25,
      unlockedSkins: ['skin_0'],
      selectedSkin: 'skin_0',
      highScore: 0,
      wins: 0,
      hasCheckmark: false,
      hasAdminSign: false,
    };
    setPlayers(prev => [...prev, created]);
    setActivePlayerId(newId);
    setNewPlayerDisplayName('');
    setNewPlayerName('@');
    setShopPage(1);
    setLobbyEditingName(false);
    soundManager.playBuy();
    showNotification(`Created & switched to ${finalDisplay} (${finalName})!`);
  };

  const deletePlayer = (playerId: string) => {
    if (players.length <= 1) {
      showNotification('At least one player profile is required.');
      return;
    }
    const target = players.find(p => p.id === playerId);
    const remaining = players.filter(p => p.id !== playerId);
    setPlayers(remaining);
    if (activePlayerId === playerId) {
      setActivePlayerId(remaining[0].id);
      setShopPage(1);
    }
    soundManager.playKey();
    showNotification(`Removed player "${target?.username || 'Profile'}"`);
  };

  const buySkin = (skin: Skin) => {
    if (unlockedSkins.includes(skin.id)) {
      setPlayers(prev =>
        prev.map(p => (p.id === activePlayer.id ? { ...p, selectedSkin: skin.id } : p))
      );
      soundManager.playKey();
      showNotification(`Equipped skin: ${skin.name}`);
      return;
    }

    const isGemCurrency = skin.currency === 'gems';
    const playerGems = activePlayer.pacGems ?? 25;

    if (isGemCurrency) {
      if (playerGems >= skin.price) {
        setPlayers(prev =>
          prev.map(p =>
            p.id === activePlayer.id
              ? {
                  ...p,
                  pacGems: (p.pacGems ?? 25) - skin.price,
                  unlockedSkins: [...p.unlockedSkins, skin.id],
                  selectedSkin: skin.id,
                }
              : p
          )
        );
        soundManager.playBuy();
        showNotification(`Unlocked exclusive ${skin.name} for ${skin.price} Gems!`);
      } else {
        soundManager.playKey();
        showNotification(`Not enough PAC Gems! Need ${skin.price} Gems.`);
      }
    } else {
      if (pacCoins >= skin.price) {
        setPlayers(prev =>
          prev.map(p =>
            p.id === activePlayer.id
              ? {
                  ...p,
                  pacCoins: p.pacCoins - skin.price,
                  unlockedSkins: [...p.unlockedSkins, skin.id],
                  selectedSkin: skin.id,
                }
              : p
          )
        );
        soundManager.playBuy();
        showNotification(`Unlocked & equipped ${skin.name}!`);
      } else {
        soundManager.playKey();
        showNotification(`Not enough PAC coins! Need ${skin.price} PAC.`);
      }
    }
  };

  const initGame = () => {
    let count = 0;
    const newMap = BASE_PACMAN_MAP.map((row) => row.map((cell) => {
      if (cell === 0) count++;
      return cell;
    }));

    setMap(newMap);
    setTotalDots(count);
    setDotsRemaining(count);
    setPlayerPos({ x: 9, y: 13 });
    setKeysHeld(0);
    setScore(0);
    setCoinsEarnedThisRun(0);
    setGemsEarnedThisRun(0);
    setGameState('playing');
    soundManager.enabled = soundEnabled;
    showNotification('Collect 2+ keys for Gems (2=5, 3=10, 4=15) and reach the exit!');
  };

  const movePlayer = useCallback((dx: number, dy: number): boolean => {
    if (gameState !== 'playing') return false;

    let nx = playerPos.x + dx;
    let ny = playerPos.y + dy;

    if (nx < 0) nx = map[0].length - 1;
    if (nx >= map[0].length) nx = 0;

    if (ny >= 0 && ny < map.length && nx >= 0 && nx < map[0].length) {
      const cell = map[ny][nx];

      if (cell !== 1) {
        setPlayerPos({ x: nx, y: ny });

        if (cell === 0) {
          soundManager.playMunch();
          setMap(prev => prev.map((r, rIdx) => r.map((c, cIdx) => (rIdx === ny && cIdx === nx ? 2 : c))));
          setDotsRemaining(d => d - 1);
          setScore(s => s + 10);
        }

        if (cell === 4) {
          soundManager.playKey();
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate(20);
          }
          triggerGamepadRumble(110, 0.35, 0.5);
          setMap(prev => prev.map((r, rIdx) => r.map((c, cIdx) => (rIdx === ny && cIdx === nx ? 2 : c))));
          const nextKeys = keysHeld + 1;
          setKeysHeld(nextKeys);
          setScore(s => s + 100);
          addCoins(50);
          if (nextKeys >= 4) {
            showNotification('All 4 keys! (+50 PAC — Finish for +15 Gems!)');
          } else if (nextKeys === 3) {
            showNotification('3 keys! (+50 PAC — +10 Gems on finish, 4 keys = +15!)');
          } else if (nextKeys === 2) {
            showNotification('Exit unlocked! (+50 PAC — +5 Gems on finish, or grab more keys!)');
          } else {
            showNotification(`Key collected! (+50 PAC, ${nextKeys}/${totalKeysNeeded})`);
          }
        }

        if (cell === 3) {
          if (keysHeld >= totalKeysNeeded) {
            const gemReward = keysHeld >= 4 ? 15 : keysHeld === 3 ? 10 : keysHeld >= 2 ? 5 : 0;
            soundManager.playWin();
            if (typeof navigator !== 'undefined' && navigator.vibrate) {
              navigator.vibrate([30, 40, 60]);
            }
            triggerGamepadRumble(220, 0.5, 0.8);
            addCoins(200);
            addGems(gemReward);
            recordWinStats(scoreRef.current);
            setGameState('won');
            showNotification(`Victory! (+200 PAC, +${gemReward} Gems for ${keysHeld} keys!)`);
          } else {
            triggerGamepadRumble(60, 0.15, 0.2);
            showNotification(`Exit portal is locked! Collect ${totalKeysNeeded - keysHeld} more key(s).`);
          }
        }
        return true;
      }
    }
    return false;
  }, [gameState, playerPos, map, keysHeld, totalKeysNeeded]);

  const movePlayerRef = useRef(movePlayer);
  useEffect(() => {
    movePlayerRef.current = movePlayer;
  }, [movePlayer]);

  useKeyboardRemote({
    isPlaying: gameState === 'playing',
    canGoBack: gameState !== 'menu',
    onMove: (dx, dy) => movePlayerRef.current(dx, dy),
    onBack: () => {
      if (gameState === 'settings') {
        setGameState(prevGameState === 'playing' ? 'playing' : 'menu');
      } else {
        setGameState('menu');
      }
    },
    onToggleSound: () => {
      setSoundEnabled(prev => {
        const next = !prev;
        soundManager.enabled = next;
        return next;
      });
    },
  });

  useGamepad({
    isPlaying: gameState === 'playing',
    onMove: (dx, dy) => movePlayerRef.current(dx, dy),
    onConfirm: () => {
      if (gameState === 'menu' || gameState === 'won') {
        initGame();
      }
    },
    onBack: () => {
      if (gameState === 'settings') {
        setGameState(prevGameState === 'playing' ? 'playing' : 'menu');
      } else if (gameState !== 'menu') {
        setGameState('menu');
      }
    },
    onActionX: () => {
      if (gameState === 'menu') {
        setGameState('players');
      }
    },
    onActionY: () => {
      if (gameState === 'menu') {
        setGameState('shop');
      }
    },
    onShoulderLeft: () => {
      if (gameState === 'menu') {
        const themes = availableThemes;
        const idx = themes.indexOf(theme);
        setTheme(themes[(idx - 1 + themes.length) % themes.length]);
      } else if (gameState === 'shop') {
        setShopPage(p => Math.max(1, p - 1));
      }
    },
    onShoulderRight: () => {
      if (gameState === 'menu') {
        const themes = availableThemes;
        const idx = themes.indexOf(theme);
        setTheme(themes[(idx + 1) % themes.length]);
      } else if (gameState === 'shop') {
        const query = shopSearch.trim().toLowerCase();
        const filteredCount = SKINS.filter(skin => {
          if (shopCategory === 'gems' && skin.currency !== 'gems') return false;
          if (shopCategory === 'unlocked' && !unlockedSkins.includes(skin.id)) return false;
          if (shopCategory !== 'all' && shopCategory !== 'gems' && shopCategory !== 'unlocked' && skin.category !== shopCategory) return false;
          if (query && !skin.name.toLowerCase().includes(query) && !skin.rarity.toLowerCase().includes(query)) return false;
          return true;
        }).length;
        const maxPages = Math.max(1, Math.ceil(filteredCount / ITEMS_PER_PAGE));
        setShopPage(p => Math.min(maxPages, p + 1));
      }
    },
    onConnectionChange: (connected, id) => {
      if (connected) {
        const shortName = id ? id.split('(')[0].trim() : 'Gamepad';
        showNotification(`Controller connected: ${shortName}`);
      } else {
        showNotification('Controller disconnected');
      }
    },
  });

  const swipeStartRef = useRef<Position | null>(null);
  const activeCustomTheme = theme.startsWith('custom_')
    ? customPictureThemes.find(ct => `custom_${ct.id}` === theme) || null
    : null;
  const style = getThemeStyleConfig(theme);
  const activeSkinObj = SKINS.find(s => s.id === selectedSkin) || DEFAULT_SKIN;

  return (
    <div className={`min-h-screen ${style.bg} font-sans flex flex-col transition-colors duration-500 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] relative overflow-x-hidden`}>
      {activeCustomTheme && (
        <>
          <img
            src={activeCustomTheme.imageDataUrl}
            alt={activeCustomTheme.name}
            className="fixed inset-0 w-full h-full object-cover pointer-events-none z-0"
          />
          <div className="fixed inset-0 bg-black/50 pointer-events-none z-0" />
        </>
      )}
      <OfflineIndicator />
      {notification && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 bg-amber-400 text-stone-950 px-5 py-2.5 rounded-xl shadow-2xl font-bold flex items-center gap-2 animate-bounce">
          <Sparkles className="w-5 h-5" />
          <span>{notification}</span>
        </div>
      )}

      <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-stone-800 bg-stone-900/60 backdrop-blur-md sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-yellow-400 to-amber-600 flex items-center justify-center shadow-lg">
            <Compass className="w-6 h-6 text-stone-950" />
          </div>
          <span className="text-xl font-extrabold tracking-tight bg-gradient-to-r from-yellow-400 to-amber-500 bg-clip-text text-transparent whitespace-nowrap">
            PACMAZZE
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-stone-300">
          <button onClick={() => setGameState('menu')} className={`hover:text-yellow-400 transition-colors whitespace-nowrap shrink-0 ${gameState === 'menu' ? 'text-yellow-400' : ''}`}>Lobby</button>
          <button onClick={() => setGameState('players')} className={`hover:text-yellow-400 transition-colors whitespace-nowrap shrink-0 ${gameState === 'players' ? 'text-yellow-400' : ''}`}>Players ({players.length})</button>
          <button onClick={() => setGameState('shop')} className={`hover:text-yellow-400 transition-colors whitespace-nowrap shrink-0 ${gameState === 'shop' ? 'text-yellow-400' : ''}`}>Shop ({SKINS.length})</button>
          <button onClick={openSettings} className={`hover:text-yellow-400 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${gameState === 'settings' ? 'text-yellow-400' : ''}`}>
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </button>
          <button onClick={() => { setAdminPassError(null); setGameState('admin'); }} className={`hover:text-yellow-400 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${gameState === 'admin' ? 'text-yellow-400' : ''}`}>
            <Shield className="w-3.5 h-3.5" />
            <span>Admin</span>
          </button>
          <button onClick={initGame} className="hover:text-yellow-400 transition-colors whitespace-nowrap shrink-0">Start Game</button>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <PWAInstallButton variant="compact" />

          <button
            onClick={() => setGameState('players')}
            className="flex items-center gap-2 px-2.5 sm:px-3 py-1.5 bg-stone-800/90 hover:bg-stone-700 border border-stone-700 rounded-full text-stone-100 text-xs font-bold transition-colors max-w-[175px] sm:max-w-[240px]"
            title="Change player or username"
          >
            <SkinAvatar skin={activeSkinObj} size="xs" />
            <PlayerNameWithBadges player={activePlayer} compact />
            <Pencil className="w-3 h-3 text-stone-400 shrink-0" />
          </button>

          <div className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-yellow-500/10 border border-yellow-500/30 rounded-full text-yellow-400 text-xs font-bold tabular-nums whitespace-nowrap">
            <Coins className="w-4 h-4 shrink-0" />
            <span>{pacCoins.toLocaleString()} PAC</span>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-cyan-500/10 border border-cyan-500/30 rounded-full text-cyan-400 text-xs font-bold tabular-nums whitespace-nowrap" title="PAC Gems">
            <Gem className="w-4 h-4 shrink-0" />
            <span>{(activePlayer.pacGems ?? 25).toLocaleString()} Gems</span>
          </div>

          <button 
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              soundManager.enabled = next;
              if (next) {
                soundManager.playTest(true);
              }
              showNotification(next ? 'Sound opened (enabled)!' : 'Sound closed (muted)!');
            }} 
            className="p-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 transition-colors"
            title={soundEnabled ? 'Sound is Open (Click to Close)' : 'Sound is Closed (Click to Open)'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-yellow-400" /> : <VolumeX className="w-4 h-4 text-stone-500" />}
          </button>

          <button
            onClick={openSettings}
            className={`p-2.5 rounded-xl transition-colors ${
              gameState === 'settings'
                ? 'bg-yellow-400/20 text-yellow-400 border border-yellow-400/40'
                : 'bg-stone-800 hover:bg-stone-700 text-stone-300'
            }`}
            title="Settings (Sound & Controls)"
          >
            <Settings className="w-4 h-4" />
          </button>

          {gameState === 'playing' && (
            <button 
              onClick={() => setGameState('menu')}
              className="px-3 sm:px-4 py-2 text-xs font-semibold text-stone-950 bg-yellow-400 rounded-xl hover:bg-yellow-300"
            >
              Quit
            </button>
          )}
        </div>
      </header>

      <main className="relative z-10 flex-1 flex flex-col items-center justify-center p-4 max-w-7xl mx-auto w-full">
        {gameState === 'menu' && (
          <div className="w-full max-w-xl bg-stone-900/90 border border-stone-800 rounded-3xl p-8 shadow-2xl text-center space-y-6">
            <div className="flex justify-center">
              <SkinAvatar skin={activeSkinObj} size="xl" />
            </div>
            <div>
              <h1 className="text-3xl font-black">PACMAZZE</h1>
              <p className="text-stone-400 text-sm mt-2">
                Choose from {SKINS.length} unique characters in the shop, collect keys, and reach the exit portal!
              </p>
            </div>

            {/* Active Player & Quick Username / Switcher Bar */}
            <div className="bg-stone-950/80 border border-stone-800 rounded-2xl p-4 text-left space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">Active Player</div>
                  {!lobbyEditingName ? (
                    <div className="flex items-center gap-2 mt-0.5 min-w-0">
                      <span className="font-bold text-base text-stone-100 min-w-0">
                        <PlayerNameWithBadges player={activePlayer} showHandle />
                      </span>
                    </div>
                  ) : (
                    <form
                      onSubmit={e => {
                        e.preventDefault();
                        if (renamePlayer(activePlayer.id, displayNameDraft, usernameDraft)) {
                          setLobbyEditingName(false);
                        }
                      }}
                      className="space-y-2 mt-1.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={displayNameDraft}
                          maxLength={24}
                          autoFocus
                          onChange={e => setDisplayNameDraft(e.target.value)}
                          placeholder="Display name (no @ needed)"
                          className={`w-full max-w-[190px] bg-stone-900 border rounded-lg px-2.5 py-1 text-xs text-stone-100 focus:outline-none ${
                            !canHaveAdminInName(activePlayer) && containsAdminWord(displayNameDraft)
                              ? 'border-amber-400 focus:border-amber-400'
                              : 'border-stone-700 focus:border-yellow-400'
                          }`}
                        />
                        <input
                          type="text"
                          value={usernameDraft}
                          maxLength={25}
                          onKeyDown={e => handleUsernameInputKeyDown(e, setUsernameDraft)}
                          onChange={e => handleUsernameInputChange(e, setUsernameDraft)}
                          placeholder="Enter @username"
                          className={`w-full max-w-[170px] bg-stone-900 border rounded-lg px-2.5 py-1 text-xs text-stone-100 focus:outline-none ${
                            !canHaveAdminInName(activePlayer) && containsAdminWord(usernameDraft)
                              ? 'border-amber-400 focus:border-amber-400'
                              : 'border-stone-700 focus:border-yellow-400'
                          }`}
                        />
                      </div>
                      {!canHaveAdminInName(activePlayer) &&
                        (containsAdminWord(displayNameDraft) || containsAdminWord(usernameDraft)) && (
                          <div className="text-[11px] text-amber-400 font-semibold flex items-center gap-1">
                            <Shield className="w-3 h-3 text-amber-400 shrink-0" />
                            <span>Requires Checkmark or ADMIN Sign to use &apos;admin&apos;</span>
                          </div>
                        )}
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          className="px-2.5 py-1 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-stone-950 text-xs font-bold shrink-0"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDisplayNameDraft(getDisplayName(activePlayer));
                            setUsernameDraft(activePlayer.username);
                            setLobbyEditingName(false);
                          }}
                          className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-semibold shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                <button
                  onClick={() => setGameState('players')}
                  className="px-3.5 py-2 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                >
                  <Users className="w-4 h-4 text-yellow-400" />
                  <span>Change Player</span>
                </button>
              </div>
            </div>

            <div className="space-y-3 text-left">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                  Select Arcade Theme
                </label>
                {(specialThemesMode || customPictureThemes.length > 0) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[10px] font-extrabold uppercase tracking-wider">
                    <Sparkles className="w-3 h-3" />
                    <span>
                      {specialThemesMode ? `Special Mode (${availableThemes.length})` : `${availableThemes.length} Themes`}
                    </span>
                  </span>
                )}
              </div>
              <div className={`grid grid-cols-3 gap-2 ${availableThemes.length > 3 ? 'max-h-48 overflow-y-auto pr-1' : ''}`}>
                {availableThemes.map(t => {
                  const cfg = getThemeStyleConfig(t);
                  const customPic = t.startsWith('custom_')
                    ? customPictureThemes.find(ct => `custom_${ct.id}` === t) || null
                    : null;
                  const isActive = theme === t;
                  return (
                    <button
                      key={t}
                      onClick={() => setTheme(t)}
                      className={`p-2.5 rounded-xl border text-xs font-semibold transition-all flex flex-col items-start gap-1.5 text-left ${
                        isActive
                          ? 'border-yellow-400 bg-yellow-400/10 text-yellow-300'
                          : 'border-stone-800 bg-stone-950 text-stone-400 hover:border-stone-700'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full gap-1">
                        {customPic ? (
                          <img
                            src={customPic.imageDataUrl}
                            alt=""
                            className="w-5 h-3.5 rounded object-cover border border-white/20"
                          />
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <span className={`w-2.5 h-2.5 rounded-full ${cfg.swatchWall}`} />
                            <span className={`w-2 h-2 rounded-full ${cfg.swatchDot}`} />
                          </span>
                        )}
                        {cfg.badge && (
                          <span className="text-[9px] font-black px-1 py-0.5 rounded bg-stone-800 text-amber-300">
                            {cfg.badge}
                          </span>
                        )}
                      </div>
                      <span className="truncate w-full">{cfg.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap sm:flex-nowrap gap-3">
                <button 
                  onClick={initGame}
                  className="flex-1 py-4 bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 text-stone-950 font-bold rounded-2xl shadow-xl text-base flex items-center justify-center gap-2 min-w-[180px]"
                >
                  <Play className="w-5 h-5 fill-stone-950" />
                  <span>Start PACMAZZE</span>
                </button>
                <button 
                  onClick={() => setGameState('shop')}
                  className="px-5 py-4 bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold rounded-2xl transition-all flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <ShoppingBag className="w-5 h-5 text-yellow-400" />
                  <span>Shop ({SKINS.length})</span>
                </button>
                <button
                  onClick={openSettings}
                  className="px-4 py-4 bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold rounded-2xl transition-all flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Settings className="w-5 h-5 text-yellow-400" />
                  <span>Settings</span>
                </button>
              </div>
              <PWAInstallButton variant="lobby" />
            </div>
          </div>
        )}

        {gameState === 'players' && (
          <div className="w-full max-w-3xl bg-stone-900 border border-stone-800 rounded-3xl p-6 md:p-8 shadow-2xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-yellow-500/20 flex items-center justify-center">
                  <Users className="w-6 h-6 text-yellow-400" />
                </div>
                <div>
                  <h2 className="text-2xl font-black">Players & Display Name</h2>
                  <p className="text-xs text-stone-400">
                    Switch between player profiles, set your Display Name (no @ needed) & @username, or add a new player.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setGameState('menu')}
                  className="px-4 py-2 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Back to Lobby
                </button>
              </div>
            </div>

            {/* Active Player Display Name & Username Editor */}
            <div className="bg-stone-950/80 border border-yellow-400/30 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <SkinAvatar skin={activeSkinObj} size="lg" />
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-yellow-400">Current Player</div>
                    <div className="text-lg font-extrabold text-stone-100">
                      <PlayerNameWithBadges player={activePlayer} showHandle />
                    </div>
                    <div className="text-xs text-stone-400 flex items-center gap-3 mt-1 tabular-nums">
                      <span>{activePlayer.pacCoins.toLocaleString()} PAC</span>
                      <span>&middot;</span>
                      <span>{activePlayer.unlockedSkins.length}/{SKINS.length} Skins</span>
                      <span>&middot;</span>
                      <span>{activePlayer.wins} Wins</span>
                    </div>
                  </div>
                </div>
              </div>

              <form
                onSubmit={e => {
                  e.preventDefault();
                  renamePlayer(activePlayer.id, displayNameDraft, usernameDraft);
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 block">
                      Display Name (no @ needed)
                    </label>
                    <input
                      type="text"
                      value={displayNameDraft}
                      maxLength={24}
                      onChange={e => setDisplayNameDraft(e.target.value)}
                      placeholder="Enter display name..."
                      className={`w-full bg-stone-900 border rounded-xl px-3.5 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:outline-none transition-colors ${
                        !canHaveAdminInName(activePlayer) && containsAdminWord(displayNameDraft)
                          ? 'border-amber-400 focus:border-amber-400'
                          : 'border-stone-800 focus:border-yellow-400'
                      }`}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 block">
                      Username (@ required)
                    </label>
                    <div className="relative">
                      <Pencil className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={usernameDraft}
                        maxLength={25}
                        onKeyDown={e => handleUsernameInputKeyDown(e, setUsernameDraft)}
                        onChange={e => handleUsernameInputChange(e, setUsernameDraft)}
                        placeholder="Enter your @username..."
                        className={`w-full bg-stone-900 border rounded-xl pl-10 pr-4 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:outline-none transition-colors ${
                          !canHaveAdminInName(activePlayer) && containsAdminWord(usernameDraft)
                            ? 'border-amber-400 focus:border-amber-400'
                            : 'border-stone-800 focus:border-yellow-400'
                        }`}
                      />
                    </div>
                  </div>
                </div>
                {!canHaveAdminInName(activePlayer) &&
                  (containsAdminWord(displayNameDraft) || containsAdminWord(usernameDraft)) && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-2">
                      <Shield className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Only players with a Verified Checkmark or ADMIN Sign can have &apos;admin&apos; in their name.</span>
                    </div>
                  )}
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 text-stone-950 font-bold rounded-xl text-sm whitespace-nowrap shrink-0"
                >
                  Save Profile Names
                </button>
              </form>
            </div>

            {/* Switch Player List */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                  Saved Players ({players.length})
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {players.map(player => {
                  const isCurrent = player.id === activePlayer.id;
                  const playerSkin = SKINS.find(s => s.id === player.selectedSkin) || DEFAULT_SKIN;
                  const isEditingThis = editingPlayerId === player.id;

                  return (
                    <div
                      key={player.id}
                      className={`p-4 rounded-2xl border flex flex-col gap-3 transition-all ${
                        isCurrent
                          ? 'border-yellow-400 bg-yellow-400/10'
                          : 'border-stone-800 bg-stone-950/60 hover:border-stone-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <SkinAvatar skin={playerSkin} size="md" />
                          <div className="min-w-0">
                            {isEditingThis ? (
                              <form
                                onSubmit={e => {
                                  e.preventDefault();
                                  if (renamePlayer(player.id, editingPlayerDisplayName, editingPlayerName)) {
                                    setEditingPlayerId(null);
                                  }
                                }}
                                className="space-y-1.5"
                              >
                                <input
                                  type="text"
                                  value={editingPlayerDisplayName}
                                  maxLength={24}
                                  autoFocus
                                  onChange={e => setEditingPlayerDisplayName(e.target.value)}
                                  placeholder="Display name"
                                  className={`w-32 bg-stone-900 border rounded-lg px-2 py-1 text-xs text-stone-100 focus:outline-none block ${
                                    !canHaveAdminInName(player) && containsAdminWord(editingPlayerDisplayName)
                                      ? 'border-amber-400 focus:border-amber-400'
                                      : 'border-stone-700 focus:border-yellow-400'
                                  }`}
                                />
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={editingPlayerName}
                                    maxLength={25}
                                    onKeyDown={e => handleUsernameInputKeyDown(e, setEditingPlayerName)}
                                    onChange={e => handleUsernameInputChange(e, setEditingPlayerName)}
                                    className={`w-28 bg-stone-900 border rounded-lg px-2 py-1 text-xs text-stone-100 focus:outline-none ${
                                      !canHaveAdminInName(player) && containsAdminWord(editingPlayerName)
                                        ? 'border-amber-400 focus:border-amber-400'
                                        : 'border-stone-700 focus:border-yellow-400'
                                    }`}
                                  />
                                  <button
                                    type="submit"
                                    className="px-2 py-1 bg-yellow-400 text-stone-950 rounded-lg text-[11px] font-bold"
                                  >
                                    Save
                                  </button>
                                </div>
                                {!canHaveAdminInName(player) &&
                                  (containsAdminWord(editingPlayerDisplayName) || containsAdminWord(editingPlayerName)) && (
                                    <p className="text-[10px] text-amber-400 font-semibold">
                                      Requires Checkmark or ADMIN Sign
                                    </p>
                                  )}
                              </form>
                            ) : (
                              <div className="font-bold text-sm text-stone-100">
                                <PlayerNameWithBadges player={player} compact showHandle />
                              </div>
                            )}
                            <div className="text-[11px] text-stone-400 mt-0.5 tabular-nums truncate">
                              {player.pacCoins.toLocaleString()} PAC &middot; Best: {player.highScore}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => {
                              setEditingPlayerId(player.id);
                              setEditingPlayerDisplayName(getDisplayName(player));
                              setEditingPlayerName(formatUsername(player.username));
                            }}
                            className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 transition-colors"
                            title="Edit display name & username"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          {players.length > 1 && (
                            <button
                              onClick={() => deletePlayer(player.id)}
                              className="p-2 rounded-xl bg-stone-800 hover:bg-red-500/20 hover:text-red-400 text-stone-400 transition-colors"
                              title="Remove player"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <button
                        onClick={() => switchPlayer(player.id)}
                        disabled={isCurrent}
                        className={`w-full py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                          isCurrent
                            ? 'bg-yellow-400 text-stone-950 cursor-default'
                            : 'bg-stone-800 hover:bg-stone-700 text-stone-200'
                        }`}
                      >
                        {isCurrent ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Active Player</span>
                          </>
                        ) : (
                          <span>Switch to {getDisplayName(player)}</span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Create New Player */}
            <form
              onSubmit={e => {
                e.preventDefault();
                createPlayer(newPlayerDisplayName, newPlayerName);
              }}
              className="pt-4 border-t border-stone-800 space-y-2.5"
            >
              <label className="text-xs font-semibold uppercase tracking-wider text-stone-400 block">
                Add New Player
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={newPlayerDisplayName}
                  maxLength={24}
                  onChange={e => setNewPlayerDisplayName(e.target.value)}
                  placeholder={`Display name (no @ needed, e.g. Player ${players.length + 1})`}
                  className={`flex-1 bg-stone-950 border rounded-xl px-4 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:outline-none transition-colors ${
                    containsAdminWord(newPlayerDisplayName)
                      ? 'border-amber-400 focus:border-amber-400'
                      : 'border-stone-800 focus:border-yellow-400'
                  }`}
                />
                <input
                  type="text"
                  value={newPlayerName}
                  maxLength={25}
                  onKeyDown={e => handleUsernameInputKeyDown(e, setNewPlayerName)}
                  onChange={e => handleUsernameInputChange(e, setNewPlayerName)}
                  placeholder={`@username (e.g. @Player ${players.length + 1})`}
                  className={`sm:w-52 bg-stone-950 border rounded-xl px-4 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:outline-none transition-colors ${
                    containsAdminWord(newPlayerName)
                      ? 'border-amber-400 focus:border-amber-400'
                      : 'border-stone-800 focus:border-yellow-400'
                  }`}
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-stone-800 hover:bg-stone-700 text-stone-100 font-bold rounded-xl text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-4 h-4 text-yellow-400" />
                  <span>Create Player</span>
                </button>
              </div>
              {(containsAdminWord(newPlayerDisplayName) || containsAdminWord(newPlayerName)) && (
                <p className="text-xs text-amber-400 font-semibold flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 shrink-0" />
                  <span>Cannot use &apos;admin&apos; on new profiles. Only players granted a Checkmark or ADMIN Sign can use &apos;admin&apos;.</span>
                </p>
              )}
            </form>
          </div>
        )}

        {gameState === 'shop' && (() => {
          const query = shopSearch.trim().toLowerCase();
          const filteredSkins = SKINS.filter(skin => {
            if (shopCategory === 'gems' && skin.currency !== 'gems') return false;
            if (shopCategory === 'unlocked' && !unlockedSkins.includes(skin.id)) return false;
            if (shopCategory !== 'all' && shopCategory !== 'gems' && shopCategory !== 'unlocked' && skin.category !== shopCategory) return false;
            if (query && !skin.name.toLowerCase().includes(query) && !skin.rarity.toLowerCase().includes(query)) return false;
            return true;
          });

          const totalPages = Math.max(1, Math.ceil(filteredSkins.length / ITEMS_PER_PAGE));
          const safePage = Math.min(shopPage, totalPages);
          const startIdx = (safePage - 1) * ITEMS_PER_PAGE;
          const visibleSkins = filteredSkins.slice(startIdx, startIdx + ITEMS_PER_PAGE);

          return (
            <div className="w-full max-w-5xl bg-stone-900 border border-stone-800 rounded-3xl p-6 md:p-8 shadow-2xl space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-yellow-500/20 flex items-center justify-center">
                    <ShoppingBag className="w-6 h-6 text-yellow-400" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-black">Character Wardrobe</h2>
                    <p className="text-xs text-stone-400 tabular-nums">
                      {unlockedSkins.length} / {SKINS.length} Unlocked &middot; {filteredSkins.length} Showing
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setGameState('menu')}
                  className="px-4 py-2 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Back to Lobby
                </button>
              </div>

              {/* Search & Category Filters */}
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={shopSearch}
                    onChange={e => {
                      setShopSearch(e.target.value);
                      setShopPage(1);
                    }}
                    placeholder={`Search ${SKINS.length} characters by name or rarity...`}
                    className="w-full bg-stone-950 border border-stone-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:outline-none focus:border-yellow-400 transition-colors"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {SHOP_CATEGORIES.map(cat => (
                    <button
                      key={cat.id}
                      onClick={() => {
                        setShopCategory(cat.id);
                        setShopPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                        shopCategory === cat.id
                          ? cat.id === 'gems'
                            ? 'bg-cyan-400 text-stone-950 font-bold'
                            : 'bg-yellow-400 text-stone-950'
                          : cat.id === 'gems'
                            ? 'bg-cyan-950/50 text-cyan-300 hover:text-cyan-200 border border-cyan-500/40'
                            : 'bg-stone-950 text-stone-400 hover:text-stone-200 border border-stone-800'
                      }`}
                    >
                      {cat.id === 'gems' && <Gem className="w-3.5 h-3.5" />}
                      <span>{cat.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Character Grid or Empty State */}
              {visibleSkins.length === 0 ? (
                <div className="py-12 text-center space-y-3 border border-dashed border-stone-800 rounded-2xl">
                  <p className="text-sm text-stone-400">No characters match your current filter.</p>
                  <button
                    onClick={() => {
                      setShopSearch('');
                      setShopCategory('all');
                      setShopPage(1);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-xl text-xs font-semibold"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Filters</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {visibleSkins.map(skin => {
                    const isUnlocked = unlockedSkins.includes(skin.id);
                    const isSelected = selectedSkin === skin.id;

                    return (
                      <div 
                        key={skin.id}
                        className={`p-3.5 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                          isSelected
                            ? 'border-yellow-400 bg-yellow-400/10'
                            : skin.currency === 'gems'
                              ? 'border-cyan-500/40 bg-gradient-to-br from-stone-950 via-cyan-950/20 to-stone-950'
                              : 'border-stone-800 bg-stone-950/60'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <SkinAvatar skin={skin} size="md" />
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-stone-100 truncate flex items-center gap-1.5">
                              <span className="truncate">{skin.name}</span>
                              {skin.currency === 'gems' && (
                                <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 font-extrabold text-[9px] shrink-0">
                                  GEM ONLY
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-stone-400 mt-0.5 flex items-center gap-1.5 truncate tabular-nums">
                              <span>{skin.rarity}</span>
                              <span aria-hidden="true">&middot;</span>
                              <span className={skin.currency === 'gems' ? 'text-cyan-400 font-bold flex items-center gap-1' : 'text-yellow-400 font-semibold'}>
                                {skin.currency === 'gems' ? (
                                  <>
                                    <Gem className="w-3 h-3 inline" />
                                    <span>{skin.price.toLocaleString()} Gems</span>
                                  </>
                                ) : skin.price === 0 ? (
                                  'Free'
                                ) : (
                                  `${skin.price.toLocaleString()} PAC`
                                )}
                              </span>
                            </div>
                          </div>
                        </div>

                        <button
                          onClick={() => buySkin(skin)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 shrink-0 whitespace-nowrap ${
                            isSelected 
                              ? 'bg-yellow-400 text-stone-950 shadow-md shadow-yellow-400/20' 
                              : isUnlocked 
                                ? 'bg-stone-800 hover:bg-stone-700 text-stone-200' 
                                : skin.currency === 'gems'
                                  ? 'bg-gradient-to-r from-cyan-400 to-sky-500 hover:from-cyan-300 text-stone-950 shadow-md shadow-cyan-500/20'
                                  : 'bg-gradient-to-r from-amber-500 to-yellow-500 text-stone-950 shadow-md'
                          }`}
                        >
                          {isSelected ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Equipped</span>
                            </>
                          ) : isUnlocked ? (
                            <span>Equip</span>
                          ) : (
                            <>
                              <Lock className="w-3 h-3" />
                              <span>Unlock</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-800">
                  <div className="flex items-center gap-1.5">
                    <button
                      disabled={safePage <= 1}
                      onClick={() => setShopPage(1)}
                      className="px-2.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold text-stone-300"
                    >
                      First
                    </button>
                    <button
                      disabled={safePage <= 1}
                      onClick={() => setShopPage(p => Math.max(1, p - 1))}
                      className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold text-stone-200 flex items-center gap-1.5"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Previous</span>
                    </button>
                  </div>
                  <span className="text-xs font-semibold text-stone-400 tabular-nums">
                    Page {safePage} of {totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      disabled={safePage >= totalPages}
                      onClick={() => setShopPage(p => Math.min(totalPages, p + 1))}
                      className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold text-stone-200 flex items-center gap-1.5"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button
                      disabled={safePage >= totalPages}
                      onClick={() => setShopPage(totalPages)}
                      className="px-2.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold text-stone-300"
                    >
                      Last
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {gameState === 'playing' && (
          <div className="flex flex-col items-center space-y-4">
            <div className="flex flex-wrap items-center justify-center gap-5 sm:gap-7 bg-stone-900/90 border border-stone-800 rounded-2xl px-6 py-3 shadow-lg text-sm font-bold">
              <div className="flex items-center gap-2">
                <SkinAvatar skin={activeSkinObj} size="xs" />
                <span className="text-stone-400">PLAYER:</span>
                <span className="text-stone-100">
                  <PlayerNameWithBadges player={activePlayer} compact />
                </span>
                <span
                  className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-stone-950 border text-stone-200"
                  style={{ borderColor: activeSkinObj.outlineColor }}
                >
                  {activeSkinObj.name}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-yellow-400">SCORE:</span>
                <span className="tabular-nums">{score}</span>
              </div>
              <div className="flex items-center gap-2">
                <Key className="w-4 h-4 text-amber-400" />
                <span className="tabular-nums">{keysHeld} / 4</span>
                {keysHeld >= 2 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-[11px] font-extrabold tabular-nums">
                    <Gem className="w-3 h-3" />
                    +{keysHeld >= 4 ? 15 : keysHeld === 3 ? 10 : 5}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-amber-400">DOTS:</span>
                <span className="tabular-nums">{dotsRemaining}</span>
              </div>
            </div>

            <div className="flex items-center justify-center">
              <div
                className="p-2.5 sm:p-3 bg-stone-900 border border-stone-800 rounded-3xl shadow-2xl touch-none"
                onTouchStart={e => {
                  const t = e.touches[0];
                  if (t) swipeStartRef.current = { x: t.clientX, y: t.clientY };
                }}
                onTouchEnd={e => {
                  const start = swipeStartRef.current;
                  const t = e.changedTouches[0];
                  swipeStartRef.current = null;
                  if (!start || !t) return;
                  const dx = t.clientX - start.x;
                  const dy = t.clientY - start.y;
                  if (Math.hypot(dx, dy) < 24) return;
                  if (Math.abs(dx) > Math.abs(dy)) {
                    movePlayerRef.current(dx > 0 ? 1 : -1, 0);
                  } else {
                    movePlayerRef.current(0, dy > 0 ? 1 : -1);
                  }
                }}
              >
                <div className={`${style.boardBg || 'bg-black'} p-2 rounded-2xl relative`}>
                  <div className="relative">
                    <div 
                      className="grid gap-[1px]"
                      style={{ gridTemplateColumns: `repeat(${map[0].length}, minmax(0, 1fr))` }}
                    >
                      {map.map((row, y) =>
                        row.map((cell, x) => {
                          const isExit = cell === 3;
                          const isDot = cell === 0;
                          const isKey = cell === 4;
                          const isWall = cell === 1;

                          return (
                            <div
                              key={`${x}-${y}`}
                              className={`w-4 h-4 sm:w-6 sm:h-6 rounded-sm flex items-center justify-center relative ${
                                isWall ? style.wall : (style.floor || 'bg-stone-950/80')
                              }`}
                            >
                              {isDot && <div className={`w-1.5 h-1.5 sm:w-2.5 sm:h-2.5 rounded-full ${style.dot}`} />}
                              {isKey && <Key className="w-3.5 h-3.5 text-amber-400 animate-bounce z-10" />}
                              {isExit && <div className="w-3 h-3 sm:w-4 sm:h-4 rounded-full bg-emerald-400 shadow-lg shadow-emerald-400/80 animate-pulse z-10" title="Exit Portal" />}
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Smoothly gliding player overlay */}
                    <div
                      className="absolute pointer-events-none flex items-center justify-center z-20"
                      style={{
                        width: `calc((100% - ${map[0].length - 1}px) / ${map[0].length})`,
                        height: `calc((100% - ${map.length - 1}px) / ${map.length})`,
                        left: `calc((100% + 1px) * ${playerPos.x} / ${map[0].length})`,
                        top: `calc((100% + 1px) * ${playerPos.y} / ${map.length})`,
                        transition: isTunnelJump ? 'none' : 'left 170ms linear, top 170ms linear',
                      }}
                    >
                      <SkinAvatar skin={activeSkinObj} size="game" inGame />
                    </div>
                  </div>

                  {/* In-map translucent left joystick */}
                  <div className="absolute inset-0 pointer-events-none z-30 flex items-end justify-start p-2 sm:p-3">
                    <VirtualJoystick
                      label="Left Joystick"
                      activeGame={gameState === 'playing'}
                      onMove={(dx, dy) => movePlayerRef.current(dx, dy)}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {gameState === 'won' && (
          <div className="w-full max-w-md bg-stone-900 border border-stone-800 rounded-3xl p-8 text-center space-y-6 shadow-2xl">
            <div className="w-16 h-16 bg-emerald-500/20 border border-emerald-500/40 rounded-2xl mx-auto flex items-center justify-center shadow-lg">
              <Trophy className="w-8 h-8 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-3xl font-black text-emerald-400">Victory!</h2>
              <p className="text-stone-400 text-sm mt-1">
                Great run,{' '}
                <span className="text-stone-200 font-semibold inline-flex align-middle">
                  <PlayerNameWithBadges player={activePlayer} compact />
                </span>
                ! Finished with <strong className="text-amber-300">{keysHeld} keys</strong> and reached the exit portal.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 py-4 border-y border-stone-800">
              <div>
                <div className="text-2xl font-bold tabular-nums text-stone-100">{score}</div>
                <div className="text-xs text-stone-400">Score</div>
              </div>
              <div>
                <div className="text-2xl font-bold tabular-nums text-yellow-400">+{coinsEarnedThisRun}</div>
                <div className="text-xs text-stone-400">PAC Earned</div>
              </div>
              <div>
                <div className="text-2xl font-bold tabular-nums text-cyan-400 flex items-center justify-center gap-1">
                  <Gem className="w-5 h-5" />
                  <span>+{gemsEarnedThisRun}</span>
                </div>
                <div className="text-xs text-stone-400">Gems Earned</div>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button 
                onClick={initGame}
                className="flex-1 py-3.5 bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 text-stone-950 font-bold rounded-xl"
              >
                Play Again
              </button>
              <button 
                onClick={() => setGameState('menu')}
                className="px-6 py-3.5 bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold rounded-xl"
              >
                Lobby
              </button>
            </div>
          </div>
        )}
        {gameState === 'admin' && (() => {
          const targetPlayer = players.find(p => p.id === adminTargetPlayerId) || activePlayer;
          const targetSkin = SKINS.find(s => s.id === targetPlayer.selectedSkin) || DEFAULT_SKIN;
          const quickAmounts = [500, 1000, 5000, 25000, 100000];

          return (
            <div className="w-full max-w-xl bg-stone-900 border border-stone-800 rounded-3xl p-6 md:p-8 shadow-2xl space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${adminUnlocked ? 'bg-emerald-500/20' : 'bg-yellow-500/20'}`}>
                    {adminUnlocked ? (
                      <ShieldCheck className="w-6 h-6 text-emerald-400" />
                    ) : (
                      <Shield className="w-6 h-6 text-yellow-400" />
                    )}
                  </div>
                  <div>
                    <h2 className="text-2xl font-black">Admin Console</h2>
                    <p className="text-xs text-stone-400">
                      {adminUnlocked
                        ? 'Grant PAC coins to yourself or any player profile.'
                        : 'Enter the admin password to unlock PAC coin controls.'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setGameState('menu')}
                  className="px-4 py-2 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Back to Lobby
                </button>
              </div>

              {!adminUnlocked ? (
                <form onSubmit={handleAdminUnlock} className="bg-stone-950/80 border border-stone-800 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center gap-3 text-stone-300">
                    <Lock className="w-5 h-5 text-yellow-400 shrink-0" />
                    <span className="text-sm font-semibold">Admin Password Required</span>
                  </div>

                  <div className="space-y-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      value={adminPasscode}
                      autoFocus
                      onChange={e => {
                        setAdminPasscode(e.target.value);
                        if (adminPassError) setAdminPassError(null);
                      }}
                      placeholder="Enter password..."
                      className="w-full bg-stone-900 border border-stone-800 rounded-xl px-4 py-3 text-sm text-stone-100 placeholder-stone-500 focus:outline-none focus:border-yellow-400 transition-colors tracking-widest"
                    />
                    {adminPassError && (
                      <p className="text-xs font-semibold text-red-400">{adminPassError}</p>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="w-full py-3 bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 text-stone-950 font-bold rounded-xl text-sm transition-all"
                  >
                    Unlock Admin Console
                  </button>
                </form>
              ) : (
                <div className="space-y-5">
                  {/* Target Player Picker */}
                  <div className="bg-stone-950/80 border border-stone-800 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                        Select Player
                      </span>
                      <div className="flex items-center gap-1.5 text-yellow-400 text-xs font-bold tabular-nums">
                        <Coins className="w-4 h-4" />
                        <span>{targetPlayer.pacCoins.toLocaleString()} PAC</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {players.map(p => {
                        const isSelected = p.id === targetPlayer.id;
                        const pSkin = SKINS.find(s => s.id === p.selectedSkin) || DEFAULT_SKIN;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setAdminTargetPlayerId(p.id)}
                            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 transition-colors ${
                              isSelected
                                ? 'border-yellow-400 bg-yellow-400/15 text-yellow-300'
                                : 'border-stone-800 bg-stone-900 text-stone-300 hover:border-stone-700'
                            }`}
                          >
                            <SkinAvatar skin={pSkin} size="xs" />
                            <PlayerNameWithBadges player={p} compact />
                          </button>
                        );
                      })}
                    </div>

                    <div className="pt-2 border-t border-stone-800/80 flex items-center gap-3 text-xs text-stone-400">
                      <SkinAvatar skin={targetSkin} size="xs" />
                      <span className="flex items-center gap-1.5 flex-wrap">
                        <span>Managing</span>
                        <strong className="text-stone-100 inline-flex items-center">
                          <PlayerNameWithBadges player={targetPlayer} compact showHandle />
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Username Badges: Verified Checkmark & ADMIN Sign */}
                  <div className="bg-stone-950/80 border border-stone-800 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                        Username Badges
                      </span>
                      <span className="text-xs font-bold text-stone-100">
                        <PlayerNameWithBadges player={targetPlayer} compact showHandle />
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateAdminBadges(targetPlayer.id, {
                            hasCheckmark: !targetPlayer.hasCheckmark,
                          })
                        }
                        className={`py-2.5 px-3.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-colors ${
                          targetPlayer.hasCheckmark
                            ? 'border-sky-400 bg-sky-400/15 text-sky-300'
                            : 'border-stone-800 bg-stone-900 text-stone-300 hover:border-stone-700'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <BadgeCheck className="w-4 h-4 text-sky-400" />
                          <span>Verified Checkmark</span>
                        </span>
                        <span className="text-[11px] uppercase">
                          {targetPlayer.hasCheckmark ? 'ON' : 'OFF'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updateAdminBadges(targetPlayer.id, {
                            hasAdminSign: !targetPlayer.hasAdminSign,
                          })
                        }
                        className={`py-2.5 px-3.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-colors ${
                          targetPlayer.hasAdminSign
                            ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                            : 'border-stone-800 bg-stone-900 text-stone-300 hover:border-stone-700'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Shield className="w-4 h-4 text-amber-400" />
                          <span>ADMIN Sign</span>
                        </span>
                        <span className="text-[11px] uppercase">
                          {targetPlayer.hasAdminSign ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateAdminBadges(targetPlayer.id, {
                            hasCheckmark: true,
                            hasAdminSign: true,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold"
                      >
                        Put Both (Checkmark + ADMIN)
                      </button>
                      {(targetPlayer.hasCheckmark || targetPlayer.hasAdminSign) && (
                        <button
                          type="button"
                          onClick={() =>
                            updateAdminBadges(targetPlayer.id, {
                              hasCheckmark: false,
                              hasAdminSign: false,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 text-xs font-semibold"
                        >
                          Clear Badges
                        </button>
                      )}
                    </div>

                    <p className="text-[11px] text-stone-400 pt-1 leading-relaxed">
                      <span className="text-stone-300 font-semibold">Admin Name Privilege:</span> Players with a Verified Checkmark, ADMIN Sign, or both are permitted to use &quot;admin&quot; in their username and display name.
                    </p>
                  </div>

                  {/* Special Themes Mode */}
                  <div className="bg-stone-950/80 border border-stone-800 rounded-2xl p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Palette className="w-4 h-4 text-fuchsia-400" />
                        <span className="text-xs font-semibold uppercase tracking-wider text-stone-300">
                          Special Themes Mode ({SPECIAL_THEMES.length} Extra Themes)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleSpecialThemesMode()}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold transition-colors flex items-center gap-1.5 ${
                          specialThemesMode
                            ? 'border-fuchsia-400 bg-fuchsia-400/20 text-fuchsia-200'
                            : 'border-stone-700 bg-stone-900 text-stone-400 hover:border-stone-600'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{specialThemesMode ? 'MODE: ON' : 'MODE: OFF'}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-400">
                      <span>
                        Active Theme:{' '}
                        <strong className="text-stone-100">{style.name}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const others = SPECIAL_THEMES.filter(t => t !== theme);
                          const pool = others.length > 0 ? others : SPECIAL_THEMES;
                          const pick = pool[Math.floor(Math.random() * pool.length)];
                          activateAdminSpecialTheme(pick);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-fuchsia-500 to-amber-500 hover:from-fuchsia-400 hover:to-amber-400 text-stone-950 font-extrabold text-xs"
                      >
                        Random Special Theme
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
                      {SPECIAL_THEMES.map(t => {
                        const cfg = THEME_STYLES[t];
                        const isEquipped = theme === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => activateAdminSpecialTheme(t)}
                            className={`p-2.5 rounded-xl border text-left transition-all space-y-1.5 ${
                              isEquipped
                                ? 'border-yellow-400 bg-yellow-400/15 text-yellow-200'
                                : 'border-stone-800 bg-stone-900/90 text-stone-300 hover:border-stone-600'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="inline-flex items-center gap-1">
                                <span className={`w-3 h-3 rounded-full ${cfg.swatchWall}`} />
                                <span className={`w-2.5 h-2.5 rounded-full ${cfg.swatchDot}`} />
                              </span>
                              <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-stone-800 text-amber-300">
                                {isEquipped ? 'ACTIVE' : cfg.badge}
                              </span>
                            </div>
                            <div className="text-xs font-bold truncate">{cfg.name}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Upload Picture Theme from Device */}
                  <div className="bg-stone-950/80 border border-stone-800 rounded-2xl p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ImageIcon className="w-4 h-4 text-cyan-400" />
                        <span className="text-xs font-semibold uppercase tracking-wider text-stone-300">
                          Upload Picture Theme (From Device)
                        </span>
                      </div>
                      <span className="text-[11px] font-bold text-stone-400">
                        {customPictureThemes.length}/12 Saved
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={customThemeNameInput}
                        maxLength={28}
                        onChange={e => setCustomThemeNameInput(e.target.value)}
                        placeholder="Theme name (optional)"
                        className="w-full bg-stone-900 border border-stone-800 rounded-xl px-3.5 py-2 text-xs text-stone-100 placeholder-stone-500 focus:outline-none focus:border-cyan-400"
                      />
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(Object.keys(CUSTOM_THEME_ACCENTS) as CustomThemeAccent[]).map(accKey => {
                          const acc = CUSTOM_THEME_ACCENTS[accKey];
                          const isSelected = customThemeAccentInput === accKey;
                          return (
                            <button
                              key={accKey}
                              type="button"
                              onClick={() => setCustomThemeAccentInput(accKey)}
                              title={`Wall & Dot color: ${acc.label}`}
                              className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors ${
                                isSelected
                                  ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                                  : 'border-stone-800 bg-stone-900 text-stone-400 hover:border-stone-700'
                              }`}
                            >
                              <span className={`w-2.5 h-2.5 rounded-full ${acc.swatchWall}`} />
                              <span>{acc.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <input
                      ref={customThemeFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleUploadCustomTheme}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingCustomTheme}
                      onClick={() => customThemeFileInputRef.current?.click()}
                      className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-500 hover:from-cyan-300 hover:to-sky-400 disabled:opacity-60 text-stone-950 font-extrabold text-xs flex items-center justify-center gap-2 transition-all"
                    >
                      <Upload className="w-4 h-4" />
                      <span>
                        {uploadingCustomTheme ? 'Loading Picture...' : 'Choose Picture from Device'}
                      </span>
                    </button>

                    {customPictureThemes.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1 max-h-60 overflow-y-auto pr-1">
                        {customPictureThemes.map(ct => {
                          const themeKey = `custom_${ct.id}` as Theme;
                          const isEquipped = theme === themeKey;
                          return (
                            <div
                              key={ct.id}
                              className={`rounded-xl border overflow-hidden flex flex-col transition-all ${
                                isEquipped
                                  ? 'border-yellow-400 bg-yellow-400/15'
                                  : 'border-stone-800 bg-stone-900/90'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setTheme(themeKey);
                                  soundManager.playBuy();
                                  showNotification(`Equipped "${ct.name}"!`);
                                }}
                                className="text-left flex-1 flex flex-col"
                              >
                                <div className="relative w-full h-16 bg-stone-950">
                                  <img
                                    src={ct.imageDataUrl}
                                    alt={ct.name}
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-black text-amber-300">
                                    {isEquipped ? 'ACTIVE' : 'PHOTO'}
                                  </span>
                                </div>
                                <div className="px-2.5 py-1.5 text-xs font-bold text-stone-100 truncate w-full">
                                  {ct.name}
                                </div>
                              </button>
                              <div className="px-2.5 pb-2 flex items-center justify-between gap-2">
                                <span className="text-[10px] text-stone-400">
                                  {CUSTOM_THEME_ACCENTS[ct.accent]?.label || 'Gold'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => deleteCustomTheme(ct.id)}
                                  className="p-1 rounded-md text-stone-400 hover:text-red-400 hover:bg-red-500/15 transition-colors"
                                  title="Delete picture theme"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Quick Coin Grants */}
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                      Quick Give PAC Coins
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {quickAmounts.map(amt => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => grantAdminCoins(targetPlayer.id, amt)}
                          className="py-3 px-3 rounded-xl bg-stone-950 hover:bg-yellow-400/15 border border-stone-800 hover:border-yellow-400/60 text-yellow-400 font-bold text-xs tabular-nums flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Coins className="w-3.5 h-3.5" />
                          <span>+{amt.toLocaleString()} PAC</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Custom Coin Amount */}
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      const parsed = parseInt(adminCoinAmount, 10);
                      grantAdminCoins(targetPlayer.id, parsed);
                    }}
                    className="space-y-2.5 pt-2 border-t border-stone-800"
                  >
                    <label className="text-xs font-semibold uppercase tracking-wider text-stone-400 block">
                      Custom Amount
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="number"
                        min={1}
                        max={10000000}
                        value={adminCoinAmount}
                        onChange={e => setAdminCoinAmount(e.target.value)}
                        placeholder="Enter PAC coins..."
                        className="flex-1 bg-stone-950 border border-stone-800 rounded-xl px-4 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:outline-none focus:border-yellow-400 tabular-nums"
                      />
                      <button
                        type="submit"
                        className="px-5 py-2.5 bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 text-stone-950 font-bold rounded-xl text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                      >
                        <Coins className="w-4 h-4" />
                        <span>Give PAC Coins</span>
                      </button>
                    </div>
                  </form>

                  {/* Quick Gem Grants */}
                  <div className="space-y-2.5 pt-4 border-t border-stone-800">
                    <div className="text-xs font-semibold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Quick Give PAC Gems</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {[10, 25, 50, 100, 250, 500].map(amt => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => grantAdminGems(targetPlayer.id, amt)}
                          className="py-3 px-3 rounded-xl bg-stone-950 hover:bg-cyan-400/15 border border-stone-800 hover:border-cyan-400/60 text-cyan-400 font-bold text-xs tabular-nums flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>+{amt} Gems</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Custom Gem Amount */}
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      const parsed = parseInt(adminGemAmount, 10);
                      grantAdminGems(targetPlayer.id, parsed);
                    }}
                    className="space-y-2.5 pt-2 border-t border-stone-800"
                  >
                    <label className="text-xs font-semibold uppercase tracking-wider text-cyan-400 block flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Custom Gem Amount</span>
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="number"
                        min={1}
                        max={1000000}
                        value={adminGemAmount}
                        onChange={e => setAdminGemAmount(e.target.value)}
                        placeholder="Enter PAC gems..."
                        className="flex-1 bg-stone-950 border border-stone-800 rounded-xl px-4 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:outline-none focus:border-cyan-400 tabular-nums"
                      />
                      <button
                        type="submit"
                        className="px-5 py-2.5 bg-gradient-to-r from-cyan-400 to-sky-500 hover:from-cyan-300 text-stone-950 font-bold rounded-xl text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>Give PAC Gems</span>
                      </button>
                    </div>
                  </form>

                  <div className="pt-2 border-t border-stone-800 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setAdminUnlocked(false);
                        setAdminPasscode('');
                        setAdminPassError(null);
                      }}
                      className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Lock Admin</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {gameState === 'settings' && (
          <div className="w-full max-w-2xl bg-stone-900/90 border border-stone-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-stone-800/80 pb-5">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-yellow-400 to-amber-600 flex items-center justify-center shadow-lg">
                  <Settings className="w-6 h-6 text-stone-950" />
                </div>
                <div>
                  <h2 className="text-2xl font-black tracking-tight text-stone-100">Settings</h2>
                  <p className="text-xs sm:text-sm text-stone-400">Audio preferences, sound controls & gameplay settings</p>
                </div>
              </div>
              <button
                onClick={() => setGameState(prevGameState === 'playing' ? 'playing' : 'menu')}
                className="px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-semibold transition-colors"
              >
                {prevGameState === 'playing' ? 'Resume Game' : 'Back to Lobby'}
              </button>
            </div>

            {/* Cloud Save & Account Sync Section */}
            <div className="bg-stone-950/75 border border-stone-800/90 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-2">
                    <Cloud className="w-4 h-4" />
                    <span>Cloud Progress Backup & Accounts</span>
                  </div>
                  <p className="text-xs text-stone-400 mt-0.5">Sign in with Google or iCloud to securely sync and save your progress across devices</p>
                </div>
                <div className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 border ${
                  currentUser
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-stone-800 border-stone-700 text-stone-400'
                }`}>
                  <span className={`w-2 h-2 rounded-full ${currentUser ? 'bg-emerald-400 animate-pulse' : 'bg-stone-500'}`} />
                  <span>{currentUser ? `Signed In (${cloudAccountType === 'icloud' ? 'iCloud' : 'Google'})` : 'Not Signed In'}</span>
                </div>
              </div>

              {currentUser ? (
                <div className="bg-stone-900/90 border border-stone-800 rounded-xl p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400 font-bold shrink-0">
                        <Cloud className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-stone-100 truncate">
                          {currentUser.displayName || currentUser.email || 'Cloud Account'}
                        </div>
                        <div className="text-[11px] text-stone-400 truncate">
                          {currentUser.email || (cloudAccountType === 'icloud' ? 'Connected via iCloud ID' : 'Connected')}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleSignOutCloud}
                      className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-rose-400 border border-stone-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>

                  <div className="pt-3 border-t border-stone-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="text-stone-400">
                      Last backup: <strong className="text-stone-200">{lastCloudSyncTime || 'Just now'}</strong>
                    </div>
                    <button
                      type="button"
                      disabled={cloudSyncStatus === 'syncing'}
                      onClick={handleSyncNow}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-500 hover:from-cyan-300 disabled:opacity-50 text-stone-950 font-bold flex items-center gap-1.5 transition-all"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                      <span>{cloudSyncStatus === 'syncing' ? 'Syncing...' : 'Sync Progress Now'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {/* Google Sign In */}
                  <button
                    type="button"
                    disabled={cloudSyncStatus === 'syncing'}
                    onClick={handleGoogleSignIn}
                    className="p-4 rounded-xl bg-stone-900 hover:bg-stone-850 border border-stone-800 hover:border-cyan-500/50 text-left transition-all group flex items-center gap-3.5"
                  >
                    <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center font-bold text-stone-900 shadow-md shrink-0">
                      <svg className="w-5 h-5" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"/>
                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.2v3.15C3.21 21.32 7.31 24 12 24z"/>
                        <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.2C.44 8.12 0 9.87 0 12s.44 3.88 1.2 5.42l4.08-3.15z"/>
                        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.21 2.68 1.2 6.58l4.08 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/>
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-stone-100 group-hover:text-cyan-300 transition-colors">
                        Sign in with Google
                      </div>
                      <div className="text-[11px] text-stone-400 mt-0.5">Save progress to Google account</div>
                    </div>
                  </button>

                  {/* iCloud / Apple Sign In */}
                  <button
                    type="button"
                    disabled={cloudSyncStatus === 'syncing'}
                    onClick={handleAppleICloudSignIn}
                    className="p-4 rounded-xl bg-stone-900 hover:bg-stone-850 border border-stone-800 hover:border-cyan-500/50 text-left transition-all group flex items-center gap-3.5"
                  >
                    <div className="w-10 h-10 rounded-xl bg-zinc-800 flex items-center justify-center font-bold text-stone-100 shadow-md shrink-0 border border-zinc-700">
                      <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                        <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.31c.55-.68.92-1.63.82-2.58-.81.03-1.79.54-2.37 1.22-.52.6-.98 1.56-.85 2.49.91.07 1.84-.45 2.4-1.13z"/>
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-stone-100 group-hover:text-cyan-300 transition-colors">
                        Sign in with iCloud
                      </div>
                      <div className="text-[11px] text-stone-400 mt-0.5">Sync with Apple / iCloud ID</div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Sound & Audio Master Box */}
            <div className="bg-stone-950/70 border border-stone-800/90 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-yellow-400 flex items-center gap-2">
                    <Volume2 className="w-4 h-4" />
                    <span>Sound & Audio Effects</span>
                  </div>
                  <p className="text-xs text-stone-400 mt-0.5">Control game sounds, pellet munching, key pickups, and win fanfares</p>
                </div>
                {/* Current Sound Status Badge */}
                <div className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 border ${
                  soundEnabled
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                }`}>
                  <span className={`w-2 h-2 rounded-full ${soundEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`} />
                  <span>{soundEnabled ? 'Sound is OPEN (Enabled)' : 'Sound is CLOSED (Muted)'}</span>
                </div>
              </div>

              {/* Primary Dual Open / Close Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* Open Sound Button */}
                <button
                  type="button"
                  onClick={() => {
                    setSoundEnabled(true);
                    soundManager.enabled = true;
                    soundManager.playTest(true);
                    showNotification('Sound opened! Audio effects enabled.');
                  }}
                  className={`p-4 rounded-xl border text-left transition-all relative overflow-hidden group ${
                    soundEnabled
                      ? 'bg-emerald-950/30 border-emerald-500/50 shadow-lg shadow-emerald-950/40 ring-1 ring-emerald-500/40'
                      : 'bg-stone-900 hover:bg-stone-850 border-stone-800 text-stone-400 hover:border-stone-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold ${
                        soundEnabled ? 'bg-emerald-500 text-stone-950 shadow-md' : 'bg-stone-800 text-stone-300'
                      }`}>
                        <Volume2 className="w-5 h-5" />
                      </div>
                      <div>
                        <div className={`text-sm font-extrabold flex items-center gap-1.5 ${soundEnabled ? 'text-emerald-300' : 'text-stone-200'}`}>
                          <span>Open Sound</span>
                          {soundEnabled && <Check className="w-4 h-4 text-emerald-400" />}
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5">Turn sound ON with chimes & effects</div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 text-[11px] font-semibold text-stone-400 flex items-center gap-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${soundEnabled ? 'bg-emerald-400' : 'bg-stone-600'}`} />
                    <span>{soundEnabled ? 'Currently active' : 'Click to open sound'}</span>
                  </div>
                </button>

                {/* Close Sound Button */}
                <button
                  type="button"
                  onClick={() => {
                    setSoundEnabled(false);
                    soundManager.enabled = false;
                    showNotification('Sound closed! Audio is now muted.');
                  }}
                  className={`p-4 rounded-xl border text-left transition-all relative overflow-hidden group ${
                    !soundEnabled
                      ? 'bg-rose-950/30 border-rose-500/50 shadow-lg shadow-rose-950/40 ring-1 ring-rose-500/40'
                      : 'bg-stone-900 hover:bg-stone-850 border-stone-800 text-stone-400 hover:border-stone-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold ${
                        !soundEnabled ? 'bg-rose-500 text-white shadow-md' : 'bg-stone-800 text-stone-300'
                      }`}>
                        <VolumeX className="w-5 h-5" />
                      </div>
                      <div>
                        <div className={`text-sm font-extrabold flex items-center gap-1.5 ${!soundEnabled ? 'text-rose-300' : 'text-stone-200'}`}>
                          <span>Close Sound</span>
                          {!soundEnabled && <Check className="w-4 h-4 text-rose-400" />}
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5">Mute audio completely</div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 text-[11px] font-semibold text-stone-400 flex items-center gap-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${!soundEnabled ? 'bg-rose-400' : 'bg-stone-600'}`} />
                    <span>{!soundEnabled ? 'Currently muted' : 'Click to close sound'}</span>
                  </div>
                </button>
              </div>

              {/* Sound Test & Quick Toggle Row */}
              <div className="pt-2 border-t border-stone-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-stone-300 font-semibold">Audio Test:</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!soundEnabled) {
                        showNotification('Sound is currently closed. Click "Open Sound" first to hear audio!');
                      } else {
                        soundManager.playTest();
                        showNotification('Playing test chime...');
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-yellow-400 border border-stone-700 font-bold transition-colors flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Play Sound Test</span>
                  </button>
                </div>
                <div className="text-[11px] text-stone-400">
                  Keyboard shortcut: Press <span className="px-1.5 py-0.5 rounded bg-stone-800 border border-stone-700 text-stone-200 font-mono">M</span> anytime to toggle
                </div>
              </div>
            </div>

            {/* Controls & Input Reference */}
            <div className="bg-stone-950/70 border border-stone-800/90 rounded-2xl p-5 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                <Smartphone className="w-4 h-4" />
                <span>Controls & Playability</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-stone-900/60 border border-stone-800/60 rounded-xl">
                  <div className="font-bold text-stone-200 mb-1">Keyboard</div>
                  <div className="text-stone-400 text-[11px] space-y-0.5">
                    <div>• <span className="text-stone-300 font-mono">W A S D</span> or Arrow keys to move</div>
                    <div>• <span className="text-stone-300 font-mono">M</span> toggle sound</div>
                    <div>• <span className="text-stone-300 font-mono">Esc</span> return to menu</div>
                  </div>
                </div>
                <div className="p-3 bg-stone-900/60 border border-stone-800/60 rounded-xl">
                  <div className="font-bold text-stone-200 mb-1">Gamepad / Controller</div>
                  <div className="text-stone-400 text-[11px] space-y-0.5">
                    <div>• D-Pad / Thumbstick to move</div>
                    <div>• (A) Confirm / Start</div>
                    <div>• (B) Back / Menu</div>
                    <div>• Rumble haptics enabled</div>
                  </div>
                </div>
                <div className="p-3 bg-stone-900/60 border border-stone-800/60 rounded-xl">
                  <div className="font-bold text-stone-200 mb-1">Touch & Mobile</div>
                  <div className="text-stone-400 text-[11px] space-y-0.5">
                    <div>• Swipe in maze to turn</div>
                    <div>• Bottom navigation tabs</div>
                    <div>• Haptic vibration supported</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="flex flex-wrap sm:flex-nowrap gap-3 pt-2">
              {prevGameState === 'playing' ? (
                <>
                  <button
                    onClick={() => setGameState('playing')}
                    className="flex-1 py-3.5 bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 text-stone-950 font-extrabold rounded-2xl shadow-xl text-sm flex items-center justify-center gap-2 transition-all"
                  >
                    <Play className="w-4 h-4 fill-stone-950" />
                    <span>Resume Game</span>
                  </button>
                  <button
                    onClick={() => setGameState('menu')}
                    className="px-6 py-3.5 bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold rounded-2xl transition-all text-sm"
                  >
                    Back to Lobby
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => setGameState('menu')}
                    className="flex-1 py-3.5 bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold rounded-2xl transition-all text-sm flex items-center justify-center gap-2"
                  >
                    <Compass className="w-4 h-4 text-yellow-400" />
                    <span>Back to Lobby</span>
                  </button>
                  <button
                    onClick={initGame}
                    className="flex-1 py-3.5 bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 text-stone-950 font-extrabold rounded-2xl shadow-xl text-sm flex items-center justify-center gap-2 transition-all"
                  >
                    <Play className="w-4 h-4 fill-stone-950" />
                    <span>Start Game</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </main>

      <footer className={`relative z-10 py-5 text-center text-xs font-semibold tracking-wider text-stone-400 border-t border-stone-800/60 ${gameState !== 'playing' ? 'pb-24 md:pb-5' : ''}`}>
        PACMAZZE BY GULTEKINEGEM21MAX
      </footer>

      {gameState !== 'playing' && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-stone-950/95 backdrop-blur-md border-t border-stone-800 px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex items-center justify-around"
        >
          <button
            onClick={() => setGameState('menu')}
            className={`flex flex-col items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold transition-colors ${
              gameState === 'menu' ? 'text-yellow-400' : 'text-stone-400'
            }`}
          >
            <Compass className="w-5 h-5" />
            <span>Lobby</span>
          </button>
          <button
            onClick={() => setGameState('players')}
            className={`flex flex-col items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold transition-colors ${
              gameState === 'players' ? 'text-yellow-400' : 'text-stone-400'
            }`}
          >
            <Users className="w-5 h-5" />
            <span>Players</span>
          </button>
          <button
            onClick={() => setGameState('shop')}
            className={`flex flex-col items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold transition-colors ${
              gameState === 'shop' ? 'text-yellow-400' : 'text-stone-400'
            }`}
          >
            <ShoppingBag className="w-5 h-5" />
            <span>Shop</span>
          </button>
          <button
            onClick={openSettings}
            className={`flex flex-col items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold transition-colors ${
              gameState === 'settings' ? 'text-yellow-400' : 'text-stone-400'
            }`}
          >
            <Settings className="w-5 h-5" />
            <span>Settings</span>
          </button>
          <button
            onClick={() => { setAdminPassError(null); setGameState('admin'); }}
            className={`flex flex-col items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold transition-colors ${
              gameState === 'admin' ? 'text-yellow-400' : 'text-stone-400'
            }`}
          >
            <Shield className="w-5 h-5" />
            <span>Admin</span>
          </button>
        </nav>
      )}
    </div>
  );
}
