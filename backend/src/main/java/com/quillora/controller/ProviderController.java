package com.quillora.controller;

import com.quillora.ai.provider.ProviderCheckResult;
import com.quillora.dto.AiUsageSummaryResponse;
import com.quillora.dto.ProviderStatusResponse;
import com.quillora.service.ProviderStatusService;
import com.quillora.service.SpendGuardService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/ai")
public class ProviderController {

    private final ProviderStatusService providerStatusService;
    private final SpendGuardService spendGuardService;

    public ProviderController(ProviderStatusService providerStatusService, SpendGuardService spendGuardService) {
        this.providerStatusService = providerStatusService;
        this.spendGuardService = spendGuardService;
    }

    @GetMapping("/providers")
    public List<ProviderStatusResponse> listProviders() {
        return providerStatusService.listStatuses();
    }

    @PostMapping("/providers/{id}/test")
    public ProviderCheckResult testProvider(@PathVariable String id) {
        return providerStatusService.testConnection(id);
    }

    @GetMapping("/usage/today")
    public AiUsageSummaryResponse getTodayUsage() {
        return spendGuardService.getTodayUsage();
    }
}
