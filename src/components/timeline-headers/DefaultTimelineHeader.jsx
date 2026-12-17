import React from 'react';
import { TimelineColor } from '../../enums/index.js';
import HeaderTitleBlock from '../ui/HeaderTitleBlock.jsx';
import HeaderShell from '../ui/HeaderShell.jsx';
import { useHeaderCollapsed } from '../../context/TimeboardContext.jsx';
import HeaderEditButton, { EditButtonTone } from './HeaderEditButton.jsx';

export default function DefaultTimelineHeader({
  timeline,
  onEdit
}) {
  const [collapsed, setIsCollapsed] = useHeaderCollapsed();

  if (!timeline) return null;

  const headerColor = timeline.color || TimelineColor.PRIMARY;

  return (
    <HeaderShell
      timeline={timeline}
      collapsed={collapsed}
      onToggle={() => setIsCollapsed(!collapsed)}
      headerColor={headerColor}
      left={
        <HeaderTitleBlock
          collapsed={collapsed}
          color={headerColor}
          name={timeline.name}
          description={timeline.description}
          id={timeline.id}
        />
      }
      right={
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {onEdit && (
            <HeaderEditButton onClick={onEdit} tone={EditButtonTone.SOFT} />
          )}
        </div>
      }
    />
  );
}

