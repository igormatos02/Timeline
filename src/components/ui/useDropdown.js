import { useEffect, useRef, useState } from 'react';

/**
 * Open state of a dropdown, controlled (isOpen + onToggle) or its own, closed by a click outside it or Escape.
 * Returns the ref of the element that contains the trigger and the list.
 */
export function useDropdown({ isOpen, onToggle } = {}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const containerRef = useRef(null);

  const open = isOpen !== undefined ? isOpen : internalOpen;
  const toggle = onToggle || (() => setInternalOpen((prev) => !prev));
  const close = () => {
    if (typeof onToggle === 'function' && isOpen) onToggle();
    else setInternalOpen(false);
  };
  // The latest close, so the listeners below never call an old one
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) closeRef.current();
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') closeRef.current();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return { open, toggle, close, containerRef };
}
