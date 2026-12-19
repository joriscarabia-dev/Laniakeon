import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import ChatInterface from './components/ChatInterface';
import TaskPanel from './components/TaskPanel';
import StatusBar from './components/StatusBar';
import AuditLog from './components/AuditLog';

const API_URL = 'http://localhost:8000';

function App() {
  const [status, setStatus] = useState({ state: 'idle', queue_length: 0 });
  const [tasks, setTasks] = useState([]);
  const [auditLog, setAuditLog] = useState([]);
  const [isConnected, setIsConnected] = useState(false);

  // Verifier la connexion au backend
  useEffect(() => {
    const checkConnection = async () => {
      try {
        await axios.get(`${API_URL}/status`);
        setIsConnected(true);
        fetchStatus();
        fetchTasks();
        fetchAuditLog();
      } catch (err) {
        setIsConnected(false);
        console.log('Backend non accessible:', err.message);
      }
    };

    checkConnection();
    const interval = setInterval(checkConnection, 5000);
    return () => clearInterval(interval);
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await axios.get(`${API_URL}/status`);
      setStatus(res.data);
    } catch (err) {
      console.error('Erreur status:', err);
    }
  }, []);

  const fetchTasks = useCallback(async () => {
    try {
      const res = await axios.get(`${API_URL}/tasks`);
      setTasks(res.data.tasks || []);
    } catch (err) {
      console.error('Erreur tasks:', err);
    }
  }, []);

  const fetchAuditLog = useCallback(async () => {
    try {
      const res = await axios.get(`${API_URL}/audit?limit=20`);
      setAuditLog(res.data.entries || []);
    } catch (err) {
      console.error('Erreur audit:', err);
    }
  }, []);

  const sendRequest = async (message) => {
    try {
      const res = await axios.post(`${API_URL}/execute`, { request: message });
      fetchStatus();
      fetchTasks();
      fetchAuditLog();
      return res.data;
    } catch (err) {
      console.error('Erreur execute:', err);
      throw err;
    }
  };

  const confirmTask = async (taskId, confirmed) => {
    try {
      await axios.post(`${API_URL}/confirm`, { task_id: taskId, confirmed });
      fetchStatus();
      fetchTasks();
      fetchAuditLog();
    } catch (err) {
      console.error('Erreur confirm:', err);
    }
  };

  const resetAgent = async () => {
    try {
      await axios.post(`${API_URL}/reset`);
      fetchStatus();
      fetchTasks();
      fetchAuditLog();
    } catch (err) {
      console.error('Erreur reset:', err);
    }
  };

  // Refresh periodique
  useEffect(() => {
    if (!isConnected) return;
    const interval = setInterval(() => {
      fetchStatus();
      fetchTasks();
      fetchAuditLog();
    }, 2000);
    return () => clearInterval(interval);
  }, [isConnected, fetchStatus, fetchTasks, fetchAuditLog]);

  return (
    <div className="app">
      <header className="app-header">
        <h1>AI Agent</h1>
        <div className={`connection-status ${isConnected ? 'connected' : 'disconnected'}`}>
          {isConnected ? 'Connecte' : 'Deconnecte'}
        </div>
      </header>

      <StatusBar status={status} onReset={resetAgent} />

      <main className="app-main">
        <section className="chat-section">
          <ChatInterface
            onSend={sendRequest}
            isConnected={isConnected}
            currentState={status.state}
          />
        </section>

        <aside className="sidebar">
          <TaskPanel
            tasks={tasks}
            onConfirm={confirmTask}
          />
          <AuditLog entries={auditLog} />
        </aside>
      </main>
    </div>
  );
}

export default App;
