import { useEffect, useRef } from 'react';

export interface GamepadHandlers {
  isPlaying: boolean;
  onMove: (dx: number, dy: number) => boolean;
  onConfirm: () => void;
  onBack: () => void;
  onActionX?: () => void;
  onActionY?: () => void;
  onShoulderLeft?: () => void;
  onShoulderRight?: () => void;
  onConnectionChange?: (connected: boolean, id?: string) => void;
}

export function triggerGamepadRumble(durationMs = 90, weak = 0.35, strong = 0.5) {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return;
  }
  try {
    const pads = navigator.getGamepads();
    for (const pad of pads) {
      if (!pad) continue;
      const actuator = (pad as Gamepad & {
        vibrationActuator?: {
          playEffect?: (
            type: string,
            params: {
              startDelay?: number;
              duration?: number;
              weakMagnitude?: number;
              strongMagnitude?: number;
            }
          ) => Promise<void>;
        };
      }).vibrationActuator;
      if (actuator && typeof actuator.playEffect === 'function') {
        actuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: durationMs,
            weakMagnitude: weak,
            strongMagnitude: strong,
          })
          .catch(() => {});
      }
    }
  } catch (e) {}
}

export function useGamepad(handlers: GamepadHandlers) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;

    let rafId = 0;
    let lastMoveTime = 0;
    let prevDirKey = '';
    const prevButtons = new Map<number, boolean[]>();
    const knownPads = new Set<number>();

    const handleConnected = (e: GamepadEvent) => {
      knownPads.add(e.gamepad.index);
      handlersRef.current.onConnectionChange?.(true, e.gamepad.id);
    };

    const handleDisconnected = (e: GamepadEvent) => {
      knownPads.delete(e.gamepad.index);
      prevButtons.delete(e.gamepad.index);
      handlersRef.current.onConnectionChange?.(false, e.gamepad.id);
    };

    window.addEventListener('gamepadconnected', handleConnected);
    window.addEventListener('gamepaddisconnected', handleDisconnected);

    const poll = (now: number) => {
      const getGamepads = navigator.getGamepads?.bind(navigator);
      if (getGamepads) {
        const pads = getGamepads();
        let moveX = 0;
        let moveY = 0;
        let moveMagnitude = 0;

        for (let i = 0; i < pads.length; i++) {
          const pad = pads[i];
          if (!pad || !pad.connected) continue;

          if (!knownPads.has(pad.index)) {
            knownPads.add(pad.index);
            handlersRef.current.onConnectionChange?.(true, pad.id);
          }

          const wasPressed = prevButtons.get(pad.index) || [];
          const isPressed = pad.buttons.map(b => b.pressed || b.value > 0.5);

          const justPressed = (btnIdx: number) => Boolean(isPressed[btnIdx] && !wasPressed[btnIdx]);

          if (justPressed(0) || justPressed(9)) {
            handlersRef.current.onConfirm();
          }
          if (justPressed(1)) {
            handlersRef.current.onBack();
          }
          if (justPressed(2)) {
            handlersRef.current.onActionX?.();
          }
          if (justPressed(3)) {
            handlersRef.current.onActionY?.();
          }
          if (justPressed(4)) {
            handlersRef.current.onShoulderLeft?.();
          }
          if (justPressed(5)) {
            handlersRef.current.onShoulderRight?.();
          }

          prevButtons.set(pad.index, isPressed);

          // Movement (D-pad buttons 12..15 or left/right sticks)
          if (handlersRef.current.isPlaying) {
            if (isPressed[12]) {
              moveY = -1;
              moveMagnitude = 1;
            } else if (isPressed[13]) {
              moveY = 1;
              moveMagnitude = 1;
            } else if (isPressed[14]) {
              moveX = -1;
              moveMagnitude = 1;
            } else if (isPressed[15]) {
              moveX = 1;
              moveMagnitude = 1;
            } else {
              const lx = pad.axes[0] ?? 0;
              const ly = pad.axes[1] ?? 0;
              const rx = pad.axes[2] ?? 0;
              const ry = pad.axes[3] ?? 0;

              const lMag = Math.hypot(lx, ly);
              const rMag = Math.hypot(rx, ry);
              const ax = lMag >= rMag ? lx : rx;
              const ay = lMag >= rMag ? ly : ry;
              const mag = Math.max(lMag, rMag);
              const deadzone = 0.35;

              if (mag >= deadzone) {
                moveMagnitude = Math.min(1, (mag - deadzone) / (1 - deadzone));
                if (Math.abs(ax) >= Math.abs(ay)) {
                  moveX = ax > 0 ? 1 : -1;
                } else {
                  moveY = ay > 0 ? 1 : -1;
                }
              }
            }
          }
        }

        if (handlersRef.current.isPlaying && (moveX !== 0 || moveY !== 0)) {
          const dirKey = `${moveX},${moveY}`;
          const stepDelay = Math.round(220 - moveMagnitude * 50); // 220ms gentle, 170ms full tilt
          const isNewDirection = dirKey !== prevDirKey;

          if ((isNewDirection && now - lastMoveTime >= 110) || now - lastMoveTime >= stepDelay) {
            lastMoveTime = now;
            prevDirKey = dirKey;
            handlersRef.current.onMove(moveX, moveY);
          }
        } else {
          prevDirKey = '';
        }
      }

      rafId = requestAnimationFrame(poll);
    };

    rafId = requestAnimationFrame(poll);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('gamepadconnected', handleConnected);
      window.removeEventListener('gamepaddisconnected', handleDisconnected);
    };
  }, []);
}
