package com.quillora.service;

import com.quillora.dto.WritingPreferencesResponse;
import com.quillora.dto.WritingProfileResponse;
import com.quillora.dto.WritingProfileUpdateRequest;
import com.quillora.exception.BadRequestException;
import com.quillora.model.Blog;
import com.quillora.model.WritingProfile;
import com.quillora.repository.BlogRepository;
import com.quillora.repository.WritingProfileRepository;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

@Service
public class WritingProfileService {

    public static final String DEFAULT_ID = "default";
    public static final int MAX_SAMPLE_BLOGS = 3;
    public static final int MAX_CUSTOM_EXCERPTS = 2;
    public static final int MAX_EXCERPT_LENGTH = 1500;
    public static final int MAX_VOICE_SUMMARY_LENGTH = 2000;

    private final WritingProfileRepository profileRepository;
    private final BlogRepository blogRepository;
    private final WritingPreferencesService preferencesService;

    public WritingProfileService(
            WritingProfileRepository profileRepository,
            BlogRepository blogRepository,
            WritingPreferencesService preferencesService
    ) {
        this.profileRepository = profileRepository;
        this.blogRepository = blogRepository;
        this.preferencesService = preferencesService;
    }

    public WritingProfileResponse getProfile() {
        return profileRepository.findById(DEFAULT_ID)
                .map(this::toResponse)
                .orElseGet(() -> new WritingProfileResponse(List.of(), List.of(), "", null));
    }

    public WritingProfileResponse updateProfile(WritingProfileUpdateRequest request) {
        List<String> normalizedBlogIds = normalizeSampleBlogIds(request.sampleBlogIds());
        List<String> normalizedExcerpts = normalizeExcerpts(request.customSampleExcerpts());
        String summary = normalizeVoiceSummary(request.derivedVoiceSummary());

        WritingProfile profile = new WritingProfile();
        profile.setId(DEFAULT_ID);
        profile.setSampleBlogIds(normalizedBlogIds);
        profile.setCustomSampleExcerpts(normalizedExcerpts);
        profile.setDerivedVoiceSummary(summary);

        return toResponse(profileRepository.save(profile));
    }

    public String buildStyleDirectiveBlock() {
        WritingPreferencesResponse prefs = preferencesService.getPreferences();
        WritingProfileResponse profile = getProfile();

        StringBuilder sb = new StringBuilder();
        sb.append("Tone: ").append(prefs.defaultTone().getLabel()).append('\n');
        sb.append("Style: ").append(prefs.writingStyle().getLabel()).append('\n');
        if (!prefs.customInstructions().isBlank()) {
            sb.append("Author instructions: ").append(prefs.customInstructions()).append('\n');
        }
        if (!profile.derivedVoiceSummary().isBlank()) {
            sb.append("Voice traits: ").append(profile.derivedVoiceSummary()).append('\n');
        }

        List<String> referenceExcerpts = collectSampleExcerpts(profile);
        if (!referenceExcerpts.isEmpty()) {
            sb.append("Voice reference samples (match cadence, clarity, and phrasing ONLY — NEVER copy sentences, examples, or claims from these samples):\n");
            for (int i = 0; i < referenceExcerpts.size(); i++) {
                sb.append("<voice_sample index=\"").append(i + 1).append("\">\n")
                        .append(referenceExcerpts.get(i))
                        .append("\n</voice_sample>\n");
            }
        }
        return sb.toString().trim();
    }

    private List<String> collectSampleExcerpts(WritingProfileResponse profile) {
        List<String> excerpts = new ArrayList<>();
        for (String blogId : profile.sampleBlogIds()) {
            blogRepository.findById(blogId)
                    .map(Blog::getPlainText)
                    .filter(text -> text != null && !text.isBlank())
                    .map(text -> trimSample(text, MAX_EXCERPT_LENGTH))
                    .ifPresent(excerpts::add);
        }
        for (String custom : profile.customSampleExcerpts()) {
            if (custom != null && !custom.isBlank()) {
                excerpts.add(trimSample(custom, MAX_EXCERPT_LENGTH));
            }
        }
        return excerpts;
    }

    private List<String> normalizeSampleBlogIds(List<String> rawIds) {
        if (rawIds == null || rawIds.isEmpty()) {
            return List.of();
        }
        Set<String> deduplicated = new LinkedHashSet<>();
        for (String raw : rawIds) {
            if (raw != null && !raw.isBlank()) {
                deduplicated.add(raw.trim());
            }
        }
        if (deduplicated.size() > MAX_SAMPLE_BLOGS) {
            throw new BadRequestException("At most " + MAX_SAMPLE_BLOGS + " sample blog IDs are allowed");
        }
        for (String blogId : deduplicated) {
            if (!blogRepository.existsById(blogId)) {
                throw new BadRequestException("Sample blog not found: " + blogId);
            }
        }
        return new ArrayList<>(deduplicated);
    }

    private List<String> normalizeExcerpts(List<String> rawExcerpts) {
        if (rawExcerpts == null || rawExcerpts.isEmpty()) {
            return List.of();
        }
        List<String> cleaned = new ArrayList<>();
        for (String raw : rawExcerpts) {
            if (raw == null) {
                continue;
            }
            String stripped = raw.strip();
            if (stripped.isEmpty()) {
                continue;
            }
            if (stripped.length() > MAX_EXCERPT_LENGTH) {
                throw new BadRequestException("Custom voice sample excerpt must be at most " + MAX_EXCERPT_LENGTH + " characters");
            }
            cleaned.add(stripped);
        }
        if (cleaned.size() > MAX_CUSTOM_EXCERPTS) {
            throw new BadRequestException("At most " + MAX_CUSTOM_EXCERPTS + " custom sample excerpts are allowed");
        }
        return cleaned;
    }

    private String normalizeVoiceSummary(String rawSummary) {
        if (rawSummary == null) {
            return "";
        }
        String stripped = rawSummary.strip();
        if (stripped.length() > MAX_VOICE_SUMMARY_LENGTH) {
            throw new BadRequestException("Voice summary must be at most " + MAX_VOICE_SUMMARY_LENGTH + " characters");
        }
        return stripped;
    }

    private static String trimSample(String value, int maxLen) {
        String stripped = value.strip();
        return stripped.length() <= maxLen ? stripped : stripped.substring(0, maxLen);
    }

    private WritingProfileResponse toResponse(WritingProfile profile) {
        return new WritingProfileResponse(
                profile.getSampleBlogIds(),
                profile.getCustomSampleExcerpts(),
                profile.getDerivedVoiceSummary(),
                profile.getUpdatedAt()
        );
    }
}
