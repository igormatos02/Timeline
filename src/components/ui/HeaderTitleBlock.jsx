import React from 'react';
import CopyIdButton from './CopyIdButton.jsx';

// Title of a timeline header: the same open or closed (the description is not shown, so the bar never moves)
export default function HeaderTitleBlock({
  name,
  id
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '800', color: 'var(--text-main)', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <span>{name}</span>
          {id && <CopyIdButton id={id} />}
        </h1>
      </div>
    </div>
  );
}