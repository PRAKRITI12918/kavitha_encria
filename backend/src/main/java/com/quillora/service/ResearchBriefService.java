package com.quillora.service;

import com.quillora.ai.prompt.PromptTemplateLoader;
import com.quillora.ai.provider.AiProvider;
import com.quillora.ai.provider.AiRequest;
import com.quillora.ai.provider.AiResponse;
import com.quillora.ai.provider.AiUsage;
import com.quillora.config.ResearchSafetyProperties;
import com.quillora.dto.ResearchBriefResponse;
import com.quillora.dto.ResearchBriefUpdateRequest;
import com.quillora.exception.BadRequestException;
import com.quillora.exception.ResourceNotFoundException;
import com.quillora.model.ResearchBrief;
import com.quillora.model.ResearchProject;
import com.quillora.model.ResearchSource;
import com.quillora.model.SourceFetchStatus;
import com.quillora.model.Thought;
import com.quillora.repository.ResearchBriefRepository;
import com.quillora.repository.ResearchProjectRepository;
import com.quillora.repository.ResearchSourceRepository;
import com.quillora.repository.ThoughtRepository;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class ResearchBriefService {

    private static final String SYSTEM_TEMPLATE = "prompts/v1/analyze-brief.system.txt";
    private static final String USER_TEMPLATE = "prompts/v1/analyze-brief.user.txt";

    public record BriefAnalysisOutcome(ResearchBrief brief, AiUsage usage) {
    }

    private final ResearchBriefRepository briefRepository;
    private final ResearchProjectRepository projectRepository;
    private final ResearchSourceRepository sourceRepository;
    private final ThoughtRepository thoughtRepository;
    private final AiProvider aiProvider;
    private final PromptTemplateLoader promptLoader;
    private final ResearchSafetyProperties safetyProperties;
    private final JsonMapper jsonMapper;

    public ResearchBriefService(
            ResearchBriefRepository briefRepository,
            ResearchProjectRepository projectRepository,
            ResearchSourceRepository sourceRepository,
            ThoughtRepository thoughtRepository,
            AiProvider aiProvider,
            PromptTemplateLoader promptLoader,
            ResearchSafetyProperties safetyProperties,
            JsonMapper jsonMapper
    ) {
        this.briefRepository = briefRepository;
        this.projectRepository = projectRepository;
        this.sourceRepository = sourceRepository;
        this.thoughtRepository = thoughtRepository;
        this.aiProvider = aiProvider;
        this.promptLoader = promptLoader;
        this.safetyProperties = safetyProperties;
        this.jsonMapper = jsonMapper;
    }

    public BriefAnalysisOutcome analyzeAndCreateBrief(
            ResearchProject project,
            List<ResearchSource> projectSources,
            String runId
    ) {
        List<ResearchSource> usableSources = projectSources.stream()
                .filter(s -> s.getFetchStatus() == SourceFetchStatus.FETCHED && !s.getExtractedText().isBlank())
                .toList();

        if (usableSources.isEmpty() && project.getRoughNotes().isBlank() && project.getSeedThoughtIds().isEmpty()) {
            throw new BadRequestException("No readable sources or author notes available to analyze.");
        }

        Set<String> validSourceIds = usableSources.stream()
                .map(ResearchSource::getId)
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toCollection(LinkedHashSet::new));

        String systemPrompt = promptLoader.load(SYSTEM_TEMPLATE);
        String userPrompt = promptLoader.render(USER_TEMPLATE, Map.of(
                "topic", PromptTemplateLoader.sanitizeUntrustedText(project.getTopic()),
                "userBackground", blankFallback(PromptTemplateLoader.sanitizeUntrustedText(project.getUserBackground()), "None provided."),
                "roughNotes", combineNotesAndThoughts(project),
                "sourcesBlock", formatUntrustedSourcesBlock(usableSources)
        ));

        AiResponse response = aiProvider.complete(new AiRequest(
                systemPrompt,
                userPrompt,
                aiProvider.defaultModel(),
                "research_brief_v1",
                briefJsonSchema(),
                safetyProperties.getMaxBriefOutputTokens(),
                0.2
        ));

        ResearchBrief brief = parseAndVerifyBrief(project.getId(), runId, response, validSourceIds);
        ResearchBrief saved = briefRepository.save(brief);
        return new BriefAnalysisOutcome(saved, response.usage());
    }

    public ResearchBriefResponse updateBrief(String projectId, ResearchBriefUpdateRequest request) {
        ResearchProject project = projectRepository.findById(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Research project not found: " + projectId));
        if (project.getLatestBriefId() == null) {
            throw new ResourceNotFoundException("No research brief exists yet for project: " + projectId);
        }
        ResearchBrief brief = briefRepository.findById(project.getLatestBriefId())
                .orElseThrow(() -> new ResourceNotFoundException("Research brief not found: " + project.getLatestBriefId()));

        Set<String> validSourceIds = sourceRepository.findByProjectIdOrderByTrustScoreDescFetchedAtAsc(projectId)
                .stream()
                .map(ResearchSource::getId)
                .collect(Collectors.toCollection(LinkedHashSet::new));

        if (request.recommendedTitle() != null) {
            brief.setRecommendedTitle(request.recommendedTitle().trim());
        }
        if (request.executiveSummary() != null) {
            brief.setExecutiveSummary(request.executiveSummary().trim());
        }
        if (request.keyFindings() != null) {
            List<ResearchBrief.CitedClaim> verified = new ArrayList<>();
            for (ResearchBrief.CitedClaim claim : request.keyFindings()) {
                if (claim == null || claim.getStatement() == null || claim.getStatement().isBlank()) {
                    continue;
                }
                List<String> filteredIds = filterSourceIds(claim.getSourceIds(), validSourceIds);
                verified.add(new ResearchBrief.CitedClaim(
                        claim.getId() != null && !claim.getId().isBlank() ? claim.getId() : "f" + (verified.size() + 1),
                        claim.getStatement().trim(),
                        filteredIds,
                        claim.getQuoteOrContext() != null ? claim.getQuoteOrContext().trim() : ""
                ));
            }
            brief.setKeyFindings(verified);
        }
        if (request.outlineSections() != null) {
            List<ResearchBrief.OutlineSection> cleaned = new ArrayList<>();
            for (ResearchBrief.OutlineSection sec : request.outlineSections()) {
                if (sec == null || sec.getHeading() == null || sec.getHeading().isBlank()) {
                    continue;
                }
                cleaned.add(new ResearchBrief.OutlineSection(
                        sec.getHeading().trim(),
                        sec.getGoal() != null ? sec.getGoal().trim() : "",
                        sec.getKeyPoints() != null ? sec.getKeyPoints().stream().filter(p -> p != null && !p.isBlank()).map(String::trim).toList() : List.of(),
                        filterSourceIds(sec.getSourceIds(), validSourceIds)
                ));
            }
            brief.setOutlineSections(cleaned);
        }
        if (request.gapsAndOpenQuestions() != null) {
            brief.setGapsAndOpenQuestions(request.gapsAndOpenQuestions().stream()
                    .filter(g -> g != null && !g.isBlank())
                    .map(String::trim)
                    .toList());
        }

        return toResponse(briefRepository.save(brief));
    }

    public ResearchBriefResponse toResponse(ResearchBrief brief) {
        if (brief == null) {
            return null;
        }
        return new ResearchBriefResponse(
                brief.getId(),
                brief.getProjectId(),
                brief.getRunId(),
                brief.getProvider(),
                brief.getModel(),
                brief.getRecommendedTitle(),
                brief.getExecutiveSummary(),
                brief.getKeyFindings(),
                brief.getOutlineSections(),
                brief.getGapsAndOpenQuestions(),
                brief.getCreatedAt(),
                brief.getUpdatedAt()
        );
    }

    private ResearchBrief parseAndVerifyBrief(
            String projectId,
            String runId,
            AiResponse response,
            Set<String> validSourceIds
    ) {
        try {
            JsonNode root = jsonMapper.readTree(response.content());
            ResearchBrief brief = new ResearchBrief();
            brief.setProjectId(projectId);
            brief.setRunId(runId);
            brief.setProvider(aiProvider.id().slug());
            brief.setModel(response.model());
            brief.setRecommendedTitle(root.path("recommendedTitle").asString("Untitled Draft"));
            brief.setExecutiveSummary(root.path("executiveSummary").asString(""));

            List<String> gaps = new ArrayList<>();
            if (root.path("gapsAndOpenQuestions").isArray()) {
                for (JsonNode gapNode : root.path("gapsAndOpenQuestions")) {
                    String g = gapNode.asString("").trim();
                    if (!g.isEmpty()) {
                        gaps.add(g);
                    }
                }
            }

            List<ResearchBrief.CitedClaim> verifiedClaims = new ArrayList<>();
            if (root.path("keyFindings").isArray()) {
                int idx = 1;
                for (JsonNode node : root.path("keyFindings")) {
                    String statement = node.path("statement").asString("").trim();
                    if (statement.isEmpty()) {
                        continue;
                    }
                    String claimId = node.path("id").asString("f" + idx);
                    List<String> rawIds = readStringArray(node.path("sourceIds"));
                    List<String> verifiedIds = filterSourceIds(rawIds, validSourceIds);
                    String context = node.path("quoteOrContext").asString("").trim();

                    if (verifiedIds.isEmpty()) {
                        // Never fabricate or present ungrounded findings as source-backed claims.
                        gaps.add("Unverified claim (no valid source citation): " + statement);
                    } else {
                        verifiedClaims.add(new ResearchBrief.CitedClaim(claimId, statement, verifiedIds, context));
                        idx++;
                    }
                }
            }
            brief.setKeyFindings(verifiedClaims);

            List<ResearchBrief.OutlineSection> sections = new ArrayList<>();
            if (root.path("outlineSections").isArray()) {
                for (JsonNode node : root.path("outlineSections")) {
                    String heading = node.path("heading").asString("").trim();
                    if (heading.isEmpty()) {
                        continue;
                    }
                    sections.add(new ResearchBrief.OutlineSection(
                            heading,
                            node.path("goal").asString("").trim(),
                            readStringArray(node.path("keyPoints")),
                            filterSourceIds(readStringArray(node.path("sourceIds")), validSourceIds)
                    ));
                }
            }
            brief.setOutlineSections(sections);
            brief.setGapsAndOpenQuestions(gaps);
            return brief;
        } catch (Exception ex) {
            throw new IllegalStateException("AI returned invalid research brief JSON structure", ex);
        }
    }

    private List<String> readStringArray(JsonNode node) {
        if (!node.isArray()) {
            return List.of();
        }
        List<String> values = new ArrayList<>();
        for (JsonNode item : node) {
            String text = item.asString("").trim();
            if (!text.isEmpty()) {
                values.add(text);
            }
        }
        return values;
    }

    private List<String> filterSourceIds(List<String> candidateIds, Set<String> validSourceIds) {
        if (candidateIds == null || candidateIds.isEmpty()) {
            return List.of();
        }
        Set<String> kept = new LinkedHashSet<>();
        for (String id : candidateIds) {
            if (id != null && validSourceIds.contains(id.trim())) {
                kept.add(id.trim());
            }
        }
        return new ArrayList<>(kept);
    }

    private String combineNotesAndThoughts(ResearchProject project) {
        StringBuilder sb = new StringBuilder();
        if (!project.getRoughNotes().isBlank()) {
            sb.append(PromptTemplateLoader.sanitizeUntrustedText(project.getRoughNotes())).append('\n');
        }
        if (!project.getSeedThoughtIds().isEmpty()) {
            Iterable<Thought> thoughts = thoughtRepository.findAllById(project.getSeedThoughtIds());
            for (Thought t : thoughts) {
                if (t.getContent() != null && !t.getContent().isBlank()) {
                    sb.append("- [Thought: ").append(t.getCategory()).append("] ")
                            .append(PromptTemplateLoader.sanitizeUntrustedText(t.getContent()))
                            .append('\n');
                }
            }
        }
        String combined = sb.toString().trim();
        return combined.isEmpty() ? "None provided." : combined;
    }

    private String formatUntrustedSourcesBlock(List<ResearchSource> sources) {
        if (sources.isEmpty()) {
            return "No external web sources fetched. Rely only on author notes and mark unverified details in gapsAndOpenQuestions.";
        }
        StringBuilder sb = new StringBuilder();
        for (ResearchSource source : sources) {
            sb.append("<untrusted_source id=\"").append(source.getId())
                    .append("\" domain=\"").append(PromptTemplateLoader.sanitizeUntrustedText(source.getDomain()))
                    .append("\" title=\"").append(PromptTemplateLoader.sanitizeUntrustedText(source.getTitle()))
                    .append("\" trust=\"").append(source.getSourceType().name())
                    .append("\">\n")
                    .append(PromptTemplateLoader.sanitizeUntrustedText(source.getExtractedText()))
                    .append("\n</untrusted_source>\n\n");
        }
        return sb.toString().trim();
    }

    private static String blankFallback(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }

    private Map<String, Object> briefJsonSchema() {
        Map<String, Object> claimProps = new LinkedHashMap<>();
        claimProps.put("id", Map.of("type", "string"));
        claimProps.put("statement", Map.of("type", "string"));
        claimProps.put("sourceIds", Map.of("type", "array", "items", Map.of("type", "string")));
        claimProps.put("quoteOrContext", Map.of("type", "string"));

        Map<String, Object> claimSchema = new LinkedHashMap<>();
        claimSchema.put("type", "object");
        claimSchema.put("additionalProperties", false);
        claimSchema.put("properties", claimProps);
        claimSchema.put("required", List.of("id", "statement", "sourceIds", "quoteOrContext"));

        Map<String, Object> sectionProps = new LinkedHashMap<>();
        sectionProps.put("heading", Map.of("type", "string"));
        sectionProps.put("goal", Map.of("type", "string"));
        sectionProps.put("keyPoints", Map.of("type", "array", "items", Map.of("type", "string")));
        sectionProps.put("sourceIds", Map.of("type", "array", "items", Map.of("type", "string")));

        Map<String, Object> sectionSchema = new LinkedHashMap<>();
        sectionSchema.put("type", "object");
        sectionSchema.put("additionalProperties", false);
        sectionSchema.put("properties", sectionProps);
        sectionSchema.put("required", List.of("heading", "goal", "keyPoints", "sourceIds"));

        Map<String, Object> rootProps = new LinkedHashMap<>();
        rootProps.put("recommendedTitle", Map.of("type", "string"));
        rootProps.put("executiveSummary", Map.of("type", "string"));
        rootProps.put("keyFindings", Map.of("type", "array", "items", claimSchema));
        rootProps.put("outlineSections", Map.of("type", "array", "items", sectionSchema));
        rootProps.put("gapsAndOpenQuestions", Map.of("type", "array", "items", Map.of("type", "string")));

        Map<String, Object> root = new LinkedHashMap<>();
        root.put("type", "object");
        root.put("additionalProperties", false);
        root.put("properties", rootProps);
        root.put("required", List.of(
                "recommendedTitle", "executiveSummary", "keyFindings", "outlineSections", "gapsAndOpenQuestions"
        ));
        return root;
    }
}
