import React from 'react';
import { format } from 'date-fns';

/**
 * Keeps the timeline on the current month: on opening, on a timeline / tab switch and when the events load,
 * until the user scrolls; going to a filtered list jumps to the top and coming back returns to the month.
 */
export function useTimelinePosition({ timelineId, eventsCount, activeFinancialTab, isListView }) {
  // Scroll memory per timeline/tab & Auto-scroll directly to Today or Specific Month
  const positionOnMonth = React.useCallback((monthKey, behavior = 'instant') => {
    if (!monthKey) return false;
    const currentMKey = format(new Date(), 'yyyy-MM');
    const targetNode = document.querySelector(`[data-month-key="${monthKey}"]`) || (monthKey === currentMKey ? document.getElementById('timeline-node-today') : null);
    if (targetNode) {
      const navbar = document.querySelector('.app-header') || document.querySelector('header');
      const stickyDock = document.querySelector('.sticky-header-dock');

      const navHeight = navbar ? navbar.offsetHeight : 68;
      const dockHeight = stickyDock ? stickyDock.offsetHeight : 80;
      const headerGap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-gap')) || 0;
      const totalStickyOffset = navHeight + headerGap + dockHeight + 14;

      // The first month loaded: keep the button that loads later months, just above it, in sight too
      const container = targetNode.closest('.vertical-timeline-container');
      const futureRow = container?.querySelector('.future-horizon-row');
      const isFirstMonth = container?.querySelector('[data-month-key]') === targetNode;
      const anchorNode = futureRow && isFirstMonth ? futureRow : targetNode;

      const elementDocTop = anchorNode.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0);
      const targetY = elementDocTop - totalStickyOffset;

      window.scrollTo({ top: Math.max(0, targetY), behavior });
      return true;
    }
    return false;
  }, []);

  const positionOnToday = React.useCallback((behavior = 'instant') => {
    const currentMKey = format(new Date(), 'yyyy-MM');
    return positionOnMonth(currentMKey, behavior);
  }, [positionOnMonth]);

  const userInteractedRef = React.useRef(false);

  // Track physical user scroll interaction (wheel, touchmove)
  React.useEffect(() => {
    const handleUserScroll = () => {
      userInteractedRef.current = true;
    };
    window.addEventListener('wheel', handleUserScroll, { passive: true });
    window.addEventListener('touchmove', handleUserScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', handleUserScroll);
      window.removeEventListener('touchmove', handleUserScroll);
    };
  }, []);

  // Position on Current Month / Today on timeline mount, tab switch, or when events dataset loads
  React.useEffect(() => {
    userInteractedRef.current = false;
    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 12;

    const attemptScroll = () => {
      if (cancelled || userInteractedRef.current) return;
      positionOnToday('instant');
    };

    attemptScroll();
    const rafId = requestAnimationFrame(attemptScroll);

    const intervalId = setInterval(() => {
      attempts++;
      if (cancelled || userInteractedRef.current || attempts >= maxAttempts) {
        clearInterval(intervalId);
        return;
      }
      attemptScroll();
    }, 50);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      clearInterval(intervalId);
    };
  }, [timelineId, eventsCount, activeFinancialTab, positionOnToday]);

  // Auto-scroll when switching between full timeline view and list view (status or category filtered)
  const prevIsListViewRef = React.useRef(isListView);
  React.useEffect(() => {
    // When switching from timeline to list mode -> instant jump to top of page
    if (!prevIsListViewRef.current && isListView) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    // When returning to full timeline view -> instant scroll to today / current month
    if (prevIsListViewRef.current && !isListView) {
      userInteractedRef.current = false;
      let attempts = 0;
      const maxAttempts = 12;

      const attemptScroll = () => {
        return positionOnToday('instant');
      };

      attemptScroll();
      const rafId = requestAnimationFrame(attemptScroll);

      const intervalId = setInterval(() => {
        attempts++;
        const done = attemptScroll();
        if (done || attempts >= maxAttempts) {
          clearInterval(intervalId);
        }
      }, 50);

      return () => {
        cancelAnimationFrame(rafId);
        clearInterval(intervalId);
      };
    }
    prevIsListViewRef.current = isListView;
  }, [isListView, positionOnToday]);

  return { positionOnMonth, positionOnToday, userInteractedRef };
}
