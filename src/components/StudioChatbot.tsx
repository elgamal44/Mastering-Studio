import React, { useState, useRef, useEffect } from 'react';
import { Bot, Send, Trash2, RefreshCw, Sparkles, User, AlertCircle } from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
}

export const StudioChatbot: React.FC = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'Welcome to the **Eslam Audio Studio Hub**. I am your Chief Mastering Engineer and Acoustic Consultant. Ask me anything about EBU R128 loudness standards, True Peak limiting, Camelot wheel harmonic mixing, EQ carving, dynamic range, or Suno prompt architecture.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [modelChoice, setModelChoice] = useState<string>('gemini-4-hydrogen');
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isSending]);

  const handleSendMessage = async (customPrompt?: string) => {
    const textToSend = customPrompt || inputText;
    if (!textToSend.trim() || isSending) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: textToSend.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const updatedHistory = [...messages, userMsg];
    setMessages(updatedHistory);
    if (!customPrompt) setInputText('');
    setIsSending(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: updatedHistory.map(m => ({ role: m.role, text: m.text })),
          modelChoice,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({ error: 'Chat failed' }));
        throw new Error(errData.error || 'Chatbot request failed');
      }

      const data = await res.json();
      const modelReply: ChatMessage = {
        id: `model-${Date.now()}`,
        role: 'model',
        text: data.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages(prev => [...prev, modelReply]);
    } catch (err: any) {
      setErrorMsg(err.message || 'Chatbot service encountered an error.');
    } finally {
      setIsSending(false);
    }
  };

  const clearChat = () => {
    setMessages([
      {
        id: 'welcome',
        role: 'model',
        text: 'Chat history cleared. How can I assist with your audio engineering or mastering workflow?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  return (
    <div className="bg-[#12151c] border border-[#232938] rounded-2xl p-6 flex flex-col gap-4 h-[650px]">
      {/* Header & Model Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232938] pb-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Lead Audio Engineer AI Consultant</h2>
            <p className="text-xs text-neutral-400">
              Multi-turn domain reasoning grounded in acoustic engineering, DSP, and mastering standards
            </p>
          </div>
        </div>

        {/* Model Selector & Clear Button */}
        <div className="flex items-center gap-2">
          <select
            value={modelChoice}
            onChange={(e) => setModelChoice(e.target.value)}
            className="bg-[#0a0c10] border border-[#232938] text-xs font-mono text-neutral-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-amber-500"
          >
            <option value="gemini-4-hydrogen">gemini-4-hydrogen (General Studio)</option>
            <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Fast Queries)</option>
            <option value="gemini-4-carbon">gemini-4-carbon (Deep Acoustic Reasoning)</option>
            <option value="gemini-4-neon">gemini-4-neon (Complex Interactive Tasks)</option>
          </select>

          <button
            onClick={clearChat}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-[#181c26] transition-colors border border-[#232938]"
            title="Clear Chat History"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Suggested Quick Prompts */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-[11px] font-mono shrink-0">
        <span className="text-neutral-500 uppercase shrink-0">Quick Topics:</span>
        {[
          'Spotify -14 LUFS compliance check',
          'Harmonic Camelot transition from 4A',
          'True Peak limiting without distortion',
          'Suno prompt structure for Melodic Techno',
        ].map(topic => (
          <button
            key={topic}
            onClick={() => handleSendMessage(topic)}
            disabled={isSending}
            className="px-2.5 py-1 bg-[#0a0c10] hover:bg-[#181c26] border border-[#232938] text-neutral-300 hover:text-white rounded-lg whitespace-nowrap transition-colors shrink-0 disabled:opacity-40"
          >
            {topic}
          </button>
        ))}
      </div>

      {/* Scrollable Chat History */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto pr-2 flex flex-col gap-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex items-start gap-3 ${m.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
          >
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                m.role === 'user'
                  ? 'bg-amber-500 text-neutral-950 font-bold'
                  : 'bg-[#181c26] border border-[#232938] text-amber-400'
              }`}
            >
              {m.role === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
            </div>

            <div
              className={`max-w-[85%] rounded-2xl p-3.5 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'bg-amber-500 text-neutral-950 font-medium'
                  : 'bg-[#0a0c10] border border-[#232938] text-neutral-200'
              }`}
            >
              <div className="whitespace-pre-wrap font-sans">{m.text}</div>
              <div
                className={`text-[10px] font-mono mt-1 ${
                  m.role === 'user' ? 'text-neutral-900/70 text-right' : 'text-neutral-500'
                }`}
              >
                {m.timestamp}
              </div>
            </div>
          </div>
        ))}

        {isSending && (
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-lg bg-[#181c26] border border-[#232938] flex items-center justify-center text-amber-400">
              <Bot className="w-4 h-4" />
            </div>
            <div className="bg-[#0a0c10] border border-[#232938] px-4 py-2.5 rounded-2xl text-xs font-mono text-neutral-400 flex items-center gap-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
              <span>Analyzing acoustic parameters ({modelChoice})...</span>
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="bg-red-500/10 border border-red-500/30 p-2.5 rounded-xl text-xs text-red-400 font-mono flex items-center gap-2 shrink-0">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Input Form */}
      <div className="pt-2 border-t border-[#232938] flex items-center gap-2 shrink-0">
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSendMessage()}
          placeholder="Ask a technical mastering, acoustic, or Suno prompt question..."
          className="flex-1 bg-[#0a0c10] border border-[#232938] text-xs font-mono text-white px-4 py-3 rounded-xl focus:outline-none focus:border-amber-500"
        />
        <button
          onClick={() => handleSendMessage()}
          disabled={!inputText.trim() || isSending}
          className="px-5 py-3 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs rounded-xl transition-all shadow-[0_0_12px_rgba(245,158,11,0.25)] disabled:opacity-40 flex items-center gap-1.5"
        >
          <Send className="w-4 h-4" /> Send
        </button>
      </div>
    </div>
  );
};
