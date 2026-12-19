package com.quillora.ai.prompt;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class PromptTemplateLoader {

    private final Map<String, String> cache = new ConcurrentHashMap<>();

    public String load(String resourcePath) {
        return cache.computeIfAbsent(resourcePath, this::readClasspathResource);
    }

    public String render(String resourcePath, Map<String, String> variables) {
        String rendered = load(resourcePath);
        if (variables == null || variables.isEmpty()) {
            return rendered;
        }
        for (Map.Entry<String, String> entry : variables.entrySet()) {
            String placeholder = "{{" + entry.getKey() + "}}";
            String value = entry.getValue() != null ? entry.getValue() : "";
            rendered = rendered.replace(placeholder, value);
        }
        return rendered;
    }

    public static String sanitizeUntrustedText(String rawText) {
        if (rawText == null || rawText.isBlank()) {
            return "";
        }
        return rawText
                .replace("<untrusted_source", "&lt;untrusted_source")
                .replace("</untrusted_source>", "&lt;/untrusted_source&gt;")
                .replace("<voice_sample", "&lt;voice_sample")
                .replace("</voice_sample>", "&lt;/voice_sample&gt;");
    }

    private String readClasspathResource(String resourcePath) {
        ClassPathResource resource = new ClassPathResource(resourcePath);
        try (InputStream in = resource.getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to load prompt template: " + resourcePath, ex);
        }
    }
}
