import React, { useState } from 'react';
import './App.css'; // We will edit this file next

function App() {
  const [code, setCode] = useState('public void main() {\n  // Your Java code here...\n}');
  const [analysis, setAnalysis] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleAnalyze = async () => {
    // This function remains the same
    setIsLoading(true);
    setAnalysis(null);
    setError('');
    try {
      const response = await fetch('http://localhost:8080/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code }),
      });
      if (!response.ok) throw new Error('Network response was not ok');
      const data = await response.json();
      setAnalysis(data);
    } catch (error) {
      setError("Failed to get analysis. Is the Java backend running?");
    }
    setIsLoading(false);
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
          />
          <button onClick={handleAnalyze} disabled={isLoading}>
            {isLoading ? 'Analyzing...' : 'Analyze Code'}
          </button>
        </div>

        {error && <p className="error-message">{error}</p>}

        {analysis && (
          <div className="results-container">
            <h2>Analysis Results:</h2>
            <div className="results-box">
              <h3>Style Issues:</h3>
              <ul>{analysis.styleIssues.map((item, i) => <li key={i}>{item}</li>)}</ul>
              <h3>Potential Bugs:</h3>
              <ul>{analysis.potentialBugs.map((item, i) => <li key={i}>{item}</li>)}</ul>
              <h3>Complexity Score: {analysis.complexityScore}</h3>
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