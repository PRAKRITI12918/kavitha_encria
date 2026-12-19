package com.quillora.service;

import com.quillora.config.ResearchSafetyProperties;
import com.quillora.model.ResearchProject;
import com.quillora.model.ResearchSource;
import com.quillora.model.SourceFetchStatus;
import com.quillora.model.SourceType;
import com.quillora.repository.ResearchSourceRepository;
import com.quillora.search.HtmlContentExtractor;
import com.quillora.search.SafeWebFetcher;
import com.quillora.search.SearchResult;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.BooleanSupplier;

@Service
public class SourceService {

    private static final Set<String> OFFICIAL_DOC_HOSTS = Set.of(
            "docs.oracle.com",
            "docs.spring.io",
            "spring.io",
            "react.dev",
            "developer.mozilla.org",
            "nodejs.org",
            "docs.python.org",
            "go.dev",
            "doc.rust-lang.org",
            "kubernetes.io",
            "mongodb.com",
            "rfc-editor.org",
            "w3.org",
            "openjdk.org"
    );

    private static final Set<String> ENGINEERING_BLOG_HOSTS = Set.of(
            "martinfowler.com",
            "engineering.fb.com",
            "netflixtechblog.com",
            "aws.amazon.com",
            "cloud.google.com",
            "github.blog",
            "baeldung.com"
    );

    private final ResearchSourceRepository sourceRepository;
    private final SafeWebFetcher webFetcher;
    private final HtmlContentExtractor contentExtractor;
    private final ResearchSafetyProperties safetyProperties;

    public SourceService(
            ResearchSourceRepository sourceRepository,
            SafeWebFetcher webFetcher,
            HtmlContentExtractor contentExtractor,
            ResearchSafetyProperties safetyProperties
    ) {
        this.sourceRepository = sourceRepository;
        this.webFetcher = webFetcher;
        this.contentExtractor = contentExtractor;
        this.safetyProperties = safetyProperties;
    }

    public List<ResearchSource> getProjectSources(String projectId) {
        return sourceRepository.findByProjectIdOrderByTrustScoreDescFetchedAtAsc(projectId);
    }

    public ResearchSource fetchAndSaveSingleSource(
            ResearchProject project,
            String rawUrl,
            boolean userProvided
    ) {
        String canonical = webFetcher.canonicalizeAndValidateUrl(rawUrl);
        Optional<ResearchSource> existingByUrl = sourceRepository.findByProjectIdAndCanonicalUrl(project.getId(), canonical);
        if (existingByUrl.isPresent()) {
            return existingByUrl.get();
        }

        String host = extractHost(canonical);
        SourceType type = userProvided
                ? (isOfficialDomain(host, canonical) ? SourceType.OFFICIAL_DOCS : SourceType.USER_LINK)
                : classifySourceType(host, canonical);
        int trust = computeTrustScore(type, host, project.getPreferredDomains(), userProvided);

        try {
            SafeWebFetcher.FetchedPage page = webFetcher.fetch(canonical);
            Optional<ResearchSource> existingAfterRedirect =
                    sourceRepository.findByProjectIdAndCanonicalUrl(project.getId(), page.finalUrl());
            if (existingAfterRedirect.isPresent()) {
                return existingAfterRedirect.get();
            }

            HtmlContentExtractor.ExtractedSourceContent extracted =
                    contentExtractor.extract(page.body(), page.contentType(), page.finalUrl());

            Optional<ResearchSource> existingByHash = extracted.contentHash().isBlank()
                    ? Optional.empty()
                    : sourceRepository.findByProjectIdAndContentHash(project.getId(), extracted.contentHash());
            if (existingByHash.isPresent()) {
                return existingByHash.get();
            }

            ResearchSource source = new ResearchSource();
            source.setProjectId(project.getId());
            source.setOriginalUrl(rawUrl.trim());
            source.setCanonicalUrl(page.finalUrl());
            source.setDomain(extractHost(page.finalUrl()));
            source.setTitle(extracted.title());
            source.setAuthor(extracted.author());
            source.setPublishedDate(extracted.publishedDate());
            source.setSourceType(type);
            source.setTrustScore(trust);
            source.setContentHash(extracted.contentHash());
            source.setExtractedText(extracted.extractedText());
            source.setExcerpt(extracted.excerpt());
            source.setWordCount(extracted.wordCount());
            source.setFetchStatus(extracted.wordCount() > 0 ? SourceFetchStatus.FETCHED : SourceFetchStatus.SKIPPED);
            source.setFetchError(extracted.wordCount() > 0 ? null : "No readable text extracted");
            source.setFetchedAt(Instant.now());
            return sourceRepository.save(source);
        } catch (Exception ex) {
            ResearchSource failed = new ResearchSource();
            failed.setProjectId(project.getId());
            failed.setOriginalUrl(rawUrl.trim());
            failed.setCanonicalUrl(canonical);
            failed.setDomain(host);
            failed.setTitle(host);
            failed.setSourceType(type);
            failed.setTrustScore(trust);
            failed.setFetchStatus(SourceFetchStatus.FAILED);
            failed.setFetchError(ex.getMessage());
            failed.setFetchedAt(Instant.now());
            return sourceRepository.save(failed);
        }
    }

    private record Candidate(String url, boolean userProvided, int priority) {}

    public List<ResearchSource> collectSourcesForProject(
            ResearchProject project,
            List<SearchResult> searchResults,
            BooleanSupplier isCancelled
    ) {
        Map<String, Candidate> candidates = new LinkedHashMap<>();

        for (String seedUrl : project.getSeedUrls()) {
            tryAddCandidate(candidates, project, seedUrl, true);
        }
        if (searchResults != null) {
            for (SearchResult sr : searchResults) {
                tryAddCandidate(candidates, project, sr.url(), false);
            }
        }

        List<Candidate> ordered = candidates.values().stream()
                .sorted(Comparator.comparingInt(Candidate::priority).reversed())
                .limit(safetyProperties.getMaxSourcesPerRun())
                .toList();

        List<ResearchSource> collected = new ArrayList<>();
        for (Candidate candidate : ordered) {
            if (isCancelled != null && isCancelled.getAsBoolean()) {
                break;
            }
            ResearchSource source = fetchAndSaveSingleSource(project, candidate.url(), candidate.userProvided());
            collected.add(source);
        }
        return collected;
    }

    private void tryAddCandidate(
            Map<String, Candidate> candidates,
            ResearchProject project,
            String rawUrl,
            boolean userProvided
    ) {
        if (rawUrl == null || rawUrl.isBlank()) {
            return;
        }
        try {
            String canonical = webFetcher.canonicalizeAndValidateUrl(rawUrl);
            String host = extractHost(canonical);
            SourceType type = userProvided ? SourceType.USER_LINK : classifySourceType(host, canonical);
            int score = computeTrustScore(type, host, project.getPreferredDomains(), userProvided);
            candidates.merge(canonical, new Candidate(canonical, userProvided, score),
                    (a, b) -> a.priority() >= b.priority() ? a : b);
        } catch (Exception ignored) {
            // Invalid or unsafe candidate URLs are skipped cleanly.
        }
    }

    static SourceType classifySourceType(String host, String url) {
        if (isOfficialDomain(host, url)) {
            return SourceType.OFFICIAL_DOCS;
        }
        if (host.contains("arxiv.org") || host.contains("acm.org") || host.contains("ieee.org")) {
            return SourceType.PAPER;
        }
        if (ENGINEERING_BLOG_HOSTS.stream().anyMatch(d -> host.equals(d) || host.endsWith("." + d))) {
            return SourceType.ENGINEERING_BLOG;
        }
        return SourceType.GENERAL;
    }

    private static boolean isOfficialDomain(String host, String url) {
        if (OFFICIAL_DOC_HOSTS.stream().anyMatch(d -> host.equals(d) || host.endsWith("." + d))) {
            return true;
        }
        if (host.startsWith("docs.") || host.endsWith(".readthedocs.io")) {
            return true;
        }
        String lowerUrl = url != null ? url.toLowerCase(Locale.ROOT) : "";
        return lowerUrl.contains("/docs/") || lowerUrl.contains("/reference/");
    }

    private static int computeTrustScore(
            SourceType type,
            String host,
            List<String> preferredDomains,
            boolean userProvided
    ) {
        int score = switch (type) {
            case OFFICIAL_DOCS -> 90;
            case PAPER -> 85;
            case ENGINEERING_BLOG -> 75;
            case USER_LINK -> 70;
            case GENERAL -> 50;
        };
        if (userProvided) {
            score += 15;
        }
        if (preferredDomains != null && preferredDomains.stream()
                .filter(d -> d != null && !d.isBlank())
                .map(d -> d.trim().toLowerCase(Locale.ROOT))
                .anyMatch(d -> host.equals(d) || host.endsWith("." + d))) {
            score += 15;
        }
        return Math.min(100, score);
    }

    private static String extractHost(String url) {
        try {
            String host = URI.create(url).getHost();
            return host != null ? host.toLowerCase(Locale.ROOT) : "";
        } catch (Exception ex) {
            return "";
        }
    }
}
