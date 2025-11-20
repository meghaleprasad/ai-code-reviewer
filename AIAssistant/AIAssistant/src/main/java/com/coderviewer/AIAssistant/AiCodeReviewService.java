package com.coderviewer.AIAssistant;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.MediaType;

import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class AiCodeReviewService {

    @Value("${groq.api.key:}")
    private String apiKey;

    @Value("${groq.api.url:https://api.groq.com/openai/v1/chat/completions}")
    private String apiUrl;

    private final OkHttpClient client = new OkHttpClient();
    private final ObjectMapper mapper = new ObjectMapper();

    public String generateAiReview(String code) {
        if (apiKey == null || apiKey.trim().isEmpty()) {
            return "AI Review failed: no API key configured (groq.api.key missing).";
        }
        try {
            Map<String, Object> body = new HashMap<>();
            // <- adapt model name to provider; keep it configurable if needed
            body.put("model", "llama-3.3-70b-versatile");
            // instruct the AI concisely
            List<Map<String,String>> messages = List.of(
                Map.of("role", "system", "content", "You are an expert senior Java reviewer. Provide a concise review with bugs, style, and refactor suggestions."),
                Map.of("role", "user", "content", code)
            );
            body.put("messages", messages);

            String jsonBody = mapper.writeValueAsString(body);
            RequestBody rb = RequestBody.create(jsonBody, MediaType.get("application/json; charset=utf-8"));

            Request req = new Request.Builder()
                    .url(apiUrl)
                    .addHeader("Authorization", "Bearer " + apiKey)
                    .addHeader("Accept", "application/json")
                    .post(rb)
                    .build();

            try (Response resp = client.newCall(req).execute()) {
                String respStr = resp.body() == null ? "" : resp.body().string();

                if (!resp.isSuccessful()) {
                    // Return status + body so frontend shows helpful message
                    return "AI Review failed: HTTP " + resp.code() + " - " + (respStr.isEmpty() ? "(empty response body)" : respStr);
                }

                // Attempt to parse and extract textual content for common OpenAI-like shapes
                Map<?,?> root = mapper.readValue(respStr, Map.class);
                // Normalized fields differ by provider: try common shapes
                if (root.containsKey("choices")) {
                    List<?> choices = (List<?>) root.get("choices");
                    if (!choices.isEmpty() && choices.get(0) instanceof Map) {
                        Object message = ((Map<?,?>) choices.get(0)).get("message");
                        if (message instanceof Map) {
                            Object content = ((Map<?,?>) message).get("content");
                            if (content != null) return content.toString();
                        }
                        Object text = ((Map<?,?>) choices.get(0)).get("text");
                        if (text != null) return text.toString();
                    }
                }
                // fallback: try top-level 'text' or 'message'
                if (root.containsKey("text")) return String.valueOf(root.get("text"));
                if (root.containsKey("message")) return String.valueOf(root.get("message"));

                // Last fallback: return full response
                return "AI Review (raw response): " + respStr;
            }

        } catch (Exception ex) {
            ex.printStackTrace();
            return "AI Review failed: " + ex.getMessage();
        }
    }
}
