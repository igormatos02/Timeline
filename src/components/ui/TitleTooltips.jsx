import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Wait before showing a tip, and the gap between it and its element (px)
export const TITLE_TOOLTIP_DELAY_MS = 500;
const GAP = 7;
const EDGE = 8;
const TIP_ATTRIBUTE = 'data-tip';

/**
 * The tip of an element, moved out of its `title` so that the browser's own tip (slow, plain) does not show too.
 * An element whose title was its only name keeps it as aria-label.
 */
export function takeTitle(element) {
  const title = element.getAttribute('title');
  if (title) {
    element.setAttribute(TIP_ATTRIBUTE, title);
    element.removeAttribute('title');
    if (!element.getAttribute('aria-label') && !element.textContent.trim()) element.setAttribute('aria-label', title);
  }
  return element.getAttribute(TIP_ATTRIBUTE) || '';
}

/**
 * One tip for the whole app: any element with a `title` shows it after TITLE_TOOLTIP_DELAY_MS, in the app's style,
 * above the page (never cut by a card). Mounted once at the root.
 */
export default function TitleTooltips() {
  const [tip, setTip] = useState(null);
  const timerRef = useRef(null);
  const targetRef = useRef(null);

  useEffect(() => {
    const hide = () => {
      clearTimeout(timerRef.current);
      targetRef.current = null;
      setTip(null);
    };
    const onOver = (event) => {
      const element = event.target instanceof Element ? event.target.closest(`[title], [${TIP_ATTRIBUTE}]`) : null;
      if (element === targetRef.current) return;
      hide();
      if (!element) return;
      const text = takeTitle(element);
      if (!text) return;
      targetRef.current = element;
      timerRef.current = setTimeout(() => {
        if (targetRef.current !== element || !element.isConnected) return;
        setTip({ text, rect: element.getBoundingClientRect() });
      }, TITLE_TOOLTIP_DELAY_MS);
    };
    const onOut = (event) => {
      if (targetRef.current && !targetRef.current.contains(event.relatedTarget)) hide();
    };
    document.addEventListener('mouseover', onOver, true);
    document.addEventListener('mouseout', onOut, true);
    document.addEventListener('mousedown', hide, true);
    window.addEventListener('scroll', hide, true);
    return () => {
      hide();
      document.removeEventListener('mouseover', onOver, true);
      document.removeEventListener('mouseout', onOut, true);
      document.removeEventListener('mousedown', hide, true);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);

  if (!tip) return null;
  // Below the element, or above it near the bottom of the window; always inside the window
  const isAbove = tip.rect.bottom + 60 > window.innerHeight;
  const center = Math.min(Math.max(tip.rect.left + tip.rect.width / 2, EDGE + 140), window.innerWidth - EDGE - 140);
  return createPortal(
    <div
      role="tooltip"
      style={{
        position: 'fixed',
        top: isAbove ? undefined : tip.rect.bottom + GAP,
        bottom: isAbove ? window.innerHeight - tip.rect.top + GAP : undefined,
        left: center,
        transform: 'translateX(-50%)',
        zIndex: 100000,
        maxWidth: '280px',
        padding: '5px 9px',
        background: 'var(--bg-card)',
        border: '1px solid var(--border-glass-glow)',
        borderRadius: '7px',
        color: 'var(--text-main)',
        fontSize: '0.72rem',
        fontWeight: '600',
        lineHeight: 1.35,
        whiteSpace: 'pre-line',
        textAlign: 'center',
        boxShadow: 'var(--shadow-lg)',
        pointerEvents: 'none'
      }}
    >
      {tip.text}
    </div>,
    document.body
  );
}
