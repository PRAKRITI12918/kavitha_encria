package com.quillora.dto;

import java.util.List;

public record DashboardSummaryResponse(
        long totalBlogs,
        long draftBlogs,
        long totalThoughts,
        List<BlogSummaryResponse> recentBlogs,
        List<ThoughtResponse> recentThoughts
) {
}
