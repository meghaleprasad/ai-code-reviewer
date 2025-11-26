import React, { useState } from 'react';
import './App.css';

import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import LearningAssistant from "./pages/LearningAssistant";

import SelectionLearnButton from "./components/SelectionLearnButton";
import "./components/SelectionLearnButton.css";

/* Markdown rendering libs */
import { marked } from "marked";
import DOMPurify from "dompurify";

/* ----------------- Utilities ----------------- */

/* normalize & tidy AI model text to reduce garbage and make markdown render better */
function tidyAiText(raw) {
  if (!raw) return "";

  let s = raw;

  // Normalize line endings
  s = s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // Collapse long repeats of punctuation (keep at most 3)
  s = s.replace(/([!#\-\*\\\/\:\;,\.\$%]{3,})/g, (m)=> m.slice(0,3));

  // Collapse multiple asterisks to bold markers (rare cases)
  s = s.replace(/\*{5,}/g, "**");

  // Fix headings like "##1" -> "## 1"
  s = s.replace(/^(#{1,6})([^\s#])/gm, "$1 $2");

  // Replace many repeated pipes or strange characters with a single divider
  s = s.replace(/^[ \t]*\|{3,}[ \t]*$/gm, "\n");
  s = s.replace(/\\{2,}/g, "\\");

  // Convert long separators into markdown HR
  s = s.replace(/^[ \t]*[-*_]{3,}[ \t]*$/gm, "\n---\n");

  // Trim whitespace
  s = s.trim();

  return s;
}

/* render markdown to sanitized HTML */
function renderAiMarkdown(rawText) {
  const cleaned = tidyAiText(rawText);
  const html = marked.parse(cleaned, { mangle: false, headerIds: false });
  return DOMPurify.sanitize(html);
}

/* Strip stack traces / noisy package paths from raw analysis (unchanged utility) */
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

  if (data.analysis && Array.isArray(data.issues)) {
    return {
      rawAnalysisText: stripStack(data.analysis),
      styleIssues: [],
      potentialBugs: data.issues.map(i => stripStack(i.detail || i)),
      complexityScore: data.complexityScore ?? null,
      aiReview: stripStack(data.aiReview ?? "")
    };
  }

  if (typeof data.rawAnalysisText === 'string' || Array.isArray(data.potentialBugs)) {
    return {
      rawAnalysisText: stripStack(data.rawAnalysisText ?? data.analysis ?? ""),
      styleIssues: data.styleIssues ?? [],
      potentialBugs: (data.potentialBugs ?? []).map(item => stripStack(item || "")),
      complexityScore: data.complexityScore ?? null,
      aiReview: stripStack(data.aiReview ?? "")
    };
  }

  return {
    rawAnalysisText: stripStack(JSON.stringify(data)),
    styleIssues: [],
    potentialBugs: [],
    complexityScore: null,
    aiReview: stripStack(data.aiReview ?? "")
  };
}

/* ----------------- Home component (main page) ----------------- */
function Home() {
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
      setError(`Failed to get analysis. Is the Java backend running? (${err.message})`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="app-main">
      <div className="editor-container">
        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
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
                <pre>{analysis.rawAnalysisText}</pre>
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
                  .map((item, i) => <li key={i}><SelectionLearnButton text={item} /></li>)}
              </ul>
            ) : <p>None found.</p>}

            <h3>Complexity Score:</h3>
            <p>{analysis.complexityScore ?? 'N/A'}</p>

            <h3>AI Review:</h3>

            {/* Render sanitized markdown from the AI review */}
            <div
              className="ai-review-box markdown-body"
              dangerouslySetInnerHTML={{
                __html: renderAiMarkdown(analysis.aiReview || (analysisRaw && analysisRaw.aiReview) || "AI review not available.")
              }}
            />
          </div>
        </div>
      )}
    </main>
  );
}

/* ----------------- Full App with Router and Footer last ----------------- */
function App() {
  return (
    <Router>
      <div className="App">
        {/* HEADER */}
        <header className="app-header">
          <h1>CodeGuard AI</h1>
          <p>Your Intelligent Code Review Assistant</p>
        </header>

        {/* ROUTES */}
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/learning" element={<LearningAssistant />} />
        </Routes>

        {/* FOOTER - always rendered last so pages never appear beneath it */}
        <footer className="app-footer">
          <p>© 2025 Founder Team X. All rights reserved.</p>
        </footer>
      </div>
    </Router>
  );
}

export default App;
