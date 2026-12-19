package com.quillora.controller;

import com.quillora.exception.ConflictException;
import com.quillora.service.BlogService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(BlogController.class)
class BlogControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private BlogService blogService;

    @Test
    void returns409JsonWhenBlogUpdateConflicts() throws Exception {
        when(blogService.update(eq("blog-1"), any()))
                .thenThrow(new ConflictException("Blog has been modified elsewhere", Map.of("currentVersion", 2L)));

        String body = """
                {
                  "expectedVersion": 1,
                  "title": "Test",
                  "contentJson": {"type": "doc", "content": []},
                  "status": "DRAFT"
                }
                """;

        mockMvc.perform(put("/api/blogs/blog-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.message").value("Blog has been modified elsewhere"))
                .andExpect(jsonPath("$.details.currentVersion").value(2));
    }

    @Test
    void returns400WhenStatusQueryParamIsInvalid() throws Exception {
        mockMvc.perform(get("/api/blogs").param("status", "UNKNOWN"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }
}
