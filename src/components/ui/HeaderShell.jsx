import React from 'react';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import CollapseButton from './CollapseButton.jsx';

export default function HeaderShell({
  collapsed,
  onToggle,
  onToggleCollapse,
  headerColor,
  accentColor,
  left,
  header,
  right,
  actions,
  children,
  toggleColor,
  containerStyle,
  style
}) {
  const { t } = useTranslation();
  // Opening / closing only toggles the view: the data is already current (every save updates it), so
  // nothing is reloaded here (reloading made large timeboards freeze each time the header was opened)
  const actualOnToggle = onToggle || onToggleCollapse;
  const actualColor = headerColor || accentColor;
  const actualLeft = left || header;
  const actualRight = right || actions;
  const actualStyle = { ...containerStyle, ...style };

  return (
    <div
      className={`timeline-hero glass-panel ${collapsed ? 'hero-collapsed' : ''}`}
      style={{
        '--active-timeline-color': actualColor,
        padding: 0,
        marginBottom: '10px',
        boxShadow: 'var(--shadow-sm)',
        ...actualStyle
      }}
    >
      {/* The bar: the same open or closed (purple in the sticky header, App.css); the body opens below it */}
      <div
        className="hero-bar"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          // Minimum only: on narrow screens the content wraps and the bar grows
          minHeight: 'calc(var(--panel-bar-height) - 2px)',
          padding: '0 20px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <CollapseButton
            collapsed={collapsed}
            onToggle={actualOnToggle}
            label={collapsed ? t('header.expandHeader') : t('header.collapseHeader')}
            color={toggleColor || undefined}
          />

          {actualLeft}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {actualRight}
        </div>
      </div>

      {/* Closed: only a thin white strip of the body, under the bar */}
      <div className="hero-body" style={{ padding: collapsed ? '7px 20px' : '14px 20px' }}>{!collapsed && children}</div>
    </div>
  );
}