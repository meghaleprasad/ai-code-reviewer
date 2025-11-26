package com.coderviewer.AIAssistant;

import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.http.ResponseEntity;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

import com.github.javaparser.JavaParser;
import com.github.javaparser.ParserConfiguration;
import com.github.javaparser.ParseResult;
import com.github.javaparser.ast.CompilationUnit;
import com.github.javaparser.ast.Node;
import com.github.javaparser.ast.body.MethodDeclaration;
import com.github.javaparser.ast.comments.Comment;
import com.github.javaparser.ast.stmt.*;
import java.util.regex.Pattern;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/**
 * CodeAnalysisController (Groq)
 *
 * Uses groq.api.key / GROQ_API_KEY, groq.api.url, and groq.api.model.
 */
@RestController
@CrossOrigin(origins = "http://localhost:3000")
@RequestMapping("/api")
public class CodeAnalysisController {

    // Groq configuration (property -> env fallback)
    @Value("${groq.api.key:${GROQ_API_KEY:}}")
    private String groqApiKey;

    @Value("${groq.api.url:https://api.groq.com/openai/v1/chat/completions}")
    private String groqApiUrl;

    // New: configurable model name for Groq (fallback to gpt-4o)
    @Value("${groq.api.model:gpt-4o}")
    private String groqApiModel;

    private final ObjectMapper mapper = new ObjectMapper();

    @Autowired
    private AiCodeReviewService aiService; // preserved in case other code expects it

    @PostMapping("/analyze")
    public ResponseEntity<Map<String, Object>> analyze(@RequestBody CodeSubmission submission) {
        String code = submission == null ? null : submission.getCode();
        Map<String, Object> response = new LinkedHashMap<>();
        List<Map<String, String>> issues = new ArrayList<>();

        if (code == null || code.trim().isEmpty()) {
            response.put("analysis", "No code provided.");
            response.put("issues", issues);
            response.put("styleIssues", Collections.emptyList());
            response.put("potentialBugs", Collections.emptyList());
            response.put("complexityScore", null);
            response.put("aiReview", "No code submitted, so no AI review.");
            return ResponseEntity.ok(response);
        }

        Path tmpDir = null;
        try {
            tmpDir = Files.createTempDirectory("code-review-");
            String filename = detectPrimaryJavaFilename(code);
            Path sourceFile = tmpDir.resolve(filename);
            Files.write(sourceFile, code.getBytes(StandardCharsets.UTF_8));

            // 1) Compile with javac and capture output
            List<String> compileOutput = runJavac(tmpDir, sourceFile);
            if (!compileOutput.isEmpty()) {
                for (String line : compileOutput) {
                    Map<String, String> issue = new LinkedHashMap<>();
                    issue.put("type", "compilation");
                    issue.put("detail", line);
                    issues.add(issue);
                }
            }

            // 2) Parse with JavaParser
            ParserConfiguration config = new ParserConfiguration();
            JavaParser parser = new JavaParser(config);
            ParseResult<CompilationUnit> parseResult = parser.parse(sourceFile);

            if (!parseResult.isSuccessful()) {
                parseResult.getProblems().forEach(p -> {
                    Map<String, String> issue = new LinkedHashMap<>();
                    issue.put("type", "parse");
                    issue.put("detail", p.toString());
                    issues.add(issue);
                });
            }

            Optional<CompilationUnit> cuOpt = parseResult.getResult();

            int maxMethodLength = 0;
            int maxNestingDepth = 0;

            if (cuOpt.isPresent()) {
                CompilationUnit cu = cuOpt.get();

                // TODO/FIXME comments
                for (Comment c : cu.getAllContainedComments()) {
                    String content = c.getContent().toLowerCase();
                    if (content.contains("todo") || content.contains("fixme")) {
                        Map<String, String> issue = new LinkedHashMap<>();
                        issue.put("type", "comment");
                        issue.put("detail", "Contains TODO/FIXME comment: \"" + c.getContent().trim() + "\" at " + c.getRange().map(Object::toString).orElse("unknown"));
                        issues.add(issue);
                    }
                }

                // Simple unused-import heuristic
                String fullText = cu.toString();
                cu.getImports().forEach(imp -> {
                    String simple = imp.getName().getIdentifier();
                    if (!fullText.matches("(?s).*\\b" + Pattern.quote(simple) + "\\b.*")) {
                        Map<String, String> issue = new LinkedHashMap<>();
                        issue.put("type", "style");
                        issue.put("detail", "Possible unused import: " + imp.getNameAsString() + " at " + imp.getRange().map(Object::toString).orElse("unknown"));
                        issues.add(issue);
                    }
                });

                // Method-level checks: length and nesting depth
                for (MethodDeclaration m : cu.findAll(MethodDeclaration.class)) {
                    if (m.getRange().isPresent()) {
                        int length = m.getRange().get().end.line - m.getRange().get().begin.line + 1;
                        if (length > maxMethodLength) maxMethodLength = length;
                        if (length > 120) {
                            Map<String, String> issue = new LinkedHashMap<>();
                            issue.put("type", "complexity");
                            issue.put("detail", "Method '" + m.getNameAsString() + "' is very long (" + length + " lines). Consider refactoring.");
                            issue.put("line", Integer.toString(m.getRange().get().begin.line));
                            issues.add(issue);
                        }
                    }

                    int depth = computeNestingDepth(m);
                    if (depth > maxNestingDepth) maxNestingDepth = depth;
                    if (depth > 4) {
                        Map<String, String> issue = new LinkedHashMap<>();
                        issue.put("type", "complexity");
                        issue.put("detail", "Method '" + m.getNameAsString() + "' has deep nesting (" + depth + "). Consider simplifying.");
                        m.getRange().ifPresent(r -> issue.put("line", Integer.toString(r.begin.line)));
                        issues.add(issue);
                    }
                }

                // Empty catch detection
                cu.findAll(CatchClause.class).forEach(catchClause -> {
                    boolean empty = catchClause.getBody().isEmpty();
                    if (empty) {
                        Map<String, String> issue = new LinkedHashMap<>();
                        issue.put("type", "bug-risk");
                        issue.put("detail", "Empty catch block detected at " + catchClause.getRange().map(Object::toString).orElse("unknown") + ". Avoid swallowing exceptions.");
                        issues.add(issue);
                    }
                });

            } else {
                Map<String, String> issue = new LinkedHashMap<>();
                issue.put("type", "parse");
                issue.put("detail", "Failed to obtain compilation unit from parser.");
                issues.add(issue);
            }

            // Build human-friendly summary and convenience buckets
            StringBuilder summary = new StringBuilder();
            if (issues.isEmpty()) {
                summary.append("No obvious issues found. Compilation succeeded and basic AST checks passed.");
            } else {
                summary.append("Found ").append(issues.size()).append(" issue(s):\n");
                for (Map<String, String> is : issues) {
                    summary.append("- [").append(is.getOrDefault("type","unknown")).append("] ").append(is.get("detail")).append("\n");
                }
            }

            List<String> styleIssues = new ArrayList<>();
            List<String> potentialBugs = new ArrayList<>();
            for (Map<String, String> i : issues) {
                String type = (i.getOrDefault("type", "")).toLowerCase();
                String detail = i.getOrDefault("detail", "");
                if (type.contains("style") || detail.toLowerCase().contains("import") || type.contains("comment")) styleIssues.add(detail);
                else if (type.contains("compilation") || type.contains("bug") || type.contains("parse") || type.contains("bug-risk")) potentialBugs.add(detail);
                else potentialBugs.add(detail);
            }

            int complexityScore = Math.max(maxMethodLength / 10, maxNestingDepth);

            // NEW AI REVIEW SECTION (Groq)
            String aiReview;
            try {
                if (groqApiKey == null || groqApiKey.isBlank()) {
                    aiReview = "AI Review failed: no API key configured (groq.api.key or GROQ_API_KEY missing).";
                } else {
                    aiReview = callGroqForReview(code);
                }
            } catch (Exception e) {
                aiReview = "AI review failed: " + e.getMessage();
            }

            response.put("analysis", summary.toString());
            response.put("issues", issues);
            response.put("styleIssues", styleIssues);
            response.put("potentialBugs", potentialBugs);
            response.put("complexityScore", complexityScore);
            response.put("aiReview", aiReview);

            return ResponseEntity.ok(response);

        } catch (Exception ex) {
            ex.printStackTrace();
            response.put("analysis", "Internal error during analysis: " + ex.getMessage());
            response.put("issues", issues);
            response.put("styleIssues", Collections.emptyList());
            response.put("potentialBugs", Collections.emptyList());
            response.put("complexityScore", null);
            response.put("aiReview", "AI review unavailable due to backend error.");
            return ResponseEntity.status(500).body(response);
        } finally {
            // cleanup
            if (tmpDir != null) {
                try {
                    Files.walk(tmpDir).sorted(Comparator.reverseOrder()).map(Path::toFile).forEach(File::delete);
                } catch (Exception ignored) {}
            }
        }
    }

    // -------------------- Groq call method --------------------
    private String callGroqForReview(String code) throws Exception {
        HttpClient client = HttpClient.newHttpClient();

        String userMessage = "You are a helpful code reviewer. Analyze the following Java code and provide:\n" +
                "1) Summary of issues (compilation, style, potential bugs),\n" +
                "2) Suggested fixes or improvements,\n" +
                "3) Short patch or code snippet if appropriate.\n\n" +
                "Code:\n" + code;

        ObjectNode payload = mapper.createObjectNode();
        payload.put("model", groqApiModel); // configurable model name
        ArrayNode messages = mapper.createArrayNode();
        ObjectNode system = mapper.createObjectNode();
        system.put("role", "system");
        system.put("content", "You are a helpful and precise code reviewer.");
        ObjectNode user = mapper.createObjectNode();
        user.put("role", "user");
        user.put("content", userMessage);
        messages.add(system);
        messages.add(user);
        payload.set("messages", messages);
        payload.put("max_tokens", 800);
        payload.put("temperature", 0.2);

        String requestBody = mapper.writeValueAsString(payload);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(new URI(groqApiUrl))
                .timeout(Duration.ofSeconds(30))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + groqApiKey)
                .POST(HttpRequest.BodyPublishers.ofString(requestBody))
                .build();

        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());

        if (response.statusCode() != 200 && response.statusCode() != 201) {
            throw new RuntimeException("Groq API responded " + response.statusCode() + " - " + response.body());
        }

        JsonNode root = mapper.readTree(response.body());
        if (root.has("choices") && root.get("choices").isArray() && root.get("choices").size() > 0) {
            JsonNode first = root.get("choices").get(0);
            if (first.has("message") && first.get("message").has("content")) {
                return first.get("message").get("content").asText();
            } else if (first.has("text")) {
                return first.get("text").asText();
            }
        }
        return "No review text returned by model.";
    }

    // ---------------- Helper methods (unchanged) ----------------

    // detect primary java filename using first class name; fallback Main.java
    private static String detectPrimaryJavaFilename(String code) {
        String fname = "Main.java";
        try (Scanner sc = new Scanner(code)) {
            while (sc.hasNextLine()) {
                String line = sc.nextLine().trim();
                if (line.startsWith("public class ") || line.startsWith("class ")) {
                    String[] parts = line.split("\\s+");
                    for (int i = 0; i < parts.length - 1; i++) {
                        if (parts[i].equals("class")) {
                            String name = parts[i + 1].replaceAll("\\{.*", "").trim();
                            if (!name.isEmpty()) {
                                fname = name + ".java";
                                return fname;
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return fname;
    }

    private static List<String> runJavac(Path workingDir, Path sourceFile) throws IOException, InterruptedException {
        List<String> output = new ArrayList<>();
        ProcessBuilder pb = new ProcessBuilder("javac", sourceFile.toAbsolutePath().toString());
        pb.directory(workingDir.toFile());
        pb.redirectErrorStream(true);
        Process p = pb.start();

        boolean finished = p.waitFor(8, TimeUnit.SECONDS);
        if (!finished) {
            p.destroyForcibly();
            output.add("Compilation timed out.");
            return output;
        }

        try (BufferedReader reader = new BufferedReader(new InputStreamReader(p.getInputStream()))) {
            String line;
            while ((line = reader.readLine()) != null) output.add(line);
        }
        return output;
    }

    // compute nesting depth by walking the node tree and incrementing at control structures
    private static int computeNestingDepth(Node node) {
        return computeDepthNode(node, 0);
    }

    private static int computeDepthNode(Node node, int depth) {
        int max = depth;
        for (Node child : node.getChildNodes()) {
            int add = isControlStructure(child) ? 1 : 0;
            int d = computeDepthNode(child, depth + add);
            if (d > max) max = d;
        }
        return max;
    }

    private static boolean isControlStructure(Node node) {
        return node instanceof IfStmt
                || node instanceof ForStmt
                || node instanceof ForEachStmt
                || node instanceof WhileStmt
                || node instanceof DoStmt
                || node instanceof SwitchStmt
                || node instanceof TryStmt
                || node instanceof SynchronizedStmt
                || node instanceof CatchClause;
    }

} // end class



