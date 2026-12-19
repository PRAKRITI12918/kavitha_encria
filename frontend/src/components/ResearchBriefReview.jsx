import { useEffect, useState } from 'react';
import { ExternalLink, FileEdit, Sparkles } from 'lucide-react';

export default function ResearchBriefReview({
  brief,
  sourcesById,
  busy,
  onSaveBrief,
  onGenerateBlog,
}) {
  const [title, setTitle] = useState(brief?.recommendedTitle || '');
  const [summary, setSummary] = useState(brief?.executiveSummary || '');
  const [focusNotes, setFocusNotes] = useState('');
  const [savingBrief, setSavingBrief] = useState(false);

  useEffect(() => {
    setTitle(brief?.recommendedTitle || '');
    setSummary(brief?.executiveSummary || '');
  }, [brief?.id, brief?.recommendedTitle, brief?.executiveSummary]);

  if (!brief) {
    return null;
  }

  const findings = Array.isArray(brief.keyFindings) ? brief.keyFindings : [];
  const outlineSections = Array.isArray(brief.outlineSections) ? brief.outlineSections : [];
  const gaps = Array.isArray(brief.gapsAndOpenQuestions) ? brief.gapsAndOpenQuestions : [];

  const handleSave = async () => {
    if (savingBrief || busy) return;
    setSavingBrief(true);
    try {
      await onSaveBrief({
        recommendedTitle: title,
        executiveSummary: summary,
        keyFindings: findings,
        outlineSections,
        gapsAndOpenQuestions: gaps,
      });
    } finally {
      setSavingBrief(false);
    }
  };

  return (
    <section
      aria-labelledby="research-brief-heading"
      className="kavitha-card space-y-6 rounded-xl border-l-2 border-l-[#BD0000] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5E5] pb-4">
        <div>
          <h2 id="research-brief-heading" className="font-serif text-lg font-semibold text-[#0A0A0A]">
            Source-Backed Research Brief
          </h2>
          <p className="mt-0.5 text-xs text-[#71717A]">
            Review verified claims, source links, and outline before generating your blog draft.
          </p>
        </div>
        <button
          type="button"
          disabled={savingBrief || busy}
          onClick={handleSave}
          className="kavitha-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
        >
          <FileEdit className="h-3.5 w-3.5" />
          <span>{savingBrief ? 'Saving…' : 'Save brief edits'}</span>
        </button>
      </div>

      <div className="space-y-4">
        <div>
          <label htmlFor="brief-title-input" className="block text-sm font-medium text-[#0A0A0A]">
            Recommended blog title
          </label>
          <input
            id="brief-title-input"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="kavitha-input mt-1 w-full rounded-lg px-3 py-2 text-sm font-medium"
          />
        </div>

        <div>
          <label htmlFor="brief-summary-input" className="block text-sm font-medium text-[#0A0A0A]">
            Executive summary
          </label>
          <textarea
            id="brief-summary-input"
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className="kavitha-input mt-1 w-full rounded-lg px-3 py-2 text-sm leading-relaxed"
          />
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-[#0A0A0A]">
          Verified key findings ({findings.length})
        </h3>
        {findings.length === 0 ? (
          <p className="text-xs text-[#71717A]">
            No source-backed findings recorded yet. Check Gaps &amp; Open Questions below.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {findings.map((claim, idx) => (
              <li key={claim.id || idx} className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5">
                <p className="text-sm text-[#0A0A0A]">{claim.statement}</p>
                {claim.quoteOrContext && (
                  <p className="mt-1 text-xs italic text-[#4A4A4F]">{claim.quoteOrContext}</p>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(claim.sourceIds || []).map((srcId) => {
                    const src = sourcesById.get(srcId);
                    return src ? (
                      <a
                        key={srcId}
                        href={src.canonicalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-[#BD0000]/25 bg-[#FEF2F2] px-2.5 py-0.5 text-[11px] font-medium text-[#BD0000] hover:underline"
                      >
                        <span>{src.domain || src.title}</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    ) : null;
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {outlineSections.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-[#0A0A0A]">Proposed article outline</h3>
          <ol className="space-y-2">
            {outlineSections.map((sec, idx) => (
              <li key={idx} className="rounded-lg border border-[#E5E5E5] bg-[#FFFFFF] p-3">
                <p className="text-sm font-medium text-[#0A0A0A]">
                  {idx + 1}. {sec.heading}
                </p>
                {sec.goal && <p className="mt-0.5 text-xs text-[#4A4A4F]">{sec.goal}</p>}
                {Array.isArray(sec.keyPoints) && sec.keyPoints.length > 0 && (
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-[#4A4A4F]">
                    {sec.keyPoints.map((kp, kpIdx) => (
                      <li key={kpIdx}>{kp}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {gaps.length > 0 && (
        <div className="space-y-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#4A4A4F]">
            Gaps &amp; unverified questions
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-xs text-[#4A4A4F]">
            {gaps.map((gap, idx) => (
              <li key={idx}>{gap}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-3 border-t border-[#E5E5E5] pt-4">
        <div>
          <label htmlFor="draft-focus-notes" className="block text-xs font-medium text-[#4A4A4F]">
            Optional angle or audience notes for this draft
          </label>
          <input
            id="draft-focus-notes"
            type="text"
            value={focusNotes}
            onChange={(e) => setFocusNotes(e.target.value)}
            placeholder="e.g., Focus on Java 21 examples for beginners transitioning from arrays."
            className="kavitha-input mt-1 w-full rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() =>
            onGenerateBlog({
              titleOverride: title.trim() || undefined,
              customFocusNotes: focusNotes.trim() || undefined,
            })
          }
          className="kavitha-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          <span>Generate Blog Draft</span>
        </button>
      </div>
    </section>
  );
}
