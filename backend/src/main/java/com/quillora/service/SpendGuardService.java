package com.quillora.service;

import com.quillora.config.AiProperties;
import com.quillora.dto.AiUsageSummaryResponse;
import com.quillora.exception.BadRequestException;
import com.quillora.model.GenerationRun;
import com.quillora.repository.GenerationRunRepository;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

@Service
public class SpendGuardService {

    private final GenerationRunRepository runRepository;
    private final AiProperties aiProperties;
    private final Clock clock;

    @org.springframework.beans.factory.annotation.Autowired
    public SpendGuardService(GenerationRunRepository runRepository, AiProperties aiProperties) {
        this(runRepository, aiProperties, Clock.systemUTC());
    }

    SpendGuardService(GenerationRunRepository runRepository, AiProperties aiProperties, Clock clock) {
        this.runRepository = runRepository;
        this.aiProperties = aiProperties;
        this.clock = clock;
    }

    public AiUsageSummaryResponse getTodayUsage() {
        LocalDate today = LocalDate.now(clock);
        Instant start = today.atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant end = today.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();

        List<GenerationRun> runs = runRepository.findByCreatedAtBetween(start, end);
        double spend = 0.0;
        int inputTokens = 0;
        int outputTokens = 0;
        int count = 0;
        for (GenerationRun run : runs) {
            if (run.getInputTokens() > 0 || run.getOutputTokens() > 0 || run.getEstimatedCostUsd() > 0) {
                count++;
            }
            spend += run.getEstimatedCostUsd();
            inputTokens += run.getInputTokens();
            outputTokens += run.getOutputTokens();
        }

        double roundedSpend = roundUsd(spend);
        double dailyCap = roundUsd(Math.max(0.0, aiProperties.getDailyCapUsd()));
        double remaining = roundUsd(Math.max(0.0, dailyCap - roundedSpend));
        return new AiUsageSummaryResponse(
                today.toString(),
                roundedSpend,
                dailyCap,
                remaining,
                count,
                inputTokens,
                outputTokens
        );
    }

    public void checkDailyBudget() {
        AiUsageSummaryResponse usage = getTodayUsage();
        if (usage.dailyCapUsd() > 0.0 && usage.spendUsd() >= usage.dailyCapUsd()) {
            throw new BadRequestException(
                    "Daily AI spend cap reached ($" + String.format("%.2f", usage.dailyCapUsd()) + ").",
                    Map.of(
                            "dailyCapUsd", usage.dailyCapUsd(),
                            "spendUsd", usage.spendUsd()
                    )
            );
        }
    }

    public void checkRunBudget(double accumulatedCostUsd) {
        double maxRunCost = aiProperties.getMaxRunCostUsd();
        if (maxRunCost > 0.0 && accumulatedCostUsd > maxRunCost) {
            throw new BadRequestException(
                    "Run cost exceeded configured per-run cap ($" + String.format("%.2f", maxRunCost) + ").",
                    Map.of(
                            "maxRunCostUsd", maxRunCost,
                            "estimatedCostUsd", roundUsd(accumulatedCostUsd)
                    )
            );
        }
    }

    private static double roundUsd(double value) {
        return Math.round(value * 1_000_000.0) / 1_000_000.0;
    }
}
