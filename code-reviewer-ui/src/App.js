import React, { useState } from 'react';
import './App.css';

function normalizeResponse(data) {
  // Accept multiple shapes:
  // - { analysis: "...", issues: ["str", ...] }
  // - { analysis: "...", issues: [{type:, detail:}, ...] }
  // - { styleIssues: [...], potentialBugs: [...], complexityScore: N }
  if (!data) return null;

  // If backend already returned the desired frontend shape:
  if (Array.isArray(data.styleIssues) || Array.isArray(data.potentialBugs) || data.complexityScore !== undefined) {
    return {
      rawAnalysisText: data.analysis ?? null,
      styleIssues: data.styleIssues ?? [],
      potentialBugs: data.potentialBugs ?? [],
      complexityScore: data.complexityScore ?? null
    };
  }

  // If issues is an array of objects like [{type, detail}, ...]
  if (Array.isArray(data.issues) && data.issues.length > 0 && typeof data.issues[0] === 'object') {
    const style = [];
    const bugs = [];
    data.issues.forEach(i => {
      const type = (i.type || '').toString().toLowerCase();
      const detail = (i.detail || i.message || JSON.stringify(i)).toString();
      if (type.includes('style') || type.includes('import') || detail.toLowerCase().includes('unused')) style.push(detail);
      else if (type.includes('compilation') || type.includes('bug') || type.includes('parse') || detail.toLowerCase().includes('compilation')) bugs.push(detail);
      else bugs.push(detail);
    });
    return {
      rawAnalysisText: data.analysis ?? null,
      styleIssues: style,
      potentialBugs: bugs,
      complexityScore: data.complexityScore ?? null
    };
  }

  // If issues is an array of strings
  if (Array.isArray(data.issues) && data.issues.every(i => typeof i === 'string')) {
    const styleIssues = data.issues.filter(i => i.toLowerCase().includes('style') || i.toLowerCase().includes('unused') || i.toLowerCase().includes('import'));
    const potentialBugs = data.issues.filter(i => i.toLowerCase().includes('compilation') || i.toLowerCase().includes('bug') || i.toLowerCase().includes('empty catch') || i.toLowerCase().includes('parse'));
    const others = data.issues.filter(i => !styleIssues.includes(i) && !potentialBugs.includes(i));
    return {
      rawAnalysisText: data.analysis ?? null,
      styleIssues: styleIssues.concat([]),
      potentialBugs: potentialBugs.concat(others),
      complexityScore: data.complexityScore ?? null
    };
  }

  // Last resort: show whole object
  return {
    rawAnalysisText: JSON.stringify(data, null, 2),
    styleIssues: [],
    potentialBugs: [],
    complexityScore: null
  };
}

function App() {
  const [code, setCode] = useState('public void main() {\n  // Your Java code here...\n}');
  const [analysisRaw, setAnalysisRaw] = useState(null);
  const [analysis, setAnalysis] = useState(null); // normalized
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleAnalyze = async () => {
    setIsLoading(true);
    setAnalysis(null);
    setAnalysisRaw(null);
    setError('');

    try {
      // Note: we call the backend relative path /api/analyze (backend's controller is annotated @RequestMapping("/api"))
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });

      // read raw text first (helps with debug when server returns plain text)
      const text = await response.text();

      if (!response.ok) {
        let serverMsg = text;
        try {
          const parsed = JSON.parse(text);
          serverMsg = parsed.error ?? parsed.message ?? JSON.stringify(parsed);
        } catch (e) {
          // keep raw text
        }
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
            {analysis.rawAnalysisText && (
              <div className="raw-analysis">
                <strong>Summary:</strong>
                <pre style={{ whiteSpace: 'pre-wrap' }}>{analysis.rawAnalysisText}</pre>
              </div>
            )}

            <div className="results-box">
              <h3>Style Issues:</h3>
              {analysis.styleIssues && analysis.styleIssues.length > 0 ? (
                <ul>{analysis.styleIssues.map((item, i) => <li key={i}>{item}</li>)}</ul>
              ) : <p>None found.</p>}

              <h3>Potential Bugs:</h3>
              {analysis.potentialBugs && analysis.potentialBugs.length > 0 ? (
                <ul>{analysis.potentialBugs.map((item, i) => <li key={i}>{item}</li>)}</ul>
              ) : <p>None found.</p>}

              <h3>Complexity Score:</h3>
              <p>{analysis.complexityScore ?? 'N/A'}</p>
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
