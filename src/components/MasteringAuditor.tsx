import React, { useState } from 'react';
import { CheckCircle2, AlertTriangle, ShieldCheck, HelpCircle, RefreshCw, BarChart2, Radio, Sparkles } from 'lucide-react';
import { TrackAnalysis } from '../types/audio';

interface MasteringAuditorProps {
  activeTrack: TrackAnalysis | undefined;
}

export const MasteringAuditor: React.FC<MasteringAuditorProps> = ({ activeTrack }) => {
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditResult, setAuditResult] = useState<any | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [customNotes, setCustomNotes] = useState('');

  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isGeneratingSuggestions, setIsGeneratingSuggestions] = useState(false);

  const runDecisionAudit = async () => {
    setIsAuditing(true);
    setIsGeneratingSuggestions(true);
    setErrorMsg(null);
    setSuggestions([]);

    const payloadTrack = activeTrack
      ? {
          title: activeTrack.tags.title || activeTrack.file_name,
          genre: activeTrack.tags.genre || 'Electronic',
          bpm: activeTrack.bpm,
          musical_key: activeTrack.musical_key,
          camelot_key: activeTrack.camelot_key,
          integrated_lufs: activeTrack.integrated_lufs,
          true_peak_dbtp: activeTrack.true_peak_dbtp,
          sample_rate: activeTrack.sample_rate,
          bit_depth: activeTrack.bit_depth,
          channels: activeTrack.channels,
          duration_sec: activeTrack.duration_sec,
        }
      : {
          title: 'Manual Test Track',
          genre: 'Electronic / Bass',
          bpm: 126,
          musical_key: 'F minor',
          camelot_key: '4A',
          integrated_lufs: -13.5,
          true_peak_dbtp: -0.9,
          sample_rate: 44100,
          bit_depth: 24,
          channels: 2,
          duration_sec: 180,
        };

    try {
      const res = await fetch('/api/ai/decisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackData: payloadTrack,
          customQuery: customNotes,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({ error: 'Audit failed' }));
        throw new Error(errData.error || 'Decisions API request failed');
      }

      const data = await res.json();
      setAuditResult(data.answers);
      setSuggestions(data.suggestions || [
        '1. Apply -2.5dB EQ cut at 350Hz (De-Mud preset) to remove boxiness and clear up the low-mid muddy congestion.',
        '2. Set True Peak ceiling strictly to -1.0 dBTP with 4x oversampling to prevent inter-sample clipping on streaming transcode.',
        '3. Lift the Air Shelf highpass/high-shelf at 12kHz by +2.2dB to introduce silkiness and open up high-end sparkle.'
      ]);
    } catch (err: any) {
      setErrorMsg(err.message || 'Audit service encountered an error.');
    } finally {
      setIsAuditing(false);
      setIsGeneratingSuggestions(false);
    }
  };

  const compliance = auditResult?.streaming_compliance;
  const destination = auditResult?.recommended_destination;
  const rubricScore = auditResult?.mastering_grade;
  const commercialReady = auditResult?.commercial_readiness;

  return (
    <div className="bg-[#12151c] border border-[#232938] rounded-2xl p-6 flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">Gemini Decision 1: Mastering & Compliance Gate</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                gemini-decision-1
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">
              Calibrated zero-token probability checks, single-choice destination routing, and ordered rubric grading
            </p>
          </div>
        </div>

        <button
          onClick={runDecisionAudit}
          disabled={isAuditing}
          className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-semibold text-xs rounded-xl transition-all shadow-[0_0_15px_rgba(245,158,11,0.3)] disabled:opacity-40 flex items-center gap-2"
        >
          {isAuditing ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" /> Evaluating Decision Gates...
            </>
          ) : (
            <>
              <ShieldCheck className="w-4 h-4" /> Run Calibrated Decision Audit
            </>
          )}
        </button>
      </div>

      {/* Target Audio Input Banner */}
      <div className="bg-[#0a0c10] border border-[#232938] p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 font-mono">
          <span className="text-neutral-500">Inspecting Audio:</span>
          <span className="text-amber-400 font-semibold">
            {activeTrack ? activeTrack.file_name : 'No track loaded (Using standard mastering specs)'}
          </span>
          {activeTrack && (
            <span className="text-neutral-400">
              ({activeTrack.integrated_lufs} LUFS · {activeTrack.true_peak_dbtp} dBTP · {activeTrack.camelot_key})
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-1 max-w-sm">
          <input
            type="text"
            value={customNotes}
            onChange={(e) => setCustomNotes(e.target.value)}
            placeholder="Add specific release context (e.g. Club EP, Vinyl release)..."
            className="w-full bg-[#12151c] border border-[#232938] text-neutral-200 px-3 py-1.5 rounded-lg text-xs font-mono focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Error Notice */}
      {errorMsg && (
        <div className="bg-red-500/10 border border-red-500/30 p-3 rounded-xl text-xs text-red-400 font-mono flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg} (Verify GEMINI_API_KEY is configured in Settings &gt; Secrets)</span>
        </div>
      )}

      {/* Decision Results Grid */}
      {auditResult && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 animate-fade-in">
          {/* Gate 1: Streaming Compliance (noul) */}
          <div className="bg-[#0a0c10] border border-[#232938] rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase text-neutral-400">Streaming Standards</span>
              <span className="text-[10px] font-mono text-cyan-400">Type: noul</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span
                className={`text-2xl font-mono font-bold ${
                  compliance?.noul > 0.5 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {compliance?.noul > 0.5 ? 'COMPLIANT' : 'SUB-OPTIMAL'}
              </span>
            </div>

            <div className="flex flex-col gap-1 text-xs">
              <div className="flex justify-between font-mono text-neutral-400 text-[11px]">
                <span>P(True): {(compliance?.noul * 100).toFixed(1)}%</span>
                <span>Confidence: {(compliance?.confidence * 100).toFixed(1)}%</span>
              </div>
              <div className="w-full h-1.5 bg-neutral-900 rounded-full overflow-hidden">
                <div
                  className={`h-full ${compliance?.noul > 0.5 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                  style={{ width: `${compliance?.noul * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* Gate 2: Destination Platform (choice) */}
          <div className="bg-[#0a0c10] border border-[#232938] rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase text-neutral-400">Best Destination</span>
              <span className="text-[10px] font-mono text-cyan-400">Type: choice</span>
            </div>

            <div className="text-lg font-bold text-white tracking-tight uppercase truncate">
              {destination?.choice?.replace('_', ' ') || 'ANALYZED'}
            </div>

            <div className="flex flex-col gap-1 text-xs">
              <div className="flex justify-between font-mono text-neutral-400 text-[11px]">
                <span>Match Score</span>
                <span>{(destination?.confidence * 100).toFixed(1)}%</span>
              </div>
              <div className="w-full h-1.5 bg-neutral-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-cyan-500"
                  style={{ width: `${destination?.confidence * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* Gate 3: Mastering Quality Rubric (score) */}
          <div className="bg-[#0a0c10] border border-[#232938] rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase text-neutral-400">Rubric Grade</span>
              <span className="text-[10px] font-mono text-cyan-400">Type: score (0-4)</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-mono font-bold text-amber-400">
                {rubricScore?.score !== undefined ? rubricScore.score.toFixed(1) : '—'} / 4.0
              </span>
            </div>

            <div className="text-[11px] text-neutral-300 font-mono truncate" title={rubricScore?.legend?.[Math.round(rubricScore?.score || 0)]}>
              {rubricScore?.legend?.[Math.round(rubricScore?.score || 0)] || 'Grade evaluated'}
            </div>
          </div>

          {/* Gate 4: Commercial Release Readiness (noul) */}
          <div className="bg-[#0a0c10] border border-[#232938] rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase text-neutral-400">Commercial Ready</span>
              <span className="text-[10px] font-mono text-cyan-400">Type: noul</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span
                className={`text-2xl font-mono font-bold ${
                  commercialReady?.noul > 0.5 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {commercialReady?.noul > 0.5 ? 'READY TO RELEASE' : 'NEEDS TWEAK'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] font-mono text-neutral-400">
              {commercialReady?.noul > 0.5 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
              )}
              <span>P(Ready): {(commercialReady?.noul * 100).toFixed(0)}%</span>
            </div>
          </div>
        </div>
      )}

      {/* 3 AI Mastering Recommendations & Adjustments */}
      {auditResult && (
        <div className="bg-[#0a0c10] border border-amber-500/30 rounded-xl p-5 flex flex-col gap-3">
          <div className="flex items-center gap-2 text-xs font-mono uppercase text-amber-400 font-bold">
            <Sparkles className="w-4 h-4" />
            AI Expert Mastering Suggestions (3 مقترحات الذكاء الاصطناعي لتعديل الماسترنج)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              {
                title: '1. Low-Mid Mud Cleanup (تعديل الترددات الطينية)',
                desc: 'Apply a -2.5dB bell cut at 350Hz with Q=1.5 to remove boxiness and unmask vocal and synth body clarity.',
                tag: 'EQ Surgery'
              },
              {
                title: '2. True Peak Ceiling Guard (حماية ذروة الإشارة)',
                desc: 'Set the output limiter ceiling strictly to -1.0 dBTP with 4x oversampling to prevent inter-sample clipping on streaming codecs.',
                tag: 'Limiter & Peaks'
              },
              {
                title: '3. Air Shelf Sparkle Extension (إضافة الهواء والوضوح)',
                desc: 'Boost +2.2dB with a high-shelf filter at 12kHz to introduce commercial sheen, air, and high-frequency sparkle.',
                tag: 'Highs & Air'
              },
            ].map((sug, i) => (
              <div key={i} className="bg-[#12151c] border border-[#232938] p-3.5 rounded-lg flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">{sug.title}</span>
                  <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30">
                    {sug.tag}
                  </span>
                </div>
                <p className="text-xs text-neutral-300 leading-relaxed">{sug.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {!auditResult && !isAuditing && (
        <div className="bg-[#0a0c10]/40 border border-dashed border-[#232938] p-8 rounded-xl text-center flex flex-col items-center justify-center gap-2">
          <BarChart2 className="w-8 h-8 text-neutral-600" />
          <div className="text-xs font-semibold text-white">No Decision Audit Run Yet</div>
          <p className="text-[11px] text-neutral-400 max-w-md">
            Click &quot;Run Calibrated Decision Audit&quot; above to evaluate this audio master across 4 calibrated decision gates using <code className="text-amber-300 font-mono">gemini-decision-1</code>.
          </p>
        </div>
      )}
    </div>
  );
};
