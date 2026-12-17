import React from 'react';
import {
  
} from 'lucide-react';
import { TimelineColor } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import HeaderTitleBlock from '../ui/HeaderTitleBlock.jsx';
import HeaderShell from '../ui/HeaderShell.jsx';
import { useHeaderCollapsed } from '../../context/TimeboardContext.jsx';
import HeaderEditButton, { EditButtonTone } from './HeaderEditButton.jsx';

export default function DefaultTimelineHeader({
  timeline,
  allTimelines = [],
  events = [],
  onEdit,
  onDelete,
  onAddEvent
}) {
  const { t } = useTranslation();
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

