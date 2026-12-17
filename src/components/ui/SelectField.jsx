import React from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { useDropdown } from './useDropdown.js';

/**
 * Labelled dropdown of a few options ({ id, label, icon? }). The trigger shows `triggerIcon`, or the icon of the
 * chosen option. Disabled, it stays in place faded and empty.
 */
export default function SelectField({
  value,
  onChange,
  options,
  label,
  triggerIcon,
  isOpen,
  onToggle,
  disabled = false,
  marginBottom = '0'
}) {
  const { open, toggle, close, containerRef } = useDropdown({ isOpen, onToggle });
  const currentOption = options.find((opt) => opt.id === value) || options[0];
  const CurrentIcon = triggerIcon || currentOption?.icon;
  const isListOpen = open && !disabled;

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        marginBottom,
        minWidth: 0,
        flex: 1,
        ...(disabled ? { opacity: 0.45, pointerEvents: 'none' } : {})
      }}
    >
      <label
        style={{
          display: 'block',
          fontSize: '0.8rem',
          fontWeight: '600',
          marginBottom: '5px',
          color: 'var(--text-muted)'
        }}
      >
        {label}
      </label>

      <button
        type="button"
        aria-expanded={isListOpen}
        onClick={toggle}
        disabled={disabled}
        style={{
          width: '100%',
          height: '42px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '6px',
          background: open ? 'var(--input-focus-bg)' : 'var(--bg-glass)',
          border: open ? '1px solid var(--input-focus-border)' : '1px solid var(--border-glass)',
          boxShadow: open ? 'var(--input-focus-glow)' : 'none',
          borderRadius: '8px',
          padding: '0 10px',
          cursor: disabled ? 'not-allowed' : 'pointer',
          boxSizing: 'border-box',
          color: 'var(--text-main)',
          transition: 'all var(--transition-fast)'
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, overflow: 'hidden' }}>
          <span
            style={{
              width: '24px',
              height: '24px',
              borderRadius: '6px',
              background: 'color-mix(in srgb, var(--primary) 15%, transparent)',
              color: 'var(--primary-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            {CurrentIcon && <CurrentIcon size={14} />}
          </span>
          <span
            style={{
              fontSize: '0.88rem',
              fontWeight: '700',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              color: 'var(--text-main)'
            }}
          >
            {/* A disabled field keeps its place, empty */}
            {!disabled && currentOption?.label}
          </span>
        </span>
        <ChevronDown
          size={14}
          style={{
            color: 'var(--text-muted)',
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.2s',
            flexShrink: 0
          }}
        />
      </button>

      {isListOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 100,
            background: 'var(--bg-card)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            border: '1px solid var(--border-glass-glow)',
            borderRadius: '10px',
            padding: '6px',
            boxShadow: 'var(--shadow-lg)',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px'
          }}
        >
          {options.map((opt) => {
            const IconComp = opt.icon;
            const isSelected = value === opt.id;
            const text = (
              <span style={{ fontSize: '0.78rem', fontWeight: isSelected ? '700' : '500' }}>
                {opt.label}
              </span>
            );

            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onChange(opt.id);
                  close();
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  padding: '8px 10px',
                  borderRadius: '7px',
                  border: isSelected
                    ? '1px solid color-mix(in srgb, var(--primary) 35%, transparent)'
                    : '1px solid var(--border-glass)',
                  background: isSelected
                    ? 'color-mix(in srgb, var(--primary) 15%, transparent)'
                    : 'var(--bg-glass)',
                  color: isSelected ? 'var(--primary-light)' : 'var(--text-main)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.15s ease',
                  boxSizing: 'border-box'
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) {
                    e.currentTarget.style.background = 'var(--bg-card-hover)';
                    e.currentTarget.style.borderColor = 'var(--border-glass)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) {
                    e.currentTarget.style.background = 'var(--bg-glass)';
                    e.currentTarget.style.borderColor = 'var(--border-glass)';
                  }
                }}
              >
                {IconComp ? (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span
                      style={{
                        width: '22px',
                        height: '22px',
                        borderRadius: '5px',
                        background: isSelected ? 'color-mix(in srgb, var(--primary) 20%, transparent)' : 'var(--bg-glass)',
                        color: isSelected ? 'var(--primary-light)' : 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}
                    >
                      <IconComp size={12} />
                    </span>
                    {text}
                  </span>
                ) : text}
                {isSelected && <Check size={13} style={{ color: 'var(--primary-light)', flexShrink: 0 }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
