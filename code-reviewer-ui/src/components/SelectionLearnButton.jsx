import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./SelectionLearnButton.css";

export default function SelectionLearnButton({ containerId }) {
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState({ x: 0, y: 0 });
  const [selectedText, setSelectedText] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    function handleMouseUp(e) {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : "";
      if (text.length > 0) {
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        setCoords({ x: rect.right, y: rect.top + window.scrollY - 10 });
        setSelectedText(text);
        setVisible(true);
      } else {
        setVisible(false);
      }
    }

    function handleClickOutside(e) {
      // if user clicks outside selection, hide
      if (!e.target.closest(".selection-learn-button")) {
        setVisible(false);
      }
    }

    const container = document.getElementById(containerId) || document;
    container.addEventListener("mouseup", handleMouseUp);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      container.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [containerId]);

  function goToLearning() {
    // navigate to /learning and pass state
    navigate("/learning", {
      state: { selectedText, // optionally include full review/code if available
        // frontend can add more context by reading from the page
      },
    });
  }

  if (!visible) return null;

  return (
    <div
      className="selection-learn-button"
      style={{ position: "absolute", left: coords.x + 8, top: coords.y }}
    >
      <button onClick={goToLearning} className="learn-btn">
        Learn
      </button>
    </div>
  );
}
