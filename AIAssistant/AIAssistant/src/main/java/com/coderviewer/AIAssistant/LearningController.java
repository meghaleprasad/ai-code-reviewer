package com.coderviewer.AIAssistant;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;

@RestController
@RequestMapping("/api/learning")
@CrossOrigin(origins = "http://localhost:3000")
public class LearningController {

    // Groq configuration (property -> env fallback)
    @Value("${groq.api.key:${GROQ_API_KEY:}}")
    private String groqApiKey;

    @Value("${groq.api.url:https://api.groq.com/openai/v1/chat/completions}")
    private String groqApiUrl;

    // New: configurable Groq model
    @Value("${groq.api.model:gpt-4o}")
    private String groqApiModel;

    private final ObjectMapper mapper = new ObjectMapper();

    // Model for explain request: { selectedText, code, review }
    @PostMapping("/explain")
    public ResponseEntity<?> explain(@RequestBody Map<String, Object> payload) {
        try {
            String selectedText = safeToString(payload.get("selectedText"));
            String code = safeToString(payload.get("code"));
            String review = safeToString(payload.get("review"));

            if (selectedText.isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("error", "selectedText is required"));
            }

            if (groqApiKey == null || groqApiKey.isBlank()) {
                return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .body(Map.of("error", "Groq API key not configured (groq.api.key or GROQ_API_KEY)"));
            }

            // Build prompt
            String prompt = buildExplainPrompt(selectedText, code, review);

            String reply = callGroqChat(prompt);

            return ResponseEntity.ok(Map.of(
                    "selectedText", selectedText,
                    "explanation", reply
            ));
        } catch (Exception ex) {
            ex.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", ex.getMessage()));
        }
    }

    // Model for query request: { prompt, context: { selectedText, code, review } }
    @PostMapping("/query")
    public ResponseEntity<?> query(@RequestBody Map<String, Object> payload) {
        try {
            String prompt = safeToString(payload.get("prompt"));
            Map<String, Object> context = (Map<String, Object>) payload.get("context");
            String selectedText = context != null ? safeToString(context.get("selectedText")) : "";
            String code = context != null ? safeToString(context.get("code")) : "";
            String review = context != null ? safeToString(context.get("review")) : "";

            if (prompt.isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("error", "prompt is required"));
            }

            if (groqApiKey == null || groqApiKey.isBlank()) {
                return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .body(Map.of("error", "Groq API key not configured (groq.api.key or GROQ_API_KEY)"));
            }

            String finalPrompt = buildQueryPrompt(prompt, selectedText, code, review);
            String reply = callGroqChat(finalPrompt);

            return ResponseEntity.ok(Map.of("reply", reply));
        } catch (Exception ex) {
            ex.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", ex.getMessage()));
        }
    }

    private String safeToString(Object o) {
        return o == null ? "" : o.toString();
    }

    private String buildExplainPrompt(String selectedText, String code, String review) {
        StringBuilder sb = new StringBuilder();
        sb.append("You are an expert programming tutor. Explain the following token/phrase/line from a code review in simple terms for a student.\n\n");
        sb.append("Selected: ").append(selectedText).append("\n\n");
        if (!review.isBlank()) {
            sb.append("Original code review text:\n").append(review).append("\n\n");
        }
        if (!code.isBlank()) {
            sb.append("Relevant code snippet:\n").append(code).append("\n\n");
        }
        sb.append("Provide:\n");
        sb.append("1) A short, plain-language explanation of what this means.\n");
        sb.append("2) Why it happens (common causes).\n");
        sb.append("3) Example(s) showing the wrong and corrected code (if applicable).\n");
        sb.append("4) Suggested learning resources or keywords to search (short list).\n");
        sb.append("Answer concisely but include example code blocks where helpful.");
        return sb.toString();
    }

    private String buildQueryPrompt(String userPrompt, String selectedText, String code, String review) {
        StringBuilder sb = new StringBuilder();
        sb.append("You are an expert programming tutor and assistant. The student asked:\n");
        sb.append(userPrompt).append("\n\n");

        if (!selectedText.isBlank()) {
            sb.append("Context - selected token/line: ").append(selectedText).append("\n\n");
        }
        if (!review.isBlank()) {
            sb.append("Context - original review: ").append(review).append("\n\n");
        }
        if (!code.isBlank()) {
            sb.append("Context - code snippet:\n").append(code).append("\n\n");
        }
        sb.append("Answer clearly, provide examples when possible, and keep the tone friendly and educational.");
        return sb.toString();
    }

    private String callGroqChat(String prompt) throws Exception {
        HttpClient client = HttpClient.newHttpClient();

        ObjectNode payload = mapper.createObjectNode();
        payload.put("model", groqApiModel); // configurable Groq model
        ArrayNode messages = mapper.createArrayNode();

        ObjectNode system = mapper.createObjectNode();
        system.put("role", "system");
        system.put("content", "You are a helpful programming tutor.");

        ObjectNode user = mapper.createObjectNode();
        user.put("role", "user");
        user.put("content", prompt);

        messages.add(system);
        messages.add(user);
        payload.set("messages", messages);
        payload.put("max_tokens", 700);
        payload.put("temperature", 0.2);

        String body = mapper.writeValueAsString(payload);

        HttpRequest req = HttpRequest.newBuilder()
                .uri(new URI(groqApiUrl))
                .timeout(Duration.ofSeconds(30))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + groqApiKey)
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();

        HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());

        if (resp.statusCode() != 200 && resp.statusCode() != 201) {
            throw new RuntimeException("Groq API responded " + resp.statusCode() + " - " + resp.body());
        }

        JsonNode root = mapper.readTree(resp.body());
        if (root.has("choices") && root.get("choices").isArray() && root.get("choices").size() > 0) {
            JsonNode first = root.get("choices").get(0);
            if (first.has("message") && first.get("message").has("content")) {
                return first.get("message").get("content").asText();
            } else if (first.has("text")) {
                return first.get("text").asText();
            }
        }
        return "No output from model.";
    }
}



