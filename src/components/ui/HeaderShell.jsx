import React from 'react';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import CollapseButton from './CollapseButton.jsx';
import { getPaletteTheme } from '../../../shared/config/colorPalettes.js';
import { readableShade } from '../../utils/readableShade.js';
import { getTimelineTypeIconComponent, hasLightHeaderBar } from '../../utils/timelineConfig.jsx';

export default function HeaderShell({
  timeline,
  // Space between the bar and the open body
  bodyTopPadding = '14px',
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
  // The bar takes the timeline's palette (its first two shades), darkened only as much as white text needs
  // The color chosen for the timeline (barColor); its cards may keep a fixed one (balance, wallet, savings)
  const barColor = timeline?.barColor || actualColor;
  const barTheme = barColor ? getPaletteTheme(barColor) : null;
  // The wallet, the posts and the reminders keep the palette's own color, even a light one
  const lightBar = hasLightHeaderBar(timeline?.type);
  // The icon of the timeline's type, as in the sidebar, before its name
  const TypeIcon = timeline?.type ? getTimelineTypeIconComponent(timeline.type) : null;

  return (
    <div
      className={`timeline-hero glass-panel ${collapsed ? 'hero-collapsed' : ''}`}
      style={{
        '--active-timeline-color': actualColor,
        ...(barTheme && !lightBar ? { '--hero-bar-from': readableShade(barTheme.primary), '--hero-bar-to': readableShade(barTheme.secondary) } : {}),
        ...(barTheme && lightBar ? { '--hero-bar-from': barTheme.primary, '--hero-bar-to': barTheme.secondary } : {}),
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

          {TypeIcon && <TypeIcon size={18} aria-hidden="true" style={{ flexShrink: 0 }} />}

          {actualLeft}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {actualRight}
        </div>
      </div>

      {/* Closed: only a thin white strip of the body, under the bar */}
      <div className="hero-body" style={{ padding: collapsed ? '7px 20px' : `${bodyTopPadding} 20px 14px` }}>{!collapsed && children}</div>
    </div>
  );
}