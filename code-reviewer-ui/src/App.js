import React, { useState } from 'react';
import './App.css';

function normalizeResponse(data) {
  if (!data) return null;

  const stripStack = (text) => {
    if (!text) return "";
    return text
      .split("\n")
      .filter(line =>
        !line.includes("com.github") &&
        !line.includes("org.springframework") &&
        !line.includes("java.base") &&
        !line.includes(".java:") &&
        !line.includes("org.apache") &&
        !line.includes("jakarta.") &&
        !line.toLowerCase().includes("problem stacktrace") &&
        !line.trim().startsWith("at ")
      )
      .join("\n")
      .trim();
  };

  // If backend sent: {analysis: "...", issues: [...], aiReview: "..." }
  if (data.analysis && Array.isArray(data.issues)) {
    return {
      rawAnalysisText: stripStack(data.analysis),
      styleIssues: [],
      potentialBugs: data.issues.map(i => stripStack(i.detail || i)),
      complexityScore: data.complexityScore ?? null,
      // NEW: include AI review (sanitized)
      aiReview: stripStack(data.aiReview ?? "")
    };
  }

  // If backend returned the convenience fields we expect already
  if (typeof data.rawAnalysisText === 'string' || Array.isArray(data.potentialBugs)) {
    return {
      rawAnalysisText: stripStack(data.rawAnalysisText ?? data.analysis ?? ""),
      styleIssues: data.styleIssues ?? [],
      potentialBugs: (data.potentialBugs ?? []).map(item => stripStack(item || "")),
      complexityScore: data.complexityScore ?? null,
      aiReview: stripStack(data.aiReview ?? "")
    };
  }

  // Fallback for unknown shapes
  return {
    rawAnalysisText: stripStack(JSON.stringify(data)),
    styleIssues: [],
    potentialBugs: [],
    complexityScore: null,
    aiReview: stripStack(data.aiReview ?? "")
  };
}

function App() {
  const [code, setCode] = useState('public void main() {\n  // Your Java code here...\n}');
  const [analysisRaw, setAnalysisRaw] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleAnalyze = async () => {
    setIsLoading(true);
    setAnalysis(null);
    setAnalysisRaw(null);
    setError('');

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });

      const text = await response.text();

      if (!response.ok) {
        let serverMsg = text;
        try {
          const parsed = JSON.parse(text);
          serverMsg = parsed.error ?? parsed.message ?? JSON.stringify(parsed);
        } catch (e) {}
        throw new Error(`Server returned ${response.status}: ${serverMsg}`);
      }

      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        data = { analysis: text, issues: [] };
      }

      setAnalysisRaw(data);
      const normalized = normalizeResponse(data);
      setAnalysis(normalized);

    } catch (err) {
      console.error('Analyze error:', err);
      setError(`Failed to get analysis. Is the Java backend running and reachable at http://localhost:8080? (${err.message})`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="App">
      <header className="app-header">
        <h1>CodeGuard AI</h1>
        <p>Your Intelligent Code Review Assistant</p>
      </header>

      <main className="app-main">
        <div className="editor-container">
          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Paste your code here..."
            rows={14}
          />
          <button onClick={handleAnalyze} disabled={isLoading}>
            {isLoading ? 'Analyzing...' : 'Analyze Code'}
          </button>
        </div>

        {error && <p className="error-message">{error}</p>}

        {analysis && (
          <div className="results-container">
            <h2>Analysis Results</h2>

            <div className="results-box">

              {analysis.rawAnalysisText && (
                <div className="raw-analysis">
                  <strong>Summary:</strong>
                  <pre style={{ whiteSpace: 'pre-wrap' }}>{analysis.rawAnalysisText}</pre>
                </div>
              )}

              <h3>Style Issues:</h3>
              {analysis.styleIssues && analysis.styleIssues.length > 0 ? (
                <ul>{analysis.styleIssues.map((item, i) => <li key={i}>{item}</li>)}</ul>
              ) : <p>None found.</p>}

              <h3>Potential Bugs:</h3>
              {analysis.potentialBugs && analysis.potentialBugs.length > 0 ? (
                <ul>
                  {analysis.potentialBugs
                    .filter(item => item && item.trim() !== "")
                    .map((item, i) => <li key={i}>{item}</li>)}
                </ul>
              ) : <p>None found.</p>}

              <h3>Complexity Score:</h3>
              <p>{analysis.complexityScore ?? 'N/A'}</p>

              {/* -------------------- AI REVIEW -------------------- */}
              <div style={{ marginTop: 20 }}>
                <h3>AI Review:</h3>
                <div
                  style={{
                    backgroundColor: "#222",
                    padding: "12px",
                    borderRadius: "8px",
                    whiteSpace: "pre-wrap",
                    color: "#eaeaea",
                    marginTop: "8px",
                    border: "1px solid #444",
                    minHeight: "40px"
                  }}
                >
                  {analysis.aiReview && analysis.aiReview.trim() !== ""
                    ? analysis.aiReview
                    : (analysisRaw && analysisRaw.aiReview
                        ? analysisRaw.aiReview
                        : "AI review not available.")
                  }
                </div>
              </div>

            </div>
          </div>
        )}
      </main>

      <footer className="app-footer">
        <p>© 2025 Founder Team X. All rights reserved.</p>
      </footer>
    </div>
  );
}

export default App;
