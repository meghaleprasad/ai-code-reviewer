import React, { useEffect, useState, useRef } from "react";
import { useLocation, Link } from "react-router-dom";
import "./LearningAssistant.css";

import { marked } from "marked";
import DOMPurify from "dompurify";

/* ------------------ Markdown tidy + render helpers ------------------ */

function tidyAiText(raw) {
  if (!raw) return "";

  let s = raw;

  s = s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  s = s.replace(/([!#\-\*\\\/\:\;,\.\$%]{3,})/g, (m) => m.slice(0, 3));
  s = s.replace(/\*{5,}/g, "**");
  s = s.replace(/^(#{1,6})([^\s#])/gm, "$1 $2");
  s = s.replace(/\\{2,}/g, "\\");
  s = s.replace(/^[ \t]*\|{3,}[ \t]*$/gm, "\n");
  s = s.replace(/^[ \t]*[-*_]{3,}[ \t]*$/gm, "\n---\n");

  s = s.trim();
  return s;
}

function renderAiMarkdown(rawText) {
  const cleaned = tidyAiText(rawText);
  const html = marked.parse(cleaned, { mangle: false, headerIds: false });
  return DOMPurify.sanitize(html);
}

/* ------------------ Component ------------------ */

export default function LearningAssistant() {
  const location = useLocation();
  const initialState = (location && location.state) || {};

  const [selectedText, setSelectedText] = useState(initialState.selectedText || "provided code");
  const [codeSnippet, setCodeSnippet] = useState(initialState.code || "");
  const [explanationRaw, setExplanationRaw] = useState(initialState.review || "Explanation not yet requested.");
  const [explanationHtml, setExplanationHtml] = useState(renderAiMarkdown(initialState.review || "Explanation not yet requested."));

  const [question, setQuestion] = useState("");
  const [chatReplies, setChatReplies] = useState([]); // { role, text, html }

  // loading states
  const [isExplaining, setIsExplaining] = useState(false);
  const [isQuerying, setIsQuerying] = useState(false);

  // chat scroll ref
  const chatListRef = useRef(null);

  useEffect(() => {
    setExplanationHtml(renderAiMarkdown(explanationRaw));
  }, [explanationRaw]);

  useEffect(() => {
    // scroll chat to bottom when new messages arrive
    if (chatListRef.current) {
      chatListRef.current.scrollTop = chatListRef.current.scrollHeight;
    }
  }, [chatReplies]);

  // request explanation (shows spinner + "please wait")
  const fetchExplanation = async () => {
    try {
      setIsExplaining(true);
      const placeholder = "Please wait — the assistant is preparing an explanation...";
      setExplanationRaw(placeholder);

      const resp = await fetch("/api/learning/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedText,
          code: codeSnippet,
          review: explanationRaw
        }),
      });

      const json = await resp.json();
      if (!resp.ok) {
        const err = json.error || JSON.stringify(json);
        setExplanationRaw(`Error: ${err}`);
        return;
      }
      const explanation = json.explanation ?? json.reply ?? JSON.stringify(json);
      setExplanationRaw(explanation);
    } catch (err) {
      setExplanationRaw("Error: " + err.message);
    } finally {
      setIsExplaining(false);
    }
  };

  // handle ask/query from the chat input
  const handleSend = async () => {
    const trimmed = (question || "").trim();
    if (!trimmed) return;

    // optimistic add user message
    setChatReplies(prev => [...prev, { role: "user", text: trimmed, html: `<div class="chat-user-text">${DOMPurify.sanitize(trimmed)}</div>` }]);
    setQuestion("");
    setIsQuerying(true);

    try {
      const resp = await fetch("/api/learning/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: trimmed,
          context: {
            selectedText,
            code: codeSnippet,
            review: explanationRaw
          }
        })
      });

      const json = await resp.json();
      if (!resp.ok) {
        const err = json.error ?? JSON.stringify(json);
        setChatReplies(prev => [...prev, { role: "assistant", text: `Error: ${err}`, html: `<div class="chat-assistant-text">Error: ${DOMPurify.sanitize(err)}</div>` }]);
        return;
      }
      const reply = json.reply ?? json.explanation ?? JSON.stringify(json);
      const replyHtml = renderAiMarkdown(reply);
      setChatReplies(prev => [...prev, { role: "assistant", text: reply, html: replyHtml }]);
    } catch (err) {
      setChatReplies(prev => [...prev, { role: "assistant", text: "Error: " + err.message, html: `<div class="chat-assistant-text">Error: ${DOMPurify.sanitize(err.message)}</div>` }]);
    } finally {
      setIsQuerying(false);
    }
  };

  // quick copy selected text
  const copySelected = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(selectedText);
    }
  };

  return (
    <div className="learning-assistant-page">
      <div className="page-inner container">
        <div className="page-top">
          <Link to="/" className="back-link">← Back</Link>
          <h1 className="page-title">Learning Assistant</h1>
        </div>

        <div className="learning-grid">
          <div className="panel selected-panel">
            <h2>Selected</h2>
            <div className="selected-box">
              <pre>{selectedText}</pre>
            </div>

            <h3>Explanation</h3>

            <div className="explanation-box">
              {/* sanitized HTML output from explanation (rendered markdown) */}
              <div
                className="markdown-body"
                dangerouslySetInnerHTML={{ __html: renderAiMarkdown(explanationRaw) }}
              />
            </div>

            <div style={{ marginTop: 12, display: "flex", gap: 8, alignItems: "center" }}>
              <button className="btn-send" onClick={fetchExplanation} disabled={isExplaining}>
                {isExplaining ? (
                  <>
                    <span className="spinner" aria-hidden="true"></span>
                    &nbsp;Please wait...
                  </>
                ) : "Request Explanation"}
              </button>

              <button className="btn-send" onClick={copySelected}>Copy Selected</button>
            </div>
          </div>

          <div className="panel ask-panel" title="Drag the right edge to resize" aria-label="Ask panel (resizable)">
            <h2>Ask a doubt</h2>

            <div className="chat-list" ref={chatListRef}>
              {chatReplies.length === 0 ? (
                <div className="chat-placeholder">Type your question below and press Send.</div>
              ) : (
                chatReplies.map((c, i) => (
                  <div key={i} className={`chat-item ${c.role === "user" ? "chat-user" : "chat-assistant"}`}>
                    <div dangerouslySetInnerHTML={{ __html: c.role === "assistant" ? c.html : DOMPurify.sanitize(c.text) }} />
                  </div>
                ))
              )}

              {/* inline loading indicator for queries */}
              {isQuerying && (
                <div className="chat-loading">
                  <span className="spinner small" aria-hidden="true"></span>
                  <span className="loading-text">Assistant is typing...</span>
                </div>
              )}
            </div>

            <div className="ask-input-row">
              <input
                type="text"
                placeholder="Type your question..."
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleSend(); }}
                disabled={isQuerying}
              />
              <button className="btn-send" onClick={handleSend} disabled={isQuerying}>
                {isQuerying ? "Sending..." : "Send"}
              </button>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}

