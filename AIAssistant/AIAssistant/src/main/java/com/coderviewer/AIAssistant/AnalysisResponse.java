package com.coderviewer.AIAssistant;

import java.util.List;
import java.util.Map;

public class AnalysisResponse {
    private String analysis;
    private List<Map<String, String>> issues;

    public String getAnalysis() { return analysis; }
    public void setAnalysis(String analysis) { this.analysis = analysis; }

    public List<Map<String, String>> getIssues() { return issues; }
    public void setIssues(List<Map<String, String>> issues) { this.issues = issues; }
}
