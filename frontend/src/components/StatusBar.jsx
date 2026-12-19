import React from 'react';

function StatusBar({ status, onReset }) {
  const getStateColor = (state) => {
    const colors = {
      idle: '#6c757d',
      thinking: '#17a2b8',
      planning: '#ffc107',
      executing: '#28a745',
      waiting_confirmation: '#fd7e14',
      completed: '#28a745',
      failed: '#dc3545'
    };
    return colors[state] || '#6c757d';
  };

  const getStateLabel = (state) => {
    const labels = {
      idle: 'Inactif',
      thinking: 'Reflexion',
      planning: 'Planification',
      executing: 'Execution',
      waiting_confirmation: 'Attente confirmation',
      completed: 'Termine',
      failed: 'Erreur'
    };
    return labels[state] || state;
  };

  return (
    <div className="status-bar">
      <div className="status-item">
        <span className="status-label">Etat:</span>
        <span
          className="status-value"
          style={{ color: getStateColor(status.state) }}
        >
          {getStateLabel(status.state)}
        </span>
      </div>
      <div className="status-item">
        <span className="status-label">Taches en file:</span>
        <span className="status-value">{status.queue_length || 0}</span>
      </div>
      <button className="btn-reset" onClick={onReset}>
        Reinitialiser
      </button>
    </div>
  );
}

export default StatusBar;
