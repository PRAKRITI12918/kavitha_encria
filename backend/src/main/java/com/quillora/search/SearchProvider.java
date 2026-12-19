package com.quillora.search;

import com.quillora.ai.provider.ProviderCheckResult;
import com.quillora.ai.provider.ProviderId;

import java.util.List;

public interface SearchProvider {

    ProviderId id();

    boolean isConfigured();

    ProviderCheckResult testConnection();

    List<SearchResult> search(String query, int maxResults);
}
