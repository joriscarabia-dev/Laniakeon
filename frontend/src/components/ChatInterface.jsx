import React, { useState, useRef, useEffect } from 'react';

function ChatInterface({ onSend, isConnected, currentState }) {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: 'Bonjour ! Je suis votre AI Agent. Decrivez moi la tache que vous souhaitez que j\'effectue.'
    }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim() || isLoading || !isConnected) return;

    const userMessage = { role: 'user', content: input };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      const result = await onSend(input);
      const assistantMessage = {
        role: 'assistant',
        content: result.message || 'Tache executee',
        tasks: result.tasks,
        results: result.results
      };
      setMessages(prev => [...prev, assistantMessage]);
    } catch (err) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: `Erreur: ${err.message}`,
        isError: true
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const getStateLabel = (state) => {
    const labels = {
      idle: 'En attente',
      thinking: 'Reflexion...',
      planning: 'Planification...',
      executing: 'Execution...',
      waiting_confirmation: 'Confirmation requise',
      completed: 'Termine',
      failed: 'Erreur'
    };
    return labels[state] || state;
  };

  return (
    <div className="chat-interface">
      <div className="chat-header">
        <span className="chat-title">Conversation</span>
        <span className={`state-badge state-${currentState}`}>
          {getStateLabel(currentState)}
        </span>
      </div>

      <div className="messages-container">
        {messages.map((msg, index) => (
          <div
            key={index}
            className={`message ${msg.role} ${msg.isError ? 'error' : ''}`}
          >
            <div className="message-content">{msg.content}</div>
            {msg.tasks && msg.tasks.length > 0 && (
              <div className="message-tasks">
                {msg.tasks.map((task, i) => (
                  <div key={i} className="task-item">
                    <span className="task-status">{task.status}</span>
                    <span className="task-desc">{task.description}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {isLoading && (
          <div className="message assistant loading">
            <div className="typing-indicator">
              <span></span><span></span><span></span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <form className="chat-input" onSubmit={handleSubmit}>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={isConnected ? "Decrivez votre demande..." : "Backend non connecte"}
          disabled={!isConnected || isLoading}
        />
        <button
          type="submit"
          disabled={!isConnected || isLoading || !input.trim()}
        >
          Envoyer
        </button>
      </form>
    </div>
  );
}

export default ChatInterface;
