package com.quillora.controller;

import com.quillora.dto.BlogCreateRequest;
import com.quillora.dto.BlogResponse;
import com.quillora.dto.BlogSummaryResponse;
import com.quillora.dto.BlogUpdateRequest;
import com.quillora.model.BlogStatus;
import com.quillora.service.BlogService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/blogs")
public class BlogController {

    private final BlogService blogService;

    public BlogController(BlogService blogService) {
        this.blogService = blogService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public BlogResponse createBlog(@Valid @RequestBody BlogCreateRequest request) {
        return blogService.create(request);
    }

    @GetMapping
    public List<BlogSummaryResponse> listBlogs(@RequestParam(required = false) BlogStatus status) {
        return blogService.listSummaries(status);
    }

    @GetMapping("/{id}")
    public BlogResponse getBlog(@PathVariable String id) {
        return blogService.getById(id);
    }

    @PutMapping("/{id}")
    public BlogResponse updateBlog(
            @PathVariable String id,
            @Valid @RequestBody BlogUpdateRequest request
    ) {
        return blogService.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteBlog(@PathVariable String id) {
        blogService.delete(id);
    }
}
