package com.quillora.config;

import com.quillora.model.GenerationRun;
import com.quillora.model.GenerationStatus;
import com.quillora.model.ResearchProject;
import com.quillora.model.ResearchProjectStatus;
import com.quillora.repository.GenerationRunRepository;
import com.quillora.repository.ResearchProjectRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.time.Instant;
import java.util.List;

@Configuration
public class ResearchExecutorConfig {

    private static final Logger log = LoggerFactory.getLogger(ResearchExecutorConfig.class);

    @Bean(name = "researchTaskExecutor")
    public ThreadPoolTaskExecutor researchTaskExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(2);
        executor.setMaxPoolSize(4);
        executor.setQueueCapacity(20);
        executor.setThreadNamePrefix("kavitha-research-");
        executor.setWaitForTasksToCompleteOnShutdown(false);
        executor.initialize();
        return executor;
    }

    @Bean
    ApplicationRunner recoverInterruptedResearchRuns(
            ObjectProvider<GenerationRunRepository> runRepositoryProvider,
            ObjectProvider<ResearchProjectRepository> projectRepositoryProvider
    ) {
        return args -> {
            GenerationRunRepository runRepository = runRepositoryProvider.getIfAvailable();
            ResearchProjectRepository projectRepository = projectRepositoryProvider.getIfAvailable();
            if (runRepository == null || projectRepository == null) {
                return;
            }
            List<GenerationRun> interruptedRuns = runRepository.findByStatusIn(
                    List.of(GenerationStatus.QUEUED, GenerationStatus.RUNNING)
            );
            Instant now = Instant.now();
            for (GenerationRun run : interruptedRuns) {
                run.setStatus(GenerationStatus.FAILED);
                run.setErrorMessage("Interrupted by server restart.");
                run.setFinishedAt(now);
                runRepository.save(run);
            }

            List<ResearchProject> stuckProjects = projectRepository.findByStatusIn(
                    List.of(ResearchProjectStatus.RESEARCHING, ResearchProjectStatus.GENERATING_DRAFT)
            );
            for (ResearchProject project : stuckProjects) {
                project.setStatus(project.getLatestBriefId() != null
                        ? ResearchProjectStatus.BRIEF_READY
                        : ResearchProjectStatus.FAILED);
                project.setActiveRunId(null);
                project.setLastError("Previous background job was interrupted by server restart.");
                projectRepository.save(project);
            }

            if (!interruptedRuns.isEmpty() || !stuckProjects.isEmpty()) {
                log.info("Recovered {} interrupted research runs and {} projects on startup",
                        interruptedRuns.size(), stuckProjects.size());
            }
        };
    }
}
