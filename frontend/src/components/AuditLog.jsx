import React, { useState } from 'react';

function AuditLog({ entries }) {
  const [isExpanded, setIsExpanded] = useState(false);

  const getStatusIcon = (status) => {
    const icons = {
      success: '✓',
      failed: '✗',
      blocked: '⛔',
      running: '⏳',
      pending_confirmation: '❓',
      info: 'ℹ'
    };
    return icons[status] || '•';
  };

  const getStatusClass = (status) => {
    return `log-${status}`;
  };

  const formatTime = (timestamp) => {
    try {
      return new Date(timestamp).toLocaleTimeString('fr-FR');
    } catch {
      return timestamp;
    }
  };

  return (
    <div className="audit-log">
      <div
        className="audit-header"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <h3>Journal d'audit</h3>
        <span className="toggle-icon">{isExpanded ? '−' : '+'}</span>
      </div>
      {isExpanded && (
        <div className="audit-entries">
          {entries.length === 0 ? (
            <p className="empty-message">Aucun evenement</p>
          ) : (
            entries.slice().reverse().map((entry, index) => (
              <div key={index} className={`audit-entry ${getStatusClass(entry.status)}`}>
                <span className="audit-icon">{getStatusIcon(entry.status)}</span>
                <span className="audit-time">{formatTime(entry.timestamp)}</span>
                <span className="audit-action">{entry.action_type}</span>
                <span className="audit-desc">{entry.description}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export default AuditLog;
