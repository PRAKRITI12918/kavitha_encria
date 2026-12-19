package com.quillora.model;

import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Document(collection = "research_briefs")
@CompoundIndex(name = "project_brief_created_idx", def = "{ 'projectId': 1, 'createdAt': -1 }")
public class ResearchBrief {

    @Id
    private String id;

    @Indexed
    private String projectId;

    private String runId;

    private String provider;

    private String model;

    private String recommendedTitle = "";

    private String executiveSummary = "";

    private List<CitedClaim> keyFindings = new ArrayList<>();

    private List<OutlineSection> outlineSections = new ArrayList<>();

    private List<String> gapsAndOpenQuestions = new ArrayList<>();

    @CreatedDate
    private Instant createdAt;

    @LastModifiedDate
    private Instant updatedAt;

    public ResearchBrief() {
    }

    public static class CitedClaim {
        private String id;
        private String statement;
        private List<String> sourceIds = new ArrayList<>();
        private String quoteOrContext = "";

        public CitedClaim() {
        }

        public CitedClaim(String id, String statement, List<String> sourceIds, String quoteOrContext) {
            this.id = id;
            this.statement = statement;
            this.sourceIds = sourceIds != null ? sourceIds : new ArrayList<>();
            this.quoteOrContext = quoteOrContext != null ? quoteOrContext : "";
        }

        public String getId() {
            return id;
        }

        public void setId(String id) {
            this.id = id;
        }

        public String getStatement() {
            return statement;
        }

        public void setStatement(String statement) {
            this.statement = statement;
        }

        public List<String> getSourceIds() {
            return sourceIds;
        }

        public void setSourceIds(List<String> sourceIds) {
            this.sourceIds = sourceIds != null ? sourceIds : new ArrayList<>();
        }

        public String getQuoteOrContext() {
            return quoteOrContext;
        }

        public void setQuoteOrContext(String quoteOrContext) {
            this.quoteOrContext = quoteOrContext != null ? quoteOrContext : "";
        }
    }

    public static class OutlineSection {
        private String heading;
        private String goal = "";
        private List<String> keyPoints = new ArrayList<>();
        private List<String> sourceIds = new ArrayList<>();

        public OutlineSection() {
        }

        public OutlineSection(String heading, String goal, List<String> keyPoints, List<String> sourceIds) {
            this.heading = heading;
            this.goal = goal != null ? goal : "";
            this.keyPoints = keyPoints != null ? keyPoints : new ArrayList<>();
            this.sourceIds = sourceIds != null ? sourceIds : new ArrayList<>();
        }

        public String getHeading() {
            return heading;
        }

        public void setHeading(String heading) {
            this.heading = heading;
        }

        public String getGoal() {
            return goal;
        }

        public void setGoal(String goal) {
            this.goal = goal != null ? goal : "";
        }

        public List<String> getKeyPoints() {
            return keyPoints;
        }

        public void setKeyPoints(List<String> keyPoints) {
            this.keyPoints = keyPoints != null ? keyPoints : new ArrayList<>();
        }

        public List<String> getSourceIds() {
            return sourceIds;
        }

        public void setSourceIds(List<String> sourceIds) {
            this.sourceIds = sourceIds != null ? sourceIds : new ArrayList<>();
        }
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getProjectId() {
        return projectId;
    }

    public void setProjectId(String projectId) {
        this.projectId = projectId;
    }

    public String getRunId() {
        return runId;
    }

    public void setRunId(String runId) {
        this.runId = runId;
    }

    public String getProvider() {
        return provider;
    }

    public void setProvider(String provider) {
        this.provider = provider;
    }

    public String getModel() {
        return model;
    }

    public void setModel(String model) {
        this.model = model;
    }

    public String getRecommendedTitle() {
        return recommendedTitle;
    }

    public void setRecommendedTitle(String recommendedTitle) {
        this.recommendedTitle = recommendedTitle != null ? recommendedTitle : "";
    }

    public String getExecutiveSummary() {
        return executiveSummary;
    }

    public void setExecutiveSummary(String executiveSummary) {
        this.executiveSummary = executiveSummary != null ? executiveSummary : "";
    }

    public List<CitedClaim> getKeyFindings() {
        return keyFindings;
    }

    public void setKeyFindings(List<CitedClaim> keyFindings) {
        this.keyFindings = keyFindings != null ? keyFindings : new ArrayList<>();
    }

    public List<OutlineSection> getOutlineSections() {
        return outlineSections;
    }

    public void setOutlineSections(List<OutlineSection> outlineSections) {
        this.outlineSections = outlineSections != null ? outlineSections : new ArrayList<>();
    }

    public List<String> getGapsAndOpenQuestions() {
        return gapsAndOpenQuestions;
    }

    public void setGapsAndOpenQuestions(List<String> gapsAndOpenQuestions) {
        this.gapsAndOpenQuestions = gapsAndOpenQuestions != null ? gapsAndOpenQuestions : new ArrayList<>();
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
