import React, { useState, useRef } from 'react';
import { FileText, Upload, RefreshCw, AlertCircle, CheckCircle2, FileSpreadsheet, Send } from 'lucide-react';

export const DocAnalyzer: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisOutput, setAnalysisOutput] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [customQuestion, setCustomQuestion] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
      setAnalysisOutput(null);
      setErrorMsg(null);
    }
  };

  const handleAnalyze = async () => {
    if (!selectedFile) return;
    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const res = reader.result as string;
          // Strip data url prefix
          const base64 = res.split(',')[1];
          resolve(base64);
        };
        reader.onerror = reject;
      });
      reader.readAsDataURL(selectedFile);

      const base64Data = await base64Promise;
      const mimeType = selectedFile.type || getMimeFromExtension(selectedFile.name);

      const res = await fetch('/api/ai/analyze-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64Data,
          mimeType,
          fileName: selectedFile.name,
          userPrompt: customQuestion,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({ error: 'Analysis failed' }));
        throw new Error(data.error || 'Server rejected document');
      }

      const result = await res.json();
      setAnalysisOutput(result.analysis);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to analyze document.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  function getMimeFromExtension(name: string): string {
    const ext = name.split('.').pop()?.toLowerCase();
    switch (ext) {
      case 'pdf':
        return 'application/pdf';
      case 'docx':
        return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      case 'xlsx':
        return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      case 'pptx':
        return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
      default:
        return 'application/pdf';
    }
  }

  return (
    <div className="bg-[#12151c] border border-[#232938] rounded-2xl p-6 flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">Gemini 4 Hydrogen: Studio Document & Cue Sheet Analyzer</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                gemini-4-hydrogen
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">
              Upload music contracts, mastering cue sheets, lyrics sheets, or release spreadsheets (PDF, DOCX, XLSX, PPTX)
            </p>
          </div>
        </div>
      </div>

      {/* Upload Zone & Custom Question */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-[#232938] hover:border-amber-500/60 bg-[#0a0c10] rounded-xl p-5 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors text-center"
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".pdf,.docx,.xlsx,.pptx"
            className="hidden"
          />
          <div className="w-10 h-10 rounded-xl bg-[#181c26] border border-[#232938] flex items-center justify-center text-amber-400">
            {selectedFile ? <FileSpreadsheet className="w-5 h-5" /> : <Upload className="w-5 h-5" />}
          </div>
          <div>
            <div className="text-xs font-semibold text-white">
              {selectedFile ? selectedFile.name : 'Choose Document (PDF, DOCX, XLSX, PPTX)'}
            </div>
            <div className="text-[11px] text-neutral-400 font-mono mt-0.5">
              {selectedFile ? `${(selectedFile.size / 1024).toFixed(1)} KB` : 'Click to select from your computer'}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 justify-between">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-mono uppercase text-neutral-400">
              Specific Query / Question (Optional)
            </label>
            <input
              type="text"
              value={customQuestion}
              onChange={(e) => setCustomQuestion(e.target.value)}
              placeholder="e.g. Extract all ISRC codes and composer royalty shares..."
              className="bg-[#0a0c10] border border-[#232938] text-xs font-mono text-white p-2.5 rounded-lg focus:outline-none focus:border-amber-500"
            />
          </div>

          <button
            onClick={handleAnalyze}
            disabled={!selectedFile || isAnalyzing}
            className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-semibold text-xs rounded-xl transition-all shadow-[0_0_12px_rgba(245,158,11,0.25)] disabled:opacity-40 flex items-center justify-center gap-2"
          >
            {isAnalyzing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" /> Analyzing with gemini-4-hydrogen...
              </>
            ) : (
              <>
                <Send className="w-4 h-4" /> Analyze Document
              </>
            )}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-500/10 border border-red-500/30 p-3 rounded-xl text-xs text-red-400 font-mono flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {analysisOutput && (
        <div className="bg-[#0a0c10] border border-[#232938] rounded-xl p-5 flex flex-col gap-3 animate-fade-in">
          <div className="flex items-center justify-between border-b border-[#232938] pb-2 text-xs">
            <span className="font-mono text-amber-400 font-semibold">Structured Document Findings</span>
            <span className="font-mono text-neutral-500">{selectedFile?.name}</span>
          </div>
          <div className="text-xs text-neutral-200 leading-relaxed font-sans whitespace-pre-wrap select-text">
            {analysisOutput}
          </div>
        </div>
      )}
    </div>
  );
};
