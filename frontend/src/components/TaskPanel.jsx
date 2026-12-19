import React from 'react';

function TaskPanel({ tasks, onConfirm }) {
  const getStatusClass = (status) => {
    const classes = {
      pending: 'status-pending',
      in_progress: 'status-progress',
      completed: 'status-completed',
      failed: 'status-failed',
      blocked: 'status-blocked'
    };
    return classes[status] || '';
  };

  const getStatusLabel = (status) => {
    const labels = {
      pending: 'En attente',
      in_progress: 'En cours',
      completed: 'Termine',
      failed: 'Echoue',
      blocked: 'Bloque'
    };
    return labels[status] || status;
  };

  return (
    <div className="task-panel">
      <h3>Taches</h3>
      <div className="task-list">
        {tasks.length === 0 ? (
          <p className="empty-message">Aucune tache en cours</p>
        ) : (
          tasks.map((task) => (
            <div key={task.id} className={`task-card ${getStatusClass(task.status)}`}>
              <div className="task-header">
                <span className="task-id">{task.id}</span>
                <span className={`task-status-badge ${getStatusClass(task.status)}`}>
                  {getStatusLabel(task.status)}
                </span>
              </div>
              <div className="task-description">{task.description}</div>
              {task.tool && (
                <div className="task-tool">Outil: {task.tool}</div>
              )}
              {task.status === 'blocked' && task.requires_confirmation && (
                <div className="task-actions">
                  <button
                    className="btn-confirm"
                    onClick={() => onConfirm(task.id, true)}
                  >
                    Confirmer
                  </button>
                  <button
                    className="btn-reject"
                    onClick={() => onConfirm(task.id, false)}
                  >
                    Refuser
                  </button>
                </div>
              )}
              {task.error && (
                <div className="task-error">{task.error}</div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default TaskPanel;
