package com.quillora.service;

import com.quillora.config.AiProperties;
import com.quillora.dto.AiUsageSummaryResponse;
import com.quillora.exception.BadRequestException;
import com.quillora.model.GenerationRun;
import com.quillora.repository.GenerationRunRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SpendGuardServiceTest {

    @Mock
    private GenerationRunRepository runRepository;

    private AiProperties aiProperties;
    private SpendGuardService spendGuardService;

    @BeforeEach
    void setUp() {
        aiProperties = new AiProperties();
        aiProperties.setDailyCapUsd(1.00);
        aiProperties.setMaxRunCostUsd(0.25);
        Clock fixedClock = Clock.fixed(Instant.parse("2026-12-17T12:00:00Z"), ZoneOffset.UTC);
        spendGuardService = new SpendGuardService(runRepository, aiProperties, fixedClock);
    }

    @Test
    void aggregatesDailySpendAndBlocksWhenCapReached() {
        GenerationRun run1 = new GenerationRun();
        run1.setInputTokens(2000);
        run1.setOutputTokens(1000);
        run1.setEstimatedCostUsd(0.60);

        GenerationRun run2 = new GenerationRun();
        run2.setInputTokens(1000);
        run2.setOutputTokens(500);
        run2.setEstimatedCostUsd(0.45);

        when(runRepository.findByCreatedAtBetween(any(), any())).thenReturn(List.of(run1, run2));

        AiUsageSummaryResponse summary = spendGuardService.getTodayUsage();
        assertEquals("2026-12-17", summary.dateUtc());
        assertEquals(1.05, summary.spendUsd(), 0.0001);
        assertEquals(1.00, summary.dailyCapUsd(), 0.0001);
        assertEquals(0.0, summary.remainingUsd(), 0.0001);
        assertEquals(2, summary.runCount());
        assertEquals(3000, summary.totalInputTokens());
        assertEquals(1500, summary.totalOutputTokens());

        assertThrows(BadRequestException.class, () -> spendGuardService.checkDailyBudget());
        assertThrows(BadRequestException.class, () -> spendGuardService.checkRunBudget(0.30));
    }
}
