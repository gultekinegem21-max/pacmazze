import { useEffect, useRef } from 'react';

export interface KeyboardRemoteOptions {
  isPlaying: boolean;
  canGoBack: boolean;
  onMove: (dx: number, dy: number) => boolean;
  onBack: () => void;
  onToggleSound?: () => void;
}

type Direction = 'up' | 'down' | 'left' | 'right';

function isElementVisible(el: HTMLElement): boolean {
  if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function findNextFocusable(current: HTMLElement | null, dir: Direction): HTMLElement | null {
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter(isElementVisible);

  if (candidates.length === 0) return null;

  if (!current || !candidates.includes(current)) {
    const mainPrimary = candidates.find(el => el.closest('main') !== null);
    return mainPrimary || candidates[0];
  }

  const currRect = current.getBoundingClientRect();
  const currCx = currRect.left + currRect.width / 2;
  const currCy = currRect.top + currRect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = cx - currCx;
    const dy = cy - currCy;

    let inDirection = false;
    let primaryDist = 0;
    let crossDist = 0;

    if (dir === 'up') {
      inDirection = dy < -4;
      primaryDist = -dy;
      crossDist = Math.abs(dx);
    } else if (dir === 'down') {
      inDirection = dy > 4;
      primaryDist = dy;
      crossDist = Math.abs(dx);
    } else if (dir === 'left') {
      inDirection = dx < -4;
      primaryDist = -dx;
      crossDist = Math.abs(dy);
    } else if (dir === 'right') {
      inDirection = dx > 4;
      primaryDist = dx;
      crossDist = Math.abs(dy);
    }

    if (!inDirection) continue;

    // Weight cross-axis offset higher so rows/columns align naturally with D-pad presses
    const score = primaryDist + crossDist * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

function getDirectionFromKey(e: KeyboardEvent): Direction | null {
  const { key, code, keyCode } = e;
  if (key === 'ArrowUp' || code === 'ArrowUp' || code === 'KeyW' || key === 'w' || key === 'W' || keyCode === 19) {
    return 'up';
  }
  if (key === 'ArrowDown' || code === 'ArrowDown' || code === 'KeyS' || key === 's' || key === 'S' || keyCode === 20) {
    return 'down';
  }
  if (key === 'ArrowLeft' || code === 'ArrowLeft' || code === 'KeyA' || key === 'a' || key === 'A' || keyCode === 21) {
    return 'left';
  }
  if (key === 'ArrowRight' || code === 'ArrowRight' || code === 'KeyD' || key === 'd' || key === 'D' || keyCode === 22) {
    return 'right';
  }
  return null;
}

export function useKeyboardRemote(options: KeyboardRemoteOptions) {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const { isPlaying, canGoBack, onMove, onBack, onToggleSound } = optionsRef.current;
      const activeEl = document.activeElement as HTMLElement | null;
      const isTextInput =
        activeEl !== null &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable);

      const isBackKey =
        e.key === 'Escape' ||
        e.key === 'BrowserBack' ||
        e.key === 'GoBack' ||
        e.keyCode === 4 ||
        e.keyCode === 461 ||
        e.keyCode === 10009 ||
        (!isTextInput && e.key === 'Backspace');

      if (isBackKey) {
        if (isTextInput && e.key === 'Escape') {
          e.preventDefault();
          activeEl?.blur();
          return;
        }
        if (canGoBack) {
          e.preventDefault();
          onBack();
          return;
        }
      }

      if (!isTextInput && (e.key === 'm' || e.key === 'M') && onToggleSound) {
        e.preventDefault();
        onToggleSound();
        return;
      }

      if (isPlaying) {
        const dir = getDirectionFromKey(e);
        if (dir) {
          e.preventDefault();
          if (dir === 'up') onMove(0, -1);
          else if (dir === 'down') onMove(0, 1);
          else if (dir === 'left') onMove(-1, 0);
          else if (dir === 'right') onMove(1, 0);
        }
        return;
      }

      // Menu / Shop / Players / Won spatial D-pad & Arrow navigation
      const isArrowKey =
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.keyCode === 19 ||
        e.keyCode === 20 ||
        e.keyCode === 21 ||
        e.keyCode === 22;

      if (isArrowKey) {
        // Keep Left/Right working for cursor movement inside text inputs
        if (
          isTextInput &&
          (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.keyCode === 21 || e.keyCode === 22)
        ) {
          return;
        }

        const dir: Direction =
          e.key === 'ArrowUp' || e.keyCode === 19
            ? 'up'
            : e.key === 'ArrowDown' || e.keyCode === 20
              ? 'down'
              : e.key === 'ArrowLeft' || e.keyCode === 21
                ? 'left'
                : 'right';

        e.preventDefault();
        const next = findNextFocusable(activeEl, dir);
        if (next) {
          next.focus({ preventScroll: true });
          next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        }
        return;
      }

      // TV Remote OK / Select center button (keyCode 23 or 'Select')
      if ((e.key === 'Select' || e.keyCode === 23) && activeEl && !isTextInput) {
        e.preventDefault();
        activeEl.click();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
